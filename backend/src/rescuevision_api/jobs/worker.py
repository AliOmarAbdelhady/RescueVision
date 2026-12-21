"""PostgreSQL job relay and worker (OD-15).

Only the job identifier crosses the queue. The relay and dispatch marker commit
on the same psycopg connection. A new lease token fences off old attempts.
"""

import asyncio
from collections.abc import Awaitable, Callable, Mapping
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Any
from uuid import UUID, uuid4

import httpx
import procrastinate
from botocore.exceptions import BotoCoreError, ClientError
from psycopg import AsyncConnection
from psycopg_pool import AsyncConnectionPool
from sqlalchemy import make_url

from rescuevision_api.core.features import EMBEDDINGS, VISION
from rescuevision_api.core.settings import Settings, load_settings
from rescuevision_api.core.storage import Quarantine, create_s3_client
from rescuevision_api.jobs import (
    ai,
    damage,
    delivery,
    embedding,
    footprints,
    ingest_worker,
    pdf,
    products,
    roads,
    uploads,
    vision,
)

type Connection = AsyncConnection[tuple[Any, ...]]
type Pool = AsyncConnectionPool[Connection]
TASK = "rescuevision.execute"
OPTIONS = "-c search_path=procrastinate,public -c statement_timeout=30000 -c lock_timeout=2000"


@dataclass(frozen=True, slots=True)
class Job:
    id: UUID
    token: UUID
    kind: str
    payload: dict[str, Any]
    incident: UUID


type Handler = Callable[[Job], Awaitable[None]]


class RetryableError(Exception):
    """A handler can safely repeat the work after a transient failure."""


async def _enqueue(app: procrastinate.App, conn: Connection, identifier: UUID) -> None:
    await app.configure_task(TASK, connection=conn, queueing_lock=str(identifier)).defer_async(
        identifier=str(identifier)
    )


async def relay(app: procrastinate.App, conn: Connection) -> int:
    """Claim pending work without waiting on another relay or duplicating a job."""
    async with conn.transaction():
        rows = await conn.execute("""
            SELECT o.id,j.id FROM platform.outbox o
            LEFT JOIN public.processing_jobs j ON j.id::text=o.payload->>'job_id'
            WHERE o.kind='JOB' AND o.dispatched_at IS NULL AND o.available_at<=now()
            ORDER BY o.available_at,o.id LIMIT 32 FOR UPDATE OF o SKIP LOCKED
        """)
        batch = await rows.fetchall()
        for entry, identifier in batch:
            if identifier is not None:
                await _enqueue(app, conn, identifier)
            await conn.execute(
                """
                UPDATE platform.outbox SET dispatched_at=clock_timestamp(), attempts=attempts+1,
                    last_error=%s WHERE id=%s
            """,
                (None if identifier else "job_not_found", entry),
            )
        return len(batch)


async def claim(conn: Connection, identifier: UUID) -> Job | None:
    token = uuid4()
    async with conn.transaction():
        row = await (
            await conn.execute(
                """
            UPDATE public.processing_jobs SET status='RUNNING',attempts=attempts+1,
                started_at=now(),heartbeat_at=now(),lease_token=%s,error_code=NULL,
                lease_expires_at=now()+interval '60 seconds'
            WHERE id=%s AND status='QUEUED' AND attempts<max_attempts
              AND platform.job_authorized(id)
            RETURNING job_type,payload,incident_id
        """,
                (token, identifier),
            )
        ).fetchone()
        if row is not None:
            return Job(identifier, token, *row)
        # If the requester lost incident access while queued, fail without running.
        await conn.execute(
            """
            UPDATE public.processing_jobs
               SET status='FAILED',error_code='access_revoked',finished_at=now()
             WHERE id=%s AND status='QUEUED' AND NOT platform.job_authorized(id)
        """,
            (identifier,),
        )
        return None


async def heartbeat(conn: Connection, job: Job) -> bool:
    async with conn.transaction():
        cursor = await conn.execute(
            """
            UPDATE public.processing_jobs SET heartbeat_at=now(),
                lease_expires_at=now()+interval '60 seconds'
            WHERE id=%s AND lease_token=%s AND status='RUNNING' AND lease_expires_at>now()
        """,
            (job.id, job.token),
        )
        if cursor.rowcount:
            await conn.execute(
                """
             SELECT platform.append_event_worker(incident_id,'job.progress',1,
               jsonb_build_array(jsonb_build_object('users',jsonb_build_array(requested_by))),
               jsonb_build_object('job_id',id,'progress_pct',progress_pct),correlation_id,NULL)
             FROM processing_jobs WHERE id=%s AND requested_by IS NOT NULL
               AND correlation_id IS NOT NULL
            """,
                (job.id,),
            )
        return cursor.rowcount == 1


async def finish(conn: Connection, job: Job, error: str | None = None) -> bool:
    async with conn.transaction():
        cursor = await conn.execute(
            """
            UPDATE public.processing_jobs SET status=CASE WHEN %s::text IS NULL
                    THEN 'SUCCEEDED' ELSE 'FAILED' END::job_status,
                finished_at=now(),error_code=%s,lease_token=NULL,lease_expires_at=NULL,
                progress_pct=CASE WHEN %s::text IS NULL THEN 100 ELSE progress_pct END
            WHERE id=%s AND lease_token=%s AND status='RUNNING' AND lease_expires_at>now()
        """,
            (error, error, error, job.id, job.token),
        )
        if cursor.rowcount:
            await conn.execute(
                """
               SELECT platform.append_event_worker(incident_id,'job.finished',1,
                 jsonb_build_array(jsonb_build_object('users',jsonb_build_array(requested_by))),
                 jsonb_build_object('job_id',id,'status',status),correlation_id,NULL)
               FROM processing_jobs WHERE id=%s AND correlation_id IS NOT NULL
                 AND requested_by IS NOT NULL
            """,
                (job.id,),
            )
        return cursor.rowcount == 1


async def reclaim(app: procrastinate.App, conn: Connection) -> int:
    """Retry expired leases atomically. An exhausted attempt is terminal."""
    async with conn.transaction():
        cursor = await conn.execute("""
            WITH expired AS (
                SELECT id FROM public.processing_jobs
                WHERE status='RUNNING' AND lease_expires_at<=now()
                ORDER BY lease_expires_at LIMIT 32 FOR UPDATE SKIP LOCKED
            )
            UPDATE public.processing_jobs j SET
                status=CASE WHEN attempts>=max_attempts THEN 'FAILED' ELSE 'QUEUED' END::job_status,
                error_code=CASE WHEN attempts>=max_attempts THEN 'attempts_exhausted' END,
                finished_at=CASE WHEN attempts>=max_attempts THEN now() END,
                lease_token=NULL,lease_expires_at=NULL
            FROM expired WHERE j.id=expired.id RETURNING j.id,j.status
        """)
        batch = await cursor.fetchall()
        for identifier, status in batch:
            if status == "QUEUED":
                await _enqueue(app, conn, identifier)
        return len(batch)


async def _execute(pool: Pool, job: Job, handler: Handler) -> None:
    done = asyncio.Event()

    async def work() -> None:
        try:
            await handler(job)
        finally:
            done.set()

    async with asyncio.TaskGroup() as group:
        active = group.create_task(work())
        while not done.is_set():
            try:
                await asyncio.wait_for(done.wait(), 15)
            except TimeoutError:
                async with pool.connection() as conn:
                    if not await heartbeat(conn, job):
                        active.cancel()
                        return


async def _defer_ai(app: procrastinate.App, conn: Connection, job: Job) -> None:
    async with conn.transaction():
        result = await conn.execute(
            """
           UPDATE processing_jobs SET status='QUEUED',error_code='ai_unavailable',
              lease_token=NULL,lease_expires_at=NULL,heartbeat_at=NULL,
              attempts=greatest(0,attempts-1)
           WHERE id=%s AND lease_token=%s AND status='RUNNING' AND lease_expires_at>now()
        """,
            (job.id, job.token),
        )
        if result.rowcount:
            await app.configure_task(
                TASK, connection=conn, queueing_lock=str(job.id), schedule_in={"seconds": 30}
            ).defer_async(identifier=str(job.id))


def configure(pool: Pool, handlers: Mapping[str, Handler]) -> procrastinate.App:
    app = procrastinate.App(connector=procrastinate.PsycopgConnector())

    @app.task(name=TASK, queue="heavy")
    async def execute(identifier: str) -> None:
        async with pool.connection() as conn:
            job = await claim(conn, UUID(identifier))
        if job is None:
            return
        handler = handlers.get(job.kind)
        if handler is None:
            async with pool.connection() as conn:
                await finish(conn, job, "handler_unavailable")
            return
        try:
            await _execute(pool, job, handler)
        except* ai.UnavailableError:
            async with pool.connection() as conn:
                await _defer_ai(app, conn, job)
        except* (damage.InvalidAnalysisError, ai.ContractError):
            async with pool.connection() as conn:
                await finish(conn, job, "invalid_analysis")
        except* RetryableError:
            # Leave the lease for the bounded expiry path. No handler text is logged.
            async with pool.connection() as conn:
                await conn.execute(
                    """
                    UPDATE public.processing_jobs SET lease_expires_at=now()
                    WHERE id=%s AND lease_token=%s
                """,
                    (job.id, job.token),
                )
        else:
            async with pool.connection() as conn:
                await finish(conn, job)

    return app


async def expire_receipts(conn: Connection) -> int:
    async with conn.transaction():
        result = await conn.execute("""
            DELETE FROM platform.idempotency_keys WHERE id IN (
              SELECT id FROM platform.idempotency_keys WHERE expires_at<now()
              ORDER BY expires_at LIMIT 100)
        """)
        return result.rowcount


async def expire_assignments(conn: Connection) -> int:
    async with conn.transaction():
        row = await (await conn.execute("SELECT platform.expire_incident_assignments()")).fetchone()
        return int(row[0]) if row else 0


async def purge_utility_replays(conn: Connection) -> int:
    async with conn.transaction():
        result = await conn.execute("""
            DELETE FROM platform.utility_feed_replays
            WHERE (key_id, signature) IN (
              SELECT key_id, signature FROM platform.utility_feed_replays
              WHERE seen_at < now() - interval '10 minutes'
              ORDER BY seen_at LIMIT 100
            )
        """)
        return result.rowcount


async def purge_expired_data(conn: Connection) -> dict[str, int]:
    async with conn.transaction():
        row = await (await conn.execute("SELECT platform.purge_expired_data()")).fetchone()
        return dict(row[0]) if row and isinstance(row[0], dict) else {}


async def maintain(
    app: procrastinate.App,
    pool: Pool,
    stop: asyncio.Event,
    *,
    retention_enabled: bool = False,
) -> None:
    while not stop.is_set():
        async with pool.connection() as conn:
            await relay(app, conn)
            await reclaim(app, conn)
            await expire_receipts(conn)
            await expire_assignments(conn)
            await purge_utility_replays(conn)
            if retention_enabled:
                await purge_expired_data(conn)
        try:
            await asyncio.wait_for(stop.wait(), 1)
        except TimeoutError:
            continue


def worker_pool(dsn: str) -> Pool:
    url = make_url(dsn).set(drivername="postgresql").render_as_string(hide_password=False)
    return AsyncConnectionPool(
        conninfo=url,
        kwargs={"options": OPTIONS, "autocommit": True},
        min_size=1,
        max_size=6,
        open=False,
    )


async def serve(handlers: Mapping[str, Handler]) -> None:
    settings = load_settings()
    s3 = create_s3_client(settings)
    try:
        await _run(handlers, settings, Quarantine(s3, settings.s3_bucket))
    finally:
        s3.close()


def _embedding_handler(
    pool: Pool, client: ai.Client, settings: Settings, storage: Quarantine
) -> Handler:
    async def run(job: Job) -> None:
        if not EMBEDDINGS.enabled(settings.embeddings_enabled, datetime.now(UTC).date()):
            raise damage.InvalidAnalysisError
        if "building_id" in job.payload:
            try:
                await embedding.embed_building(pool, storage, client, job)
            except (OSError, ClientError, BotoCoreError) as exc:
                raise RetryableError from exc
        else:
            await embedding.embed(pool, client, job)

    return run


def _pdf_handler(pool: Pool, storage: Quarantine) -> Handler:
    async def report(job: Job) -> None:
        async with pool.connection() as conn:
            try:
                await pdf.export(conn, storage, job)
            except pdf.ReportChangedError:
                await finish(conn, job, "report_changed")
            except (OSError, ClientError, BotoCoreError) as exc:
                raise RetryableError from exc

    return report


def _raster_handler(pool: Pool, storage: Quarantine) -> Handler:
    async def register_raster(job: Job) -> None:
        async with pool.connection() as conn:
            try:
                if "ingest_step_id" in job.payload:
                    await ingest_worker.execute_step(conn, storage, job)
                else:
                    await products.register(conn, storage, job)
            except products.InvalidProductError:
                await finish(conn, job, "invalid_raster")
            except products.StorageError as exc:
                raise RetryableError from exc

    return register_raster


def _analyze_handler(
    pool: Pool, client: ai.Client, settings: Settings, storage: Quarantine
) -> Handler:
    async def analyze(job: Job) -> None:
        if "ingest_step_id" in job.payload:
            async with pool.connection() as conn:
                await ingest_worker.execute_step(conn, storage, job)
            return
        if job.payload.get("tasks") == ["PERSON_DETECTION"]:
            if not VISION.enabled(settings.vision_enabled, datetime.now(UTC).date()):
                raise damage.InvalidAnalysisError
            await vision.detect(pool, client, job, policy=settings.stationary_policy)
        else:
            await damage.analyze(pool, storage, client, job)

    return analyze


async def _run(handlers: Mapping[str, Handler], settings: Settings, storage: Quarantine) -> None:
    async with (
        worker_pool(settings.database_url_worker.get_secret_value()) as pool,
        httpx.AsyncClient(trust_env=False, follow_redirects=False) as http,
    ):
        client = ai.Client(http)

        async def import_roads(job: Job) -> None:
            async with pool.connection() as conn:
                try:
                    await roads.load(conn, storage, job)
                except roads.InvalidNetworkError:
                    await finish(conn, job, "invalid_road_network")
                except roads.StorageError as exc:
                    raise RetryableError from exc

        async def import_buildings(job: Job) -> None:
            async with pool.connection() as conn:
                try:
                    await footprints.load(conn, storage, job)
                except roads.InvalidNetworkError:
                    await finish(conn, job, "invalid_building_map")
                except roads.StorageError as exc:
                    raise RetryableError from exc

        app = configure(
            pool,
            {
                "EMBED": _embedding_handler(pool, client, settings, storage),
                "REPORT": _pdf_handler(pool, storage),
                "REGISTER_RASTER": _raster_handler(pool, storage),
                "IMPORT_BUILDINGS": import_buildings,
                "IMPORT_ROADS": import_roads,
                "ANALYZE": _analyze_handler(pool, client, settings, storage),
                **handlers,
            },
        )
        async with app.open_async(pool=pool), asyncio.TaskGroup() as group:
            stop = asyncio.Event()
            group.create_task(
                maintain(app, pool, stop, retention_enabled=settings.retention_purge_enabled)
            )
            group.create_task(uploads.process(pool, storage, stop))
            group.create_task(ingest_worker.process(pool, storage, stop))
            sender = (
                delivery.UnconfiguredSender()
                if settings.environment == "production"
                else delivery.DevelopmentSender()
            )
            group.create_task(
                delivery.deliver(pool, delivery.Providers(sender, sender, sender), stop)
            )
            try:
                await app.run_worker_async(queues=["heavy"], concurrency=1, listen_notify=False)
            finally:
                stop.set()


def main() -> None:
    asyncio.run(serve({}))
