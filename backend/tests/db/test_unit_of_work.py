"""Units of work and the RLS identity on real logins (roadmap step 2.1; B8, OD-08)."""

from __future__ import annotations

from typing import cast
from uuid import UUID, uuid4

import pytest
from rescuevision_api.core.db import Engines
from rescuevision_api.core.uow import IDENTITY_KEY, Database, Identity, IdentityNotSetError
from sqlalchemy import text
from sqlalchemy.exc import InvalidRequestError

from tests.fixtures.factories import Factory


@pytest.fixture
def db(engines: Engines) -> Database:
    return Database(engines)


async def _incident_ids(db: Database, user: UUID) -> tuple[int, set[UUID]]:
    async with db.as_user(user) as session:
        pid = await session.scalar(text("SELECT pg_backend_pid()"))
        rows = await session.execute(text("SELECT id FROM incidents"))
        assert isinstance(pid, int)
        return pid, {row[0] for row in rows}


async def test_two_users_on_one_pooled_connection_never_see_each_others_rows(
    db: Database, factory: Factory
) -> None:
    first_agency = await factory.agency()
    second_agency = await factory.agency(agency_type="FIRE")
    first = await factory.user(agency_id=first_agency)
    second = await factory.user(agency_id=second_agency)
    first_incident = await factory.incident(lead_agency_id=first_agency)
    second_incident = await factory.incident(lead_agency_id=second_agency)

    pid_a, seen_a = await _incident_ids(db, first)
    pid_b, seen_b = await _incident_ids(db, second)
    pid_c, seen_c = await _incident_ids(db, first)

    assert pid_a == pid_b == pid_c, "the units did not share the pooled connection"
    assert seen_a == seen_c == {first_incident}
    assert seen_b == {second_incident}


async def test_the_identity_is_the_units_own(db: Database, factory: Factory) -> None:
    agency = await factory.agency()
    user = await factory.user(agency_id=agency)
    async with db.as_user(user) as session:
        assert await session.scalar(text("SELECT current_setting('app.user_id')")) == str(user)
        assert await session.scalar(text("SELECT app.current_user_id()")) == user


async def test_a_statement_without_identity_is_refused_before_the_database(
    db: Database, engines: Engines
) -> None:
    async with db.pre_identity() as session:
        with pytest.raises(IdentityNotSetError):
            await session.execute(text("SELECT id FROM incidents"))
    async with engines.app.connect() as conn:
        with pytest.raises(IdentityNotSetError):
            await conn.execute(text("SELECT id FROM incidents"))
    async with engines.citizen.connect() as conn:
        with pytest.raises(IdentityNotSetError):
            await conn.execute(text("SELECT id FROM citizen_requests"))


@pytest.mark.parametrize(
    "statement",
    [
        # Mentions an allowed function but does more than call it.
        "SELECT app.get_login(CAST(:e AS citext)), (SELECT count(*) FROM incidents)",
        "SELECT * FROM incidents WHERE app.get_login(CAST(:e AS citext)) IS NOT NULL",
        "WITH x AS (SELECT 1) SELECT * FROM app.get_login(CAST(:e AS citext))",
        "SELECT * FROM app.get_login(CAST(:e AS citext)); DELETE FROM incidents",
        "SELECT app.get_login_evil(:e)",
        "SELECT 1, 2",
    ],
)
async def test_a_statement_that_only_mentions_an_allowed_call_is_refused(
    db: Database, statement: str
) -> None:
    async with db.pre_identity() as session:
        with pytest.raises(IdentityNotSetError):
            await session.execute(text(statement), {"e": "nobody@example.test"})


async def test_the_pre_identity_calls_run_without_identity(db: Database) -> None:
    async with db.pre_identity() as session:
        rows = await session.execute(
            text("SELECT * FROM app.get_login(CAST(:e AS citext))"), {"e": "nobody@example.test"}
        )
        assert rows.all() == []
        state = await session.execute(
            text("SELECT * FROM platform.login_state(:u)"), {"u": uuid4()}
        )
        assert state.one() == (0, None)
        assert await session.scalar(text("SELECT 1")) == 1


@pytest.mark.parametrize("end", ["commit", "rollback"])
async def test_the_identity_is_gone_when_the_transaction_ends(
    db: Database, engines: Engines, factory: Factory, end: str
) -> None:
    agency = await factory.agency()
    user = await factory.user(agency_id=agency)
    # On the connection itself, which stays checked out.
    async with engines.app.connect() as conn:
        await conn.begin()
        await conn.execute(text("SELECT app.set_session_user(:u)"), {"u": user})
        conn.info[IDENTITY_KEY] = Identity("user", user)
        await (conn.commit() if end == "commit" else conn.rollback())
        assert IDENTITY_KEY not in conn.info
        with pytest.raises(IdentityNotSetError):
            await conn.execute(text("SELECT id FROM incidents"))
    # A unit whose code ends its transaction early cannot run anything after it.
    async with db.as_user(user) as session:
        await (session.commit() if end == "commit" else session.rollback())
        with pytest.raises(InvalidRequestError):
            await session.execute(text("SELECT id FROM incidents"))


async def test_the_identity_is_gone_when_the_connection_returns_to_the_pool(
    db: Database, engines: Engines, factory: Factory
) -> None:
    agency = await factory.agency()
    user = await factory.user(agency_id=agency)
    async with db.as_user(user) as session:
        pid = await session.scalar(text("SELECT pg_backend_pid()"))
    async with engines.app.connect() as conn:
        assert IDENTITY_KEY not in conn.info
        with pytest.raises(IdentityNotSetError):
            await conn.execute(text("SELECT id FROM incidents"))
        raw = await conn.get_raw_connection()
        assert raw.driver_connection is not None
        assert await raw.driver_connection.fetchval("SELECT pg_backend_pid()") == pid


class _AbortedError(Exception):
    """Raised inside a unit to abandon it."""


async def _change_then_fail(db: Database, user: UUID) -> None:
    async with db.as_user(user) as session:
        await session.execute(
            text("UPDATE users SET full_name = 'Changed' WHERE id = :u"), {"u": user}
        )
        raise _AbortedError


async def test_an_exception_rolls_the_unit_back(db: Database, factory: Factory) -> None:
    agency = await factory.agency()
    user = await factory.user(agency_id=agency)
    with pytest.raises(_AbortedError):
        await _change_then_fail(db, user)
    async with db.as_user(user) as session:
        name = await session.scalar(text("SELECT full_name FROM users WHERE id = :u"), {"u": user})
    assert name != "Changed"


async def test_the_identity_cannot_be_switched_inside_a_unit(
    db: Database, factory: Factory
) -> None:
    agency = await factory.agency()
    user = await factory.user(agency_id=agency)
    other = await factory.user(agency_id=agency)
    async with db.as_user(user) as session:
        with pytest.raises(IdentityNotSetError):
            await session.execute(text("SELECT app.set_session_user(:u)"), {"u": other})
        with pytest.raises(IdentityNotSetError):
            await session.execute(text("SELECT app.set_session_citizen(:u)"), {"u": uuid4()})


async def test_the_identity_must_be_a_uuid(db: Database) -> None:
    with pytest.raises(TypeError):
        async with db.as_user(cast(UUID, "not-a-uuid")) as session:
            await session.execute(text("SELECT 1"))


async def test_a_citizen_unit_sees_only_its_own_rows(db: Database, factory: Factory) -> None:
    mine = await factory.citizen()
    await factory.citizen()
    async with db.as_citizen(mine) as session:
        rows = await session.execute(text("SELECT id FROM citizens"))
        assert {row[0] for row in rows} == {mine}


async def test_the_server_side_timeouts_are_set(db: Database, factory: Factory) -> None:
    agency = await factory.agency()
    user = await factory.user(agency_id=agency)
    async with db.as_user(user) as session:
        assert await session.scalar(text("SHOW statement_timeout")) == "15s"
        assert await session.scalar(text("SHOW idle_in_transaction_session_timeout")) == "1min"
    async with db.as_worker() as session:
        assert await session.scalar(text("SHOW statement_timeout")) == "5min"


async def test_a_mark_left_without_a_transaction_is_dropped_at_check_in(
    db: Database, engines: Engines, factory: Factory
) -> None:
    """The pool's check-in listener is the second safety net: a mark set on a
    connection that never ran a transaction does not survive its return."""
    assert db.engines is engines  # the guard is installed on these engines
    agency = await factory.agency()
    user = await factory.user(agency_id=agency)
    async with engines.app.connect() as conn:
        conn.info[IDENTITY_KEY] = Identity("user", user)
        raw = await conn.get_raw_connection()
        assert raw.driver_connection is not None
        pid = await raw.driver_connection.fetchval("SELECT pg_backend_pid()")
    async with engines.app.connect() as conn:
        raw = await conn.get_raw_connection()
        assert raw.driver_connection is not None
        assert await raw.driver_connection.fetchval("SELECT pg_backend_pid()") == pid
        assert IDENTITY_KEY not in conn.info
