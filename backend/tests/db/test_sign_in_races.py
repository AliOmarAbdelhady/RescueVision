"""Staff sessions under concurrency (roadmap step 1.4, MIG-04).

checks.sql runs inside one transaction, so it cannot show what happens when a
refresh commits while another transaction revokes the same user's sessions.
Every session change takes a per-user lock (``platform.lock_user_sessions``);
these tests prove a new session can never slip past a revocation."""

from __future__ import annotations

import asyncio
import hashlib
from uuid import UUID

from rescuevision_api.core.db import Engines
from sqlalchemy import text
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
