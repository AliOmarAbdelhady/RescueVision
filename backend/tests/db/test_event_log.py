"""The incident event log through real logins (roadmap step 1.4, MIG-01).

checks.sql proves the role matrix inside one transaction; these tests need two
connections at once: cursor order across concurrent transactions and the
NOTIFY wake-up, which PostgreSQL sends only at commit."""

from __future__ import annotations

import asyncio
import json
from uuid import UUID, uuid4

import asyncpg
import pytest
from rescuevision_api.core.db import Engines
from sqlalchemy import text
from sqlalchemy.exc import DBAPIError
from sqlalchemy.ext.asyncio import AsyncConnection

from tests.fixtures.database import IsolatedDatabase
from tests.fixtures.factories import Factory

ALL = json.dumps([{"all": True}])


async def _append(conn: AsyncConnection, user: UUID, incident: UUID, kind: str) -> int:
    await conn.execute(text("SELECT app.set_session_user(:u)"), {"u": user})
    seq = await conn.scalar(
        text("SELECT platform.append_event(:i, :t, 1, CAST(:a AS jsonb), '{}'::jsonb, :c)"),
        {"i": incident, "t": kind, "a": ALL, "c": uuid4()},
    )
    assert isinstance(seq, int)
    return seq


async def _member(factory: Factory) -> tuple[UUID, UUID]:
    agency = await factory.agency()
    incident = await factory.incident(lead_agency_id=agency)
    user = await factory.user(agency_id=agency)
    return user, incident


async def _committed(conn: AsyncConnection, user: UUID) -> list[tuple[int, str]]:
    async with conn.begin():
        await conn.execute(text("SELECT app.set_session_user(:u)"), {"u": user})
        rows = await conn.execute(
            text("SELECT seq, type FROM platform.incident_events ORDER BY seq")
        )
        return [(row[0], row[1]) for row in rows]


async def test_a_second_writer_waits_and_takes_the_next_cursor(
    engines: Engines, factory: Factory
) -> None:
    user, incident = await _member(factory)
    async with engines.app.connect() as first, engines.app.connect() as second:
        await first.begin()
        assert await _append(first, user, incident, "zone.changed") == 1

        await second.begin()
        waiting = asyncio.create_task(_append(second, user, incident, "mission.created"))
        await asyncio.sleep(0.5)
        assert not waiting.done(), "the second append did not wait for the first commit"

        await first.commit()
        assert await asyncio.wait_for(waiting, timeout=10) == 2
        await second.commit()

        assert await _committed(first, user) == [(1, "zone.changed"), (2, "mission.created")]


async def test_a_rolled_back_append_leaves_no_gap(engines: Engines, factory: Factory) -> None:
    user, incident = await _member(factory)
    async with engines.app.connect() as first, engines.app.connect() as second:
        await first.begin()
        assert await _append(first, user, incident, "zone.changed") == 1

        await second.begin()
        waiting = asyncio.create_task(_append(second, user, incident, "mission.created"))
        await asyncio.sleep(0.5)
        await first.rollback()

        assert await asyncio.wait_for(waiting, timeout=10) == 1
        await second.commit()
        assert await _committed(first, user) == [(1, "mission.created")]


async def test_notify_carries_only_the_incident_and_arrives_at_commit(
    database: IsolatedDatabase, engines: Engines, factory: Factory
) -> None:
    user, incident = await _member(factory)
    received: asyncio.Queue[str] = asyncio.Queue()
    listener = await asyncpg.connect(database.login_url("rv_api").replace("+asyncpg", ""))
    try:
        await listener.add_listener(
            "incident_events", lambda _c, _pid, _channel, payload: received.put_nowait(payload)
        )
        async with engines.app.connect() as conn:
            await conn.begin()
            await _append(conn, user, incident, "zone.changed")
            await asyncio.sleep(0.5)
            assert received.empty(), "NOTIFY was sent before commit"
            await conn.commit()

        assert await asyncio.wait_for(received.get(), timeout=10) == str(incident)
    finally:
        await listener.close()


async def test_the_api_cannot_write_or_rewrite_events_directly(
    engines: Engines, factory: Factory
) -> None:
    user, incident = await _member(factory)
    async with engines.app.connect() as conn:
        async with conn.begin():
            await _append(conn, user, incident, "zone.changed")
        for statement in (
            "UPDATE platform.incident_events SET payload = '{}'::jsonb",
            "DELETE FROM platform.incident_events",
            "UPDATE platform.incident_event_counters SET last_seq = 0",
        ):
            async with conn.begin():
                await conn.execute(text("SELECT app.set_session_user(:u)"), {"u": user})
                with pytest.raises(DBAPIError, match="permission denied"):
                    await conn.execute(text(statement))


async def test_the_worker_appends_without_an_actor(engines: Engines, factory: Factory) -> None:
    user, incident = await _member(factory)
    async with engines.worker.connect() as conn, conn.begin():
        seq = await conn.scalar(
            text(
                "SELECT platform.append_event_worker(:i, 'job.progress', 1, "
                "CAST(:a AS jsonb), '{}'::jsonb, :c)"
            ),
            {"i": incident, "a": ALL, "c": uuid4()},
        )
        actor = await conn.scalar(
            text(
                "SELECT actor_id FROM platform.incident_events WHERE incident_id = :i AND seq = 1"
            ),
            {"i": incident},
        )
    assert seq == 1
    assert actor is None
    assert user  # the member exists, yet the worker's event names no one


@pytest.mark.parametrize("login", ["rv_citizen_api", "rv_bi"])
async def test_other_channels_cannot_append(
    database: IsolatedDatabase, factory: Factory, login: str
) -> None:
    _, incident = await _member(factory)
    raw = await asyncpg.connect(database.login_url(login).replace("+asyncpg", ""))
    try:
        args = "($1, 'zone.changed', 1, $2::jsonb, '{}'::jsonb, $3)"
        for query in (
            "SELECT platform.append_event" + args,
            "SELECT platform.append_event_worker" + args,
        ):
            with pytest.raises(asyncpg.InsufficientPrivilegeError):
                await raw.fetchval(query, incident, ALL, uuid4())
    finally:
        await raw.close()
