"""Units of work and the RLS identity on real logins (roadmap step 2.1; B8, OD-08)."""

from __future__ import annotations

import asyncio
from typing import Any, cast
from uuid import UUID, uuid4

import pytest
from asgi_lifespan import LifespanManager
from rescuevision_api.core.db import Engines, create_engines
from rescuevision_api.core.uow import (
    IDENTITY_KEY,
    SETTING_KEY,
    Database,
    Identity,
    IdentityNotSetError,
)
from sqlalchemy import event, text
from sqlalchemy.exc import DBAPIError, InvalidRequestError, PendingRollbackError
from sqlalchemy.ext.asyncio import AsyncEngine

from tests.fixtures.app import build_app, ok_probe
from tests.fixtures.database import IsolatedDatabase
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
        conn.info[SETTING_KEY] = "user"  # what Database._unit does around its setter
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


@pytest.mark.parametrize("unit", ["as_user", "as_citizen"])
@pytest.mark.parametrize(
    "subject", ["not-a-uuid", "01234567-89ab-cdef-0123-456789abcdef", None, 123]
)
async def test_the_identity_must_be_a_uuid(db: Database, unit: str, subject: object) -> None:
    opener = db.as_user if unit == "as_user" else db.as_citizen
    with pytest.raises(TypeError):
        async with opener(cast(UUID, subject)) as session:
            await session.execute(text("SELECT 1"))


async def test_a_citizen_unit_sees_only_its_own_rows(db: Database, factory: Factory) -> None:
    mine = await factory.citizen()
    await factory.citizen()
    async with db.as_citizen(mine) as session:
        rows = await session.execute(text("SELECT id FROM citizens"))
        assert {row[0] for row in rows} == {mine}


async def test_the_server_side_limits_are_set_on_every_login(
    db: Database, factory: Factory
) -> None:
    agency = await factory.agency()
    user = await factory.user(agency_id=agency)
    citizen = await factory.citizen()
    expected = {"user": "15s", "citizen": "15s", "worker": "5min"}
    for login, opener in (
        ("user", db.as_user(user)),
        ("citizen", db.as_citizen(citizen)),
        ("worker", db.as_worker()),
    ):
        async with opener as session:
            assert await session.scalar(text("SHOW statement_timeout")) == expected[login]
            idle = await session.scalar(text("SHOW idle_in_transaction_session_timeout"))
            assert idle == "1min", login
            assert await session.scalar(text("SHOW application_name")) == "rescuevision-api"


async def test_a_slow_statement_is_cancelled_by_the_server(
    database: IsolatedDatabase, factory: Factory
) -> None:
    agency = await factory.agency()
    user = await factory.user(agency_id=agency)
    engines = create_engines(database.settings(db_statement_timeout_ms=1000))
    try:
        db = Database(engines)
        with pytest.raises(DBAPIError, match="statement timeout"):
            async with db.as_user(user) as session:
                await session.execute(text("SELECT pg_sleep(3)"))
    finally:
        await engines.dispose()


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


# --- Review fixes (Gemini step 2.1 test, K_test.md) ---------------------------------

_SWITCHES = [
    "SELECT app.set_session_user(:u);",
    "SELECT app.set_session_user(:u) -- switch",
    "SELECT /* x */ app.set_session_user(:u)",
    'SELECT "app"."set_session_user"(:u)',
    "SELECT app.set_session_user(CAST(:u AS pg_catalog.uuid))",
    "SELECT app.set_session_user(:u), 1",
    "WITH x AS (SELECT 1) SELECT app.set_session_user(:u)",
    "SELECT app.set_session_user(coalesce(CAST(:u AS uuid), CAST(:u AS uuid)))",
    "SELECT set_config('app.user_id', CAST(:u AS text), true)",
    "SELECT pg_catalog.set_config('app.user_id', CAST(:u AS text), false)",
    "SELECT U&\"set\\005fconfig\"('app.user_id', CAST(:u AS text), false)",
]


@pytest.mark.parametrize("statement", _SWITCHES)
async def test_no_spelling_switches_the_identity_inside_a_unit(
    db: Database, factory: Factory, statement: str
) -> None:
    agency = await factory.agency()
    user = await factory.user(agency_id=agency)
    other = await factory.user(agency_id=agency)
    async with db.as_user(user) as session:
        with pytest.raises(IdentityNotSetError):
            await session.execute(text(statement), {"u": other})
    async with db.as_user(user) as session:
        assert await session.scalar(text("SELECT app.current_user_id()")) == user


@pytest.mark.parametrize(
    "statement",
    [
        "SET statement_timeout = 0",
        "SET LOCAL app.user_id = '00000000-0000-4000-8000-000000000000'",
        "  set role rescuevision_worker",
        "RESET ALL",
        "PREPARE p AS SELECT 1",
        "DISCARD ALL",
        "COMMIT",
        "BEGIN",
        "DO $$ BEGIN PERFORM 1; END $$",
    ],
)
async def test_a_unit_cannot_change_session_state(
    db: Database, factory: Factory, statement: str
) -> None:
    agency = await factory.agency()
    user = await factory.user(agency_id=agency)
    async with db.as_user(user) as session:
        pid = await session.scalar(text("SELECT pg_backend_pid()"))
        with pytest.raises(IdentityNotSetError):
            await session.execute(text(statement))
    async with db.as_user(user) as session:
        assert await session.scalar(text("SELECT pg_backend_pid()")) == pid
        assert await session.scalar(text("SHOW statement_timeout")) == "15s"


async def test_savepoints_still_work_inside_a_unit(db: Database, factory: Factory) -> None:
    agency = await factory.agency()
    user = await factory.user(agency_id=agency)
    async with db.as_user(user) as session:
        with pytest.raises(DBAPIError):
            async with session.begin_nested():
                await session.execute(text("SELECT 1 / 0"))
        assert await session.scalar(text("SELECT app.current_user_id()")) == user


async def test_sign_in_code_cannot_take_on_an_identity_by_itself(
    db: Database, factory: Factory
) -> None:
    agency = await factory.agency()
    admin = await factory.user(agency_id=agency, role="AGENCY_ADMIN")
    async with db.pre_identity() as session:
        for setter in ("app.set_session_user", "app.set_session_citizen"):
            with pytest.raises(IdentityNotSetError):
                await session.execute(text(f"SELECT {setter}(:u)"), {"u": admin})


async def test_each_engine_allows_only_its_own_pre_identity_calls(
    db: Database, engines: Engines
) -> None:
    async with engines.citizen.connect() as conn:
        for statement in (
            "SELECT * FROM app.get_login(CAST(:e AS citext))",
            "SELECT * FROM platform.login_state(:e)",
        ):
            with pytest.raises(IdentityNotSetError):
                await conn.execute(text(statement), {"e": "x"})
        assert await conn.scalar(text("SELECT 1")) == 1
    assert db.engines is engines


async def test_a_batch_of_pre_identity_calls_is_refused(db: Database) -> None:
    async with db.pre_identity() as session:
        with pytest.raises(IdentityNotSetError):
            await session.execute(
                text("SELECT * FROM platform.record_login_result(:u, :ok)"),
                [{"u": uuid4(), "ok": False}, {"u": uuid4(), "ok": False}],
            )


async def test_only_a_real_identity_counts(db: Database, engines: Engines) -> None:
    async with engines.app.connect() as conn:
        conn.info[IDENTITY_KEY] = "user"
        with pytest.raises(IdentityNotSetError):
            await conn.execute(text("SELECT id FROM incidents"))
        conn.info.pop(IDENTITY_KEY)
    assert db.engines is engines


async def _sleep_in_unit(db: Database, user: UUID) -> None:
    async with db.as_user(user) as session:
        await session.execute(text("SELECT pg_sleep(5)"))


async def test_a_cancelled_unit_raises_the_cancellation_not_a_cleanup_error(
    db: Database, factory: Factory
) -> None:
    agency = await factory.agency()
    user = await factory.user(agency_id=agency)
    task = asyncio.create_task(_sleep_in_unit(db, user))
    await asyncio.sleep(0.5)
    task.cancel()
    with pytest.raises(asyncio.CancelledError):
        await task
    async with db.as_user(user) as session:
        assert await session.scalar(text("SELECT app.current_user_id()")) == user


async def test_a_timed_out_unit_raises_the_timeout(db: Database, factory: Factory) -> None:
    agency = await factory.agency()
    user = await factory.user(agency_id=agency)
    with pytest.raises(TimeoutError):
        async with asyncio.timeout(0.5):
            await _sleep_in_unit(db, user)
    async with db.as_user(user) as session:
        assert await session.scalar(text("SELECT 1")) == 1


async def _terminated_mid_unit(db: Database, user: UUID, owner: AsyncEngine) -> None:
    async with db.as_user(user) as session:
        pid = await session.scalar(text("SELECT pg_backend_pid()"))
        async with owner.connect() as admin:
            await admin.execute(text("SELECT pg_terminate_backend(:p)"), {"p": pid})
        await session.execute(text("SELECT 1"))


async def test_a_dropped_connection_raises_the_database_error(
    db: Database, factory: Factory, owner: AsyncEngine
) -> None:
    agency = await factory.agency()
    user = await factory.user(agency_id=agency)
    with pytest.raises(DBAPIError) as caught:
        await _terminated_mid_unit(db, user, owner)
    assert not isinstance(caught.value, PendingRollbackError)
    async with db.as_user(user) as session:
        assert await session.scalar(text("SELECT app.current_user_id()")) == user


@pytest.mark.parametrize("end", ["commit", "rollback"])
async def test_the_citizen_identity_is_gone_when_the_transaction_ends(
    db: Database, engines: Engines, factory: Factory, end: str
) -> None:
    citizen = await factory.citizen()
    async with db.as_citizen(citizen) as session:
        conn = await session.connection()
        assert IDENTITY_KEY in conn.info
        await (session.commit() if end == "commit" else session.rollback())
    async with engines.citizen.connect() as raw:
        assert IDENTITY_KEY not in raw.info
        with pytest.raises(IdentityNotSetError):
            await raw.execute(text("SELECT id FROM citizens"))
        with pytest.raises(IdentityNotSetError):
            await raw.execute(text("SELECT app.set_session_citizen(:c)"), {"c": citizen})


async def test_the_app_wires_the_guarded_database(database: IsolatedDatabase) -> None:
    app = build_app(database.settings(), {"database": ok_probe, "storage": ok_probe})
    async with LifespanManager(app):
        assert isinstance(app.state.db, Database)
        for engine in (app.state.engines.app, app.state.engines.citizen):
            async with engine.connect() as conn:
                with pytest.raises(IdentityNotSetError):
                    await conn.execute(text("SELECT id FROM users"))


# --- Step 2.1 re-test fixes (K_retest.md) -------------------------------------------

_LIVE_BYPASSES = [
    "SELECT query_to_xml(CAST(:q AS text), false, true, '')",
    "SELECT * FROM ts_stat(CAST(:q AS text))",
    "SELECT ts_rewrite('a'::tsquery, CAST(:q AS text))",
    "SELECT * FROM pgr_dijkstra(CAST(:q AS text), 1, 2)",
    "SELECT id INTO pg_temp.leaked FROM incidents",
    "ALTER ROLE CURRENT_USER SET statement_timeout = 0",
    "CREATE FUNCTION pg_temp.sw() RETURNS int LANGUAGE sql AS 'SELECT 1'",
    "CREATE TEMP TABLE leaked (secret text)",
    "DECLARE leaked CURSOR WITH HOLD FOR SELECT id FROM incidents",
    "SELECT pg_advisory_lock(777777)",
]


@pytest.mark.parametrize("statement", _LIVE_BYPASSES)
async def test_a_unit_leaves_nothing_behind_for_the_next_user(
    db: Database, factory: Factory, owner: AsyncEngine, statement: str
) -> None:
    agency = await factory.agency()
    user = await factory.user(agency_id=agency)
    other = await factory.user(agency_id=agency)
    async with db.as_user(user) as session:
        pid = await session.scalar(text("SELECT pg_backend_pid()"))
        with pytest.raises(IdentityNotSetError):
            await session.execute(
                text(statement).bindparams(q=f"SELECT app.set_session_user('{other}')")
                if ":q" in statement
                else text(statement)
            )
    async with db.as_user(other) as session:
        assert await session.scalar(text("SELECT pg_backend_pid()")) == pid
        assert await session.scalar(text("SELECT app.current_user_id()")) == other
        assert await session.scalar(text("SHOW statement_timeout")) == "15s"
    async with owner.connect() as admin:
        leftovers = await admin.scalar(
            text(
                "SELECT (SELECT count(*) FROM pg_locks WHERE locktype = 'advisory' AND pid = :p)"
                " + (SELECT count(*) FROM pg_db_role_setting s JOIN pg_roles r"
                "    ON r.oid = s.setrole WHERE r.rolname = 'rv_api')"
            ),
            {"p": pid},
        )
    assert leftovers == 0


async def test_a_failure_while_setting_the_identity_raises_the_real_error(
    db: Database, engines: Engines, factory: Factory
) -> None:
    agency = await factory.agency()
    user = await factory.user(agency_id=agency)
    sync = engines.app.sync_engine

    def drop_during_setter(conn: Any, *args: Any) -> None:
        if "set_session_user" in str(args[1]):
            conn.invalidate()
            msg = "simulated connection loss"
            raise ConnectionResetError(msg)

    event.listen(sync, "before_cursor_execute", drop_during_setter)
    try:
        with pytest.raises(ConnectionResetError):
            async with db.as_user(user):
                pass
    finally:
        event.remove(sync, "before_cursor_execute", drop_during_setter)
    async with db.as_user(user) as session:
        assert await session.scalar(text("SELECT app.current_user_id()")) == user


async def test_the_setter_mark_lives_only_for_the_setter_call(
    db: Database, engines: Engines, factory: Factory
) -> None:
    agency = await factory.agency()
    user = await factory.user(agency_id=agency)
    async with db.as_user(user) as session:
        conn = await session.connection()
        assert SETTING_KEY not in conn.info
        assert IDENTITY_KEY in conn.info
    async with engines.app.connect() as raw:
        assert SETTING_KEY not in raw.info
        assert IDENTITY_KEY not in raw.info
        # Even a mark left behind is cleared when a transaction ends.
        raw.info[SETTING_KEY] = "user"
        await raw.begin()
        await raw.commit()
        assert SETTING_KEY not in raw.info


async def test_installing_the_guard_twice_adds_no_second_listener(engines: Engines) -> None:
    sync = engines.app.sync_engine
    Database(engines)
    counts = (len(sync.dispatch.before_cursor_execute), len(sync.dispatch.commit))
    Database(engines)
    assert (len(sync.dispatch.before_cursor_execute), len(sync.dispatch.commit)) == counts


@pytest.mark.parametrize("soft", [True, False])
async def test_an_invalidated_connection_forgets_the_identity(
    engines: Engines, *, soft: bool
) -> None:
    Database(engines)
    async with engines.app.connect() as conn:
        fairy = await conn.get_raw_connection()
        fairy.info[IDENTITY_KEY] = "stale"
        fairy.info[SETTING_KEY] = "user"
        fairy.invalidate(soft=soft)
        assert IDENTITY_KEY not in fairy.info
        assert SETTING_KEY not in fairy.info


async def test_the_citizen_channel_cannot_keep_a_table_for_the_next_citizen(
    db: Database, factory: Factory
) -> None:
    first, second = await factory.citizen(), await factory.citizen()
    async with db.as_citizen(first) as session:
        pid = await session.scalar(text("SELECT pg_backend_pid()"))
        with pytest.raises(IdentityNotSetError):
            await session.execute(text("SELECT id, phone INTO pg_temp.leaked FROM citizens"))
    async with db.as_citizen(second) as session:
        assert await session.scalar(text("SELECT pg_backend_pid()")) == pid
        assert await session.scalar(text("SELECT to_regclass('pg_temp.leaked')")) is None
