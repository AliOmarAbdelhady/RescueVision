"""The test harness itself (roadmap step 1.2): real PostGIS 18, real roles, RLS that
works, no demo data, one database per test (T3, B8, D7)."""

from __future__ import annotations

from functools import partial
from uuid import UUID

import httpx
import pytest
from asgi_lifespan import LifespanManager
from pydantic import SecretStr
from rescuevision_api.core.db import (
    DatabaseUnavailableError,
    Engines,
    PrivilegedLoginError,
    create_engines,
    ping,
    ping_all,
)
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncConnection, AsyncEngine, create_async_engine
from sqlalchemy.pool import NullPool

from tests.fixtures.app import build_app
from tests.fixtures.database import TEMPLATE_DB, IsolatedDatabase, new_database_name
from tests.fixtures.factories import Factory


async def _visible_incidents(conn: AsyncConnection, user_id: UUID) -> set[UUID]:
    """Incidents ``user_id`` may read, in one transaction acting as that user."""
    async with conn.begin():
        await conn.execute(text("SELECT app.set_session_user(:uid)"), {"uid": user_id})
        rows = await conn.execute(text("SELECT id FROM incidents"))
        return {row[0] for row in rows}


async def test_the_app_role_reads_only_its_own_agencys_incident(
    engines: Engines, factory: Factory
) -> None:
    own_agency = await factory.agency(agency_type="FIRE")
    other_agency = await factory.agency(agency_type="POLICE")
    own_incident = await factory.incident(lead_agency_id=own_agency)
    other_incident = await factory.incident(lead_agency_id=other_agency)
    responder = await factory.user(agency_id=own_agency)

    async with engines.app.connect() as conn:
        visible = await _visible_incidents(conn, responder)

    assert own_incident in visible  # allowed
    assert other_incident not in visible  # denied


async def test_one_connection_reused_for_two_users_never_leaks_identity(
    engines: Engines, factory: Factory
) -> None:
    """The identity is transaction-local (B8): the second user on the same pooled
    connection sees only their own agency's incident."""
    agency_a = await factory.agency()
    agency_b = await factory.agency()
    incident_a = await factory.incident(lead_agency_id=agency_a)
    incident_b = await factory.incident(lead_agency_id=agency_b)
    user_a = await factory.user(agency_id=agency_a)
    user_b = await factory.user(agency_id=agency_b)

    async with engines.app.connect() as conn:
        seen_by_a = await _visible_incidents(conn, user_a)
        seen_by_b = await _visible_incidents(conn, user_b)
        async with conn.begin():
            leftover = (
                await conn.execute(text("SELECT current_setting('app.user_id', true)"))
            ).scalar_one()

    assert seen_by_a == {incident_a}
    assert seen_by_b == {incident_b}
    assert leftover in (None, "")


async def test_without_a_user_the_app_role_sees_nothing(engines: Engines, factory: Factory) -> None:
    agency = await factory.agency()
    await factory.incident(lead_agency_id=agency)
    await factory.incident(lead_agency_id=agency, historical=True)
    async with engines.app.connect() as conn:
        count = (await conn.execute(text("SELECT count(*) FROM incidents"))).scalar_one()
    assert count == 0


async def test_each_engine_logs_in_as_its_real_role(engines: Engines) -> None:
    expected = {
        "app": ("rv_api", "rescuevision_app"),
        "citizen": ("rv_citizen_api", "rescuevision_citizen"),
        "worker": ("rv_worker", "rescuevision_worker"),
    }
    for name, (login, group) in expected.items():
        engine: AsyncEngine = getattr(engines, name)
        async with engine.connect() as conn:
            row = (
                await conn.execute(
                    text(
                        "SELECT current_user, r.rolsuper, r.rolbypassrls, pg_has_role(:g, 'MEMBER')"
                        " FROM pg_roles r WHERE r.rolname = current_user"
                    ),
                    {"g": group},
                )
            ).one()
        assert tuple(row) == (login, False, False, True), name


PRIVILEGED = [
    "owner",  # the superuser that owns the schema
    "rv_bypass",  # BYPASSRLS itself
    "rv_owner_member",  # a member of the owner role
    "rv_chain_super",  # a member of a superuser group that owns nothing
    "rv_chain_bypass",  # a member of a BYPASSRLS group that owns nothing
    "rv_masked_super",  # a superuser that starts as rescuevision_app (ALTER ROLE ... SET role)
    "rv_masked_bypass",  # the same with BYPASSRLS
    "rv_other_owner",  # owns a table in a schema other than public
]


async def _own_a_table_outside_public(owner: AsyncEngine, login: str) -> None:
    async with owner.begin() as conn:
        await conn.execute(text("CREATE SCHEMA zz_elsewhere"))
        await conn.execute(text("CREATE TABLE zz_elsewhere.owned (id int)"))
        await conn.execute(text(f"ALTER TABLE zz_elsewhere.owned OWNER TO {login}"))


@pytest.mark.parametrize("login", PRIVILEGED)
async def test_a_login_that_could_bypass_rls_is_refused(
    database: IsolatedDatabase, owner: AsyncEngine, login: str
) -> None:
    if login == "rv_other_owner":
        await _own_a_table_outside_public(owner, login)
    url = database.owner_url if login == "owner" else database.login_url(login)
    engines = create_engines(database.settings(database_url_app=SecretStr(url)))
    try:
        with pytest.raises(PrivilegedLoginError):
            async with engines.app.connect():
                pass
        with pytest.raises(DatabaseUnavailableError) as caught:
            await ping(engines.app, 10)
        assert isinstance(caught.value.__cause__, PrivilegedLoginError)
    finally:
        await engines.dispose()


async def test_the_same_login_is_allowed_until_it_owns_a_table(
    database: IsolatedDatabase, owner: AsyncEngine
) -> None:
    """The control for rv_other_owner: what the guard refuses is the ownership."""
    engines = create_engines(
        database.settings(database_url_app=SecretStr(database.login_url("rv_other_owner")))
    )
    try:
        await ping(engines.app, 10)
        await engines.app.dispose()
        await _own_a_table_outside_public(owner, "rv_other_owner")
        with pytest.raises(PrivilegedLoginError):
            async with engines.app.connect():
                pass
    finally:
        await engines.dispose()


async def test_readiness_pings_the_staff_and_the_citizen_login(
    database: IsolatedDatabase,
) -> None:
    """Both logins the API uses are checked; a privileged citizen login is not ready."""
    good = create_engines(database.settings())
    bad = create_engines(
        database.settings(database_url_citizen=SecretStr(database.login_url("rv_bypass")))
    )
    try:
        await ping_all((good.app, good.citizen), 10)
        with pytest.raises(DatabaseUnavailableError) as caught:
            await ping_all((bad.app, bad.citizen), 10)
        assert isinstance(caught.value.__cause__, PrivilegedLoginError)
    finally:
        await good.dispose()
        await bad.dispose()


async def test_the_default_database_probe_covers_both_api_logins(
    database: IsolatedDatabase,
) -> None:
    app = build_app(database.settings(), None)
    async with LifespanManager(app):
        probe = app.state.readiness_probes["database"]
        assert isinstance(probe, partial)
        assert probe.func is ping_all
        assert probe.args[0] == (app.state.engines.app, app.state.engines.citizen)


async def _sees(engines: Engines, user: UUID, incident: UUID) -> bool:
    """Whether ``user`` may see ``incident`` through participation (the function
    behind every child table's policy, not only the incidents table)."""
    async with engines.app.connect() as conn, conn.begin():
        await conn.execute(text("SELECT app.set_session_user(:u)"), {"u": user})
        visible = await conn.scalar(
            text("SELECT CAST(:i AS uuid) = ANY (app.visible_incident_ids())"), {"i": incident}
        )
    return bool(visible)


async def test_participation_decides_who_sees_an_incident(
    engines: Engines, factory: Factory
) -> None:
    lead = await factory.agency(agency_type="FIRE")
    support = await factory.agency(agency_type="EMS")
    invited = await factory.agency(agency_type="POLICE")
    withdrawn = await factory.agency(agency_type="GOVERNMENT")
    incident = await factory.incident(lead_agency_id=lead)
    await factory.join(incident, support, status="ACTIVE")
    await factory.join(incident, invited, status="INVITED")
    await factory.join(incident, withdrawn, status="WITHDRAWN")

    assert await _sees(engines, await factory.user(agency_id=lead), incident)
    assert await _sees(engines, await factory.user(agency_id=support, role="COMMANDER"), incident)
    assert not await _sees(engines, await factory.user(agency_id=invited), incident)
    assert not await _sees(engines, await factory.user(agency_id=withdrawn), incident)
    assert await _sees(engines, await factory.user(agency_id=None, role="PLATFORM_ADMIN"), incident)
    for status in ("SUSPENDED", "INVITED"):
        assert not await _sees(
            engines, await factory.user(agency_id=lead, status=status), incident
        ), status


async def test_the_demo_scenario_is_absent(owner: AsyncEngine) -> None:
    """Tests build their own data (D7); the demo seed is never loaded."""
    async with owner.connect() as conn:
        incidents = (await conn.execute(text("SELECT count(*) FROM incidents"))).scalar_one()
        users = (await conn.execute(text("SELECT count(*) FROM users"))).scalar_one()
        roles = (await conn.execute(text("SELECT count(*) FROM roles"))).scalar_one()
    assert (incidents, users) == (0, 0)
    assert roles == 5  # the reference seed is there


async def test_a_write_in_one_test_database_never_reaches_the_template(
    database: IsolatedDatabase, factory: Factory
) -> None:
    """Nobody may connect to the template (that would race with copying it), so
    a second copy made after the write shows the template is unchanged."""
    await factory.agency(name="Only in this test")
    admin = create_async_engine(
        database.server.admin_url("postgres"), isolation_level="AUTOCOMMIT", poolclass=NullPool
    )
    second = new_database_name()
    try:
        async with admin.connect() as conn:
            await conn.execute(text(f'CREATE DATABASE "{second}" TEMPLATE {TEMPLATE_DB}'))
        copy = create_async_engine(database.server.admin_url(second), poolclass=NullPool)
        try:
            async with copy.connect() as conn:
                leaked = await conn.scalar(
                    text("SELECT count(*) FROM agencies WHERE name = 'Only in this test'")
                )
        finally:
            await copy.dispose()
        async with admin.connect() as conn:
            allowed = await conn.scalar(
                text("SELECT datallowconn FROM pg_database WHERE datname = :t"), {"t": TEMPLATE_DB}
            )
    finally:
        async with admin.connect() as conn:
            await conn.execute(text(f'DROP DATABASE IF EXISTS "{second}" WITH (FORCE)'))
        await admin.dispose()
    assert leaked == 0
    assert allowed is False


async def test_the_server_has_the_tested_versions(owner: AsyncEngine) -> None:
    async with owner.connect() as conn:
        server = (await conn.execute(text("SHOW server_version_num"))).scalar_one()
        extensions: dict[str, str] = dict(
            (await conn.execute(text("SELECT extname, extversion FROM pg_extension"))).all()
        )
    assert int(server) // 10000 == 18
    assert extensions["postgis"].startswith("3.6")
    assert extensions["pgrouting"].startswith("4.")
    assert "vector" in extensions
    assert "citext" in extensions


async def test_readyz_is_ready_against_the_real_database(db_client: httpx.AsyncClient) -> None:
    response = await db_client.get("/readyz")
    assert response.status_code == 200
    assert response.json()["checks"] == {"database": "ok", "storage": "ok"}
