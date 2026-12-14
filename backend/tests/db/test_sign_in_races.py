"""Staff sessions under concurrency (roadmap step 1.4, MIG-04).

checks.sql runs inside one transaction, so it cannot show what happens when a
refresh commits while another transaction revokes the same user's sessions.
Every session change takes a per-user lock (``platform.lock_user_sessions``);
these tests prove a new session can never slip past a revocation or a
suspension, and that the lock order (user lock, then rows) cannot deadlock."""

from __future__ import annotations

import asyncio
import hashlib
from uuid import UUID

import pytest
from rescuevision_api.core.db import Engines
from sqlalchemy import text
from sqlalchemy.exc import DBAPIError
from sqlalchemy.ext.asyncio import AsyncConnection

from tests.fixtures.factories import Factory


def _h(secret: str) -> str:
    return hashlib.sha256(secret.encode()).hexdigest()


async def _create(conn: AsyncConnection, user: UUID, secret: str) -> UUID:
    row = (
        await conn.execute(
            text("SELECT session_id FROM platform.create_session(:u, 'MOBILE', :a, :r, NULL)"),
            {"u": user, "a": _h(f"a-{secret}"), "r": _h(f"r-{secret}")},
        )
    ).one()
    return UUID(str(row[0]))


async def _rotate(
    conn: AsyncConnection, session: UUID, old: str, new: str
) -> tuple[UUID | None, bool | None]:
    row = (
        await conn.execute(
            text("SELECT session_id, reused FROM platform.rotate_session(:s, :r, :na, :nr)"),
            {"s": session, "r": _h(f"r-{old}"), "na": _h(f"a-{new}"), "nr": _h(f"r-{new}")},
        )
    ).one_or_none()
    if row is None:
        return None, None
    return (UUID(str(row[0])) if row[0] else None), row[1]


async def _resolves(engines: Engines, session: UUID, secret: str) -> bool:
    async with engines.app.connect() as conn, conn.begin():
        row = await conn.execute(
            text("SELECT user_id FROM platform.resolve_session(:s, :a)"),
            {"s": session, "a": _h(f"a-{secret}")},
        )
        return row.one_or_none() is not None


async def _user(factory: Factory) -> UUID:
    agency = await factory.agency()
    return await factory.user(agency_id=agency)


async def test_reusing_an_old_token_during_a_rotation_ends_the_new_session(
    engines: Engines, factory: Factory
) -> None:
    user = await _user(factory)
    async with engines.app.connect() as conn, conn.begin():
        first = await _create(conn, user, "1")
        second, _ = await _rotate(conn, first, "1", "2")
    assert second is not None

    async with engines.app.connect() as rotating, engines.app.connect() as stolen:
        await rotating.begin()
        third, reused = await _rotate(rotating, second, "2", "3")
        assert third is not None
        assert reused is False

        # A thief replays the first, already rotated, refresh token meanwhile.
        await stolen.begin()
        replay = asyncio.create_task(_rotate(stolen, first, "1", "x"))
        await asyncio.sleep(0.5)
        assert not replay.done(), "the replay did not wait for the rotation in flight"

        await rotating.commit()
        _, replay_reused = await asyncio.wait_for(replay, timeout=10)
        await stolen.commit()

    assert replay_reused is True
    assert not await _resolves(engines, third, "3"), "the new session survived the reuse"


async def test_signing_out_everywhere_during_a_rotation_ends_the_new_session(
    engines: Engines, factory: Factory
) -> None:
    user = await _user(factory)
    async with engines.app.connect() as conn, conn.begin():
        first = await _create(conn, user, "1")

    async with engines.app.connect() as rotating, engines.app.connect() as revoking:
        await rotating.begin()
        second, _ = await _rotate(rotating, first, "1", "2")
        assert second is not None

        await revoking.begin()
        await revoking.execute(text("SELECT app.set_session_user(:u)"), {"u": user})
        revoke = asyncio.create_task(
            revoking.scalar(text("SELECT platform.revoke_user_sessions(:u)"), {"u": user})
        )
        await asyncio.sleep(0.5)
        assert not revoke.done(), "the revocation did not wait for the rotation in flight"

        await rotating.commit()
        await asyncio.wait_for(revoke, timeout=10)
        await revoking.commit()

    assert not await _resolves(engines, second, "2"), "the new session survived the sign-out"


async def test_a_session_is_not_created_for_a_user_suspended_meanwhile(
    engines: Engines, factory: Factory
) -> None:
    agency = await factory.agency()
    user = await factory.user(agency_id=agency)
    admin = await factory.user(agency_id=agency, role="AGENCY_ADMIN")

    async with engines.app.connect() as suspending, engines.app.connect() as signing_in:
        # The admin ends the user's sessions (taking the user's lock) and
        # suspends the user in one transaction.
        await suspending.begin()
        await suspending.execute(text("SELECT app.set_session_user(:u)"), {"u": admin})
        await suspending.scalar(text("SELECT platform.revoke_user_sessions(:u)"), {"u": user})
        await suspending.execute(
            text("UPDATE users SET status = 'SUSPENDED' WHERE id = :u"), {"u": user}
        )

        # The user's password check passed just before; the session is created now.
        await signing_in.begin()
        create = asyncio.create_task(_create(signing_in, user, "late"))
        await asyncio.sleep(0.5)
        assert not create.done(), "the sign-in did not wait for the suspension in flight"

        await suspending.commit()
        with pytest.raises(DBAPIError, match="not active"):
            await asyncio.wait_for(create, timeout=10)
        await signing_in.rollback()


async def test_signing_out_during_a_rotation_ends_the_new_session(
    engines: Engines, factory: Factory
) -> None:
    user = await _user(factory)
    async with engines.app.connect() as conn, conn.begin():
        first = await _create(conn, user, "1")

    async with engines.app.connect() as rotating, engines.app.connect() as signing_out:
        await rotating.begin()
        second, _ = await _rotate(rotating, first, "1", "2")
        assert second is not None

        # The device signs out with the session it still holds.
        await signing_out.begin()
        await signing_out.execute(text("SELECT app.set_session_user(:u)"), {"u": user})
        revoke = asyncio.create_task(
            signing_out.scalar(text("SELECT platform.revoke_session(:s)"), {"s": first})
        )
        await asyncio.sleep(0.5)
        assert not revoke.done(), "the sign-out did not wait for the rotation in flight"

        await rotating.commit()
        assert await asyncio.wait_for(revoke, timeout=10) is True
        await signing_out.commit()

    assert not await _resolves(engines, second, "2"), "the refreshed session survived the sign-out"


async def test_resolving_a_session_then_revoking_cannot_deadlock(
    engines: Engines, factory: Factory
) -> None:
    user = await _user(factory)
    async with engines.app.connect() as conn, conn.begin():
        row = (
            await conn.execute(
                text("SELECT session_id FROM platform.create_session(:u, 'WEB', :a, NULL, NULL)"),
                {"u": user, "a": _h("a-w")},
            )
        ).one()
    web = UUID(str(row[0]))

    async with engines.app.connect() as first, engines.app.connect() as second:
        # One request resolves its web session (sliding the idle window) and,
        # in the same transaction, signs the user out everywhere.
        await first.begin()
        resolved = await first.execute(
            text("SELECT user_id FROM platform.resolve_session(:s, :a)"),
            {"s": web, "a": _h("a-w")},
        )
        assert resolved.one_or_none() is not None
        await first.execute(text("SELECT app.set_session_user(:u)"), {"u": user})

        # Another sign-out-everywhere for the same user starts meanwhile.
        await second.begin()
        await second.execute(text("SELECT app.set_session_user(:u)"), {"u": user})
        other = asyncio.create_task(
            second.scalar(text("SELECT platform.revoke_user_sessions(:u)"), {"u": user})
        )
        await asyncio.sleep(0.5)
        assert not other.done(), "the second revocation did not wait for the user's lock"

        await first.scalar(text("SELECT platform.revoke_user_sessions(:u)"), {"u": user})
        await first.commit()
        await asyncio.wait_for(other, timeout=10)
        await second.commit()

    assert not await _resolves(engines, web, "w")
