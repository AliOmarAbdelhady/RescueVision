"""Run relay transactions and Procrastinate on the worker login."""

import asyncio
from collections.abc import AsyncIterator
from uuid import UUID

import pytest
from rescuevision_api.jobs import worker
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncEngine

from tests.fixtures.crash import crash_worker
from tests.fixtures.database import IsolatedDatabase
from tests.fixtures.factories import Factory


@pytest.fixture
async def pool(database: IsolatedDatabase) -> AsyncIterator[worker.Pool]:
    async with worker.worker_pool(database.login_url("rv_worker")) as pool:
        yield pool


@pytest.fixture
async def identifier(factory: Factory, owner: AsyncEngine) -> UUID:
    agency = await factory.agency()
    incident = await factory.incident(lead_agency_id=agency)
    async with owner.begin() as conn:
        job: UUID = (
            await conn.execute(
                text("""
            INSERT INTO processing_jobs(incident_id,job_type,max_attempts)
            VALUES (:incident,'EMBED',2)
            RETURNING id
        """),
                {"incident": incident},
            )
        ).scalar_one()
        await conn.execute(
            text("""
            INSERT INTO platform.outbox(kind,payload)
            VALUES ('JOB',jsonb_build_object('job_id',CAST(:id AS uuid)))
        """),
            {"id": job},
        )
    return job


async def test_atomic_relay_and_real_worker(pool: worker.Pool, identifier: UUID) -> None:
    received = []

    async def process(job: worker.Job) -> None:
        received.append(job.id)

    app = worker.configure(pool, {"EMBED": process})
    async with app.open_async(pool=pool):
        async with pool.connection() as conn:
            async with conn.transaction(force_rollback=True):
                assert await worker.relay(app, conn) == 1
            assert await (
                await conn.execute("SELECT count(*) FROM procrastinate_jobs")
            ).fetchone() == (0,)
        async with pool.connection() as first, pool.connection() as second:
            results = await asyncio.gather(worker.relay(app, first), worker.relay(app, second))
            assert sorted(results) == [0, 1]
        await app.run_worker_async(
            queues=["heavy"], wait=False, install_signal_handlers=False, listen_notify=False
        )
        assert received == [identifier]
        async with pool.connection() as conn:
            assert await worker.claim(conn, identifier) is None
            assert await (
                await conn.execute(
                    "SELECT status,attempts,progress_pct FROM processing_jobs WHERE id=%s",
                    (identifier,),
                )
            ).fetchone() == ("SUCCEEDED", 1, 100)


async def test_expired_lease_has_one_successor_and_fences_old_worker(
    pool: worker.Pool, identifier: UUID
) -> None:
    app = worker.configure(pool, {})
    async with app.open_async(pool=pool), pool.connection() as conn:
        job = await worker.claim(conn, identifier)
        assert job
        assert await worker.heartbeat(conn, job)
        assert await worker.reclaim(app, conn) == 0
        await conn.execute(
            "UPDATE processing_jobs SET lease_expires_at=now() WHERE id=%s", (identifier,)
        )
        assert await worker.reclaim(app, conn) == 1
        assert await worker.reclaim(app, conn) == 0
        successor = await worker.claim(conn, identifier)
        assert successor
        assert successor.token != job.token
        assert not await worker.heartbeat(conn, job)
        assert not await worker.finish(conn, job)
        await conn.execute(
            "UPDATE processing_jobs SET lease_expires_at=now() WHERE id=%s", (identifier,)
        )
        assert await worker.reclaim(app, conn) == 1
        assert await worker.claim(conn, identifier) is None
        assert await (
            await conn.execute(
                "SELECT status,attempts,error_code FROM processing_jobs WHERE id=%s", (identifier,)
            )
        ).fetchone() == ("FAILED", 2, "attempts_exhausted")


async def test_unknown_job_type_fails_explicitly(pool: worker.Pool, identifier: UUID) -> None:
    app = worker.configure(pool, {})
    async with app.open_async(pool=pool):
        async with pool.connection() as conn:
            assert await worker.relay(app, conn) == 1
        await app.run_worker_async(
            queues=["heavy"], wait=False, install_signal_handlers=False, listen_notify=False
        )
        async with pool.connection() as conn:
            assert await (
                await conn.execute(
                    "SELECT status,error_code FROM processing_jobs WHERE id=%s", (identifier,)
                )
            ).fetchone() == ("FAILED", "handler_unavailable")


async def test_killed_process_loses_its_lease(
    database: IsolatedDatabase, pool: worker.Pool, identifier: UUID
) -> None:
    lost = await crash_worker(database, identifier)
    app = worker.configure(pool, {})
    async with app.open_async(pool=pool), pool.connection() as conn:
        assert await worker.reclaim(app, conn) == 0
        await conn.execute(
            "UPDATE processing_jobs SET lease_expires_at=now() WHERE id=%s", (identifier,)
        )
        assert await worker.reclaim(app, conn) == 1
        replacement = await worker.claim(conn, identifier)
        assert replacement
        assert replacement.token != lost.token
        assert not await worker.finish(conn, lost)
        assert await worker.finish(conn, replacement)


async def test_lease_events_are_scoped_to_the_requester(
    factory: Factory, owner: AsyncEngine, pool: worker.Pool
) -> None:
    agency = await factory.agency()
    incident = await factory.incident(lead_agency_id=agency)
    analyst = await factory.user(agency_id=agency, role="ANALYST")
    async with owner.begin() as conn:
        identifier: UUID = (
            await conn.execute(
                text("""
                INSERT INTO processing_jobs(incident_id,job_type,requested_by,correlation_id)
                VALUES (:incident,'EMBED',:actor,gen_random_uuid()) RETURNING id
                """),
                {"incident": incident, "actor": analyst},
            )
        ).scalar_one()
    async with pool.connection() as connection:
        job = await worker.claim(connection, identifier)
        assert job
        assert await worker.heartbeat(connection, job)
        assert await worker.finish(connection, job)
        assert not await worker.heartbeat(connection, job)
        assert not await worker.finish(connection, job)
    async with owner.connect() as conn:
        events = (
            await conn.execute(
                text("""
                SELECT type,audience,payload FROM platform.incident_events
                WHERE incident_id=:incident ORDER BY seq
                """),
                {"incident": incident},
            )
        ).all()
    assert [entry.type for entry in events] == ["job.progress", "job.finished"]
    for entry in events:
        assert entry.audience == [{"users": [str(analyst)]}]
        assert entry.payload["job_id"] == str(identifier)
    assert events[1].payload["status"] == "SUCCEEDED"
