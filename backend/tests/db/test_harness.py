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
)
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncConnection, AsyncEngine, create_async_engine
from sqlalchemy.pool import NullPool

from tests.fixtures.app import build_app, ok_probe
from tests.fixtures.database import TEMPLATE_DB, IsolatedDatabase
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


@pytest.mark.parametrize("login", ["owner", "rv_bypass", "rv_owner_member"])
async def test_a_login_that_bypasses_rls_is_refused(database: IsolatedDatabase, login: str) -> None:
    """Superuser (the owner), BYPASSRLS, and a member of the owner role are all refused."""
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
    await factory.agency(name="Only in this test")
    template = create_async_engine(database.server.admin_url(TEMPLATE_DB), poolclass=NullPool)
    try:
        async with template.connect() as conn:
            leaked = (
                await conn.execute(
                    text("SELECT count(*) FROM agencies WHERE name = 'Only in this test'")
                )
            ).scalar_one()
    finally:
        await template.dispose()
    assert leaked == 0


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


async def test_readyz_is_ready_against_the_real_database(database: IsolatedDatabase) -> None:
    settings = database.settings()
    engines = create_engines(settings)
    try:
        app = build_app(settings, {"database": partial(ping, engines.app, 10), "storage": ok_probe})
        async with (
            LifespanManager(app) as manager,
            httpx.AsyncClient(
                transport=httpx.ASGITransport(app=manager.app), base_url="https://test"
            ) as http,
        ):
            response = await http.get("/readyz")
    finally:
        await engines.dispose()
    assert response.status_code == 200
    assert response.json()["checks"] == {"database": "ok", "storage": "ok"}
