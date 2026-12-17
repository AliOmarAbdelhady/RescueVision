"""Staff sessions under concurrency (roadmap step 1.4, MIG-04).

checks.sql runs inside one transaction, so it cannot show what happens when a
refresh commits while another transaction revokes the same user's sessions.
Every session change takes a per-user lock (``platform.lock_user_sessions``);
these tests prove a new session can never slip past a revocation or a
suspension, and that the lock order (user lock, then rows) cannot deadlock."""

from __future__ import annotations

import asyncio
import hashlib
from datetime import timedelta
from uuid import UUID

import pytest
from rescuevision_api.core.db import Engines
from sqlalchemy import text
from sqlalchemy.exc import DBAPIError
from sqlalchemy.ext.asyncio import AsyncConnection, AsyncEngine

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


_ARGON2_SHAPED = "$argon2id$v=19$m=19456,t=2,p=1$" + "a" * 22 + "$" + "b" * 43


async def _suspend_and_revoke(conn: AsyncConnection, admin: UUID, user: UUID) -> None:
    """What an agency admin's suspension does: the user's row first, then the sessions."""
    await conn.execute(text("SELECT app.set_session_user(:u)"), {"u": admin})
    await conn.execute(text("UPDATE users SET status = 'SUSPENDED' WHERE id = :u"), {"u": user})
    await conn.scalar(text("SELECT platform.revoke_user_sessions(:u)"), {"u": user})


async def _colleagues(factory: Factory) -> tuple[UUID, UUID]:
    agency = await factory.agency()
    user = await factory.user(agency_id=agency)
    admin = await factory.user(agency_id=agency, role="AGENCY_ADMIN")
    return user, admin


async def test_a_session_resolved_during_a_suspension_is_refused(
    engines: Engines, factory: Factory, owner: AsyncEngine
) -> None:
    user, admin = await _colleagues(factory)
    web = await _web_session(engines, user)

    async with engines.app.connect() as suspending:
        await suspending.begin()
        await _suspend_and_revoke(suspending, admin, user)

        # A request with the session arrives while the suspension is in flight.
        resolve = asyncio.create_task(_resolves(engines, web, "w"))
        await asyncio.sleep(0.5)
        assert not resolve.done(), "the request did not wait for the suspension in flight"

        await suspending.commit()
        assert await asyncio.wait_for(resolve, timeout=10) is False

    await _assert_untouched_after_revocation(owner, web)


async def _web_session(engines: Engines, user: UUID) -> UUID:
    async with engines.app.connect() as conn, conn.begin():
        row = (
            await conn.execute(
                text("SELECT session_id FROM platform.create_session(:u, 'WEB', :a, NULL, NULL)"),
                {"u": user, "a": _h("a-w")},
            )
        ).one()
    return UUID(str(row[0]))


async def _assert_untouched_after_revocation(owner: AsyncEngine, session: UUID) -> None:
    """The waiting request wrote nothing to the revoked row (read as the owner)."""
    async with owner.connect() as conn:
        row = (
            await conn.execute(
                text(
                    "SELECT revoked_at, last_seen_at, idle_expires_at"
                    " FROM platform.staff_sessions WHERE id = :s"
                ),
                {"s": session},
            )
        ).one()
    revoked_at, last_seen_at, idle_expires_at = row
    assert revoked_at is not None
    assert last_seen_at <= revoked_at, "the revoked session was marked as used"
    assert idle_expires_at <= revoked_at + timedelta(minutes=30), "the idle window slid"


async def test_a_session_resolved_during_a_revocation_is_refused(
    engines: Engines, factory: Factory, owner: AsyncEngine
) -> None:
    """Revocation alone, the user stays active: only the row re-check can refuse."""
    user = await _user(factory)
    web = await _web_session(engines, user)
    async with owner.begin() as conn:
        # Make the stored window visibly older, so a slide would be detected.
        await conn.execute(
            text(
                "UPDATE platform.staff_sessions SET last_seen_at = now() - interval '10 minutes',"
                " idle_expires_at = now() + interval '20 minutes' WHERE id = :s"
            ),
            {"s": web},
        )

    async with engines.app.connect() as revoking:
        await revoking.begin()
        await revoking.execute(text("SELECT app.set_session_user(:u)"), {"u": user})
        await revoking.scalar(text("SELECT platform.revoke_user_sessions(:u)"), {"u": user})

        resolve = asyncio.create_task(_resolves(engines, web, "w"))
        await asyncio.sleep(0.5)
        assert not resolve.done(), "the request did not wait for the revocation in flight"

        await revoking.commit()
        assert await asyncio.wait_for(resolve, timeout=10) is False

    await _assert_untouched_after_revocation(owner, web)


async def test_a_password_reset_during_a_suspension_changes_nothing(
    engines: Engines, factory: Factory
) -> None:
    user, admin = await _colleagues(factory)
    async with engines.app.connect() as conn, conn.begin():
        token = (
            await conn.execute(
                text("SELECT token_id FROM platform.issue_action_token(:u, 'PASSWORD_RESET', :h)"),
                {"u": user, "h": _h("reset")},
            )
        ).one()[0]

    async with engines.app.connect() as suspending, engines.app.connect() as resetting:
        await suspending.begin()
        await _suspend_and_revoke(suspending, admin, user)

        await resetting.begin()
        reset = asyncio.create_task(
            resetting.scalar(
                text("SELECT platform.reset_password(:t, :h, :p)"),
                {"t": token, "h": _h("reset"), "p": _ARGON2_SHAPED},
            )
        )
        await asyncio.sleep(0.5)
        assert not reset.done(), "the reset did not wait for the suspension in flight"

        await suspending.commit()
        assert await asyncio.wait_for(reset, timeout=10) is None
        await resetting.commit()

    async with engines.app.connect() as conn, conn.begin():
        login = (
            await conn.execute(
                text("SELECT password_hash FROM app.get_login(:e)"),
                {"e": await _email_of(conn, user, admin)},
            )
        ).one()
    assert login[0] != _ARGON2_SHAPED, "a suspended user's password was overwritten"


async def _email_of(conn: AsyncConnection, user: UUID, admin: UUID) -> str:
    await conn.execute(text("SELECT app.set_session_user(:u)"), {"u": admin})
    email = await conn.scalar(text("SELECT email::text FROM users WHERE id = :u"), {"u": user})
    assert isinstance(email, str)
    return email


async def test_a_sign_in_during_a_suspension_cannot_deadlock(
    engines: Engines, factory: Factory
) -> None:
    user, admin = await _colleagues(factory)
    async with engines.app.connect() as suspending, engines.app.connect() as signing_in:
        # The admin updates the user's row first, then revokes the sessions.
        await suspending.begin()
        await suspending.execute(text("SELECT app.set_session_user(:u)"), {"u": admin})
        await suspending.execute(
            text("UPDATE users SET status = 'SUSPENDED' WHERE id = :u"), {"u": user}
        )

        # Meanwhile the user's correct password is recorded.
        await signing_in.begin()
        record = asyncio.create_task(
            signing_in.execute(
                text("SELECT * FROM platform.record_login_result(:u, true)"), {"u": user}
            )
        )
        await asyncio.sleep(0.5)
        assert not record.done(), "the sign-in did not wait for the suspension in flight"

        await suspending.scalar(text("SELECT platform.revoke_user_sessions(:u)"), {"u": user})
        await suspending.commit()
        with pytest.raises(DBAPIError, match="not active"):
            await asyncio.wait_for(record, timeout=10)
        await signing_in.rollback()


async def _fail(conn: AsyncConnection, user: UUID) -> bool:
    row = (
        await conn.execute(
            text("SELECT just_locked FROM platform.record_login_result(:u, false)"), {"u": user}
        )
    ).one()
    return bool(row[0])


async def test_two_failures_racing_at_the_tenth_attempt_report_one_lock(
    engines: Engines, factory: Factory
) -> None:
    # Re-test R1: the lock used to be judged from a read taken before the user
    # lock, so both racers said they had locked the account (two audit rows).
    user = await _user(factory)
    async with engines.app.connect() as conn, conn.begin():
        assert [await _fail(conn, user) for _ in range(9)] == [False] * 9

    async with engines.app.connect() as first, engines.app.connect() as second:
        await first.begin()
        assert await _fail(first, user) is True
        await second.begin()
        waiting = asyncio.create_task(_fail(second, user))
        await asyncio.sleep(0.2)
        assert not waiting.done()  # the user lock holds it back
        await first.commit()
        assert await asyncio.wait_for(waiting, timeout=10) is False
        await second.commit()
