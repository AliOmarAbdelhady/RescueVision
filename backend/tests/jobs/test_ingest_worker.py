"""DB-backed worker tests for bulk ingest scheduling, fencing, cancel and orthomosaic completion.

These tests require PostgreSQL + storage (run during PR stage with make check).
"""

from __future__ import annotations

import asyncio
import hashlib
from typing import TYPE_CHECKING
from uuid import UUID, uuid4

import numpy as np
import rasterio
from rasterio.transform import from_bounds
from rescuevision_api.jobs import ingest_worker, worker
from sqlalchemy import text

if TYPE_CHECKING:
    from pathlib import Path

    from rescuevision_api.core.storage import Quarantine
    from sqlalchemy.ext.asyncio import AsyncEngine

    from tests.fixtures.database import IsolatedDatabase
    from tests.fixtures.factories import Factory


def _write_ortho(path: Path) -> tuple[bytes, str]:
    data = np.zeros((3, 16, 16), dtype=np.uint8)
    with rasterio.open(
        path,
        "w",
        driver="GTiff",
        height=16,
        width=16,
        count=3,
        dtype="uint8",
        crs="EPSG:4326",
        transform=from_bounds(31.23, 30.04, 31.24, 30.05, 16, 16),
    ) as dst:
        dst.write(data)
    raw = path.read_bytes()
    return raw, hashlib.sha256(raw).hexdigest()


async def test_supplied_orthomosaic_reaches_succeeded_and_completes_batch(
    database: IsolatedDatabase,
    owner: AsyncEngine,
    factory: Factory,
    store: Quarantine,
    tmp_path: Path,
) -> None:
    agency = await factory.agency()
    incident = await factory.incident(lead_agency_id=agency)
    analyst = await factory.user(agency_id=agency, role="ANALYST")
    raw, digest = _write_ortho(tmp_path / "ortho.tif")
    file_id = uuid4()
    q_key = f"quarantine/{file_id}"
    store.client.put_object(Bucket=store.bucket, Key=q_key, Body=raw, ContentType="image/tiff")

    async with owner.begin() as conn:
        batch_id: UUID = (
            await conn.execute(
                text("""
                INSERT INTO platform.ingest_batches(incident_id,owner_user_id,name,state)
                VALUES (:inc,:owner,'Ortho Flight','UPLOADING') RETURNING id
            """),
                {"inc": incident, "owner": analyst},
            )
        ).scalar_one()
        await conn.execute(
            text("""
            INSERT INTO platform.ingest_files(
                id,batch_id,incident_id,client_id,relative_path,quarantine_key,
                size_bytes,sha256,mime_type,media_kind,product_target,state
            ) VALUES (
                :id,:batch,:inc,'ortho-1','flight/ortho.tif',:key,
                :size,:sha,'image/tiff','GEOTIFF','ORTHOMOSAIC','UPLOADED'
            )
        """),
            {
                "id": file_id,
                "batch": batch_id,
                "inc": incident,
                "key": q_key,
                "size": len(raw),
                "sha": digest,
            },
        )

    async with (
        worker.worker_pool(database.login_url("rv_worker")) as pool,
        pool.connection() as conn,
    ):
        assert await ingest_worker.verify_one_file(conn, store)
        # Auto-preflight moved batch to READY; install only ORTHOMOSAIC step to prove COMPLETED.
        step_id = uuid4()
        async with conn.transaction():
            await conn.execute(
                "UPDATE platform.ingest_batches SET state='RUNNING' WHERE id=%s", (batch_id,)
            )
            await conn.execute(
                """
                INSERT INTO platform.ingest_steps(
                    id,batch_id,incident_id,logical_key,stage,state,
                    units_total,input_file_ids
                ) VALUES (%s,%s,%s,'orthomosaic','ORTHOMOSAIC','PENDING',1,ARRAY[%s]::uuid[])
            """,
                (step_id, batch_id, incident, file_id),
            )
        assert await ingest_worker.schedule_pending_steps(conn) == 1
        row = await (
            await conn.execute(
                "SELECT id FROM public.processing_jobs WHERE payload->>'ingest_step_id'=%s",
                (str(step_id),),
            )
        ).fetchone()
        assert row is not None
        job = await worker.claim(conn, row[0])
        assert job is not None
        await ingest_worker.execute_step(conn, store, job)
        assert await worker.finish(conn, job)

    async with owner.connect() as conn:
        step_state = await conn.scalar(
            text("SELECT state FROM platform.ingest_steps WHERE id=:id"), {"id": step_id}
        )
        batch_state = await conn.scalar(
            text("SELECT state FROM platform.ingest_batches WHERE id=:id"), {"id": batch_id}
        )
        artifacts = await conn.scalar(
            text("SELECT count(*) FROM platform.ingest_artifacts WHERE batch_id=:id"),
            {"id": batch_id},
        )
        assert step_state == "SUCCEEDED"
        assert batch_state == "COMPLETED"
        assert artifacts == 1
        assert (
            await conn.scalar(
                text("""
            SELECT count(*) FROM platform.ingest_artifacts a
            JOIN raster_products r ON r.id=a.raster_product_id
            WHERE a.batch_id=:id AND r.product_type='ORTHOMOSAIC'
              AND ST_Equals(r.bounds, ST_MakeEnvelope(31.23,30.04,31.24,30.05,4326))
            """),
                {"id": batch_id},
            )
            == 1
        )


async def test_killed_worker_reclaims_once_and_fences_late_or_cancelled_completion(
    database: IsolatedDatabase,
    owner: AsyncEngine,
    factory: Factory,
    store: Quarantine,
    tmp_path: Path,
) -> None:
    agency = await factory.agency()
    incident = await factory.incident(lead_agency_id=agency)
    analyst = await factory.user(agency_id=agency, role="ANALYST")
    raw, digest = _write_ortho(tmp_path / "ortho2.tif")
    file_id = uuid4()
    promoted_key = f"incidents/{incident}/media/{file_id}"
    store.client.put_object(
        Bucket=store.bucket, Key=promoted_key, Body=raw, ContentType="image/tiff"
    )

    async with owner.begin() as conn:
        batch_id: UUID = (
            await conn.execute(
                text("""
                INSERT INTO platform.ingest_batches(incident_id,owner_user_id,name,state)
                VALUES (:inc,:owner,'Fence Flight','RUNNING') RETURNING id
            """),
                {"inc": incident, "owner": analyst},
            )
        ).scalar_one()
        await conn.execute(
            text("""
            INSERT INTO platform.ingest_files(
                id,batch_id,incident_id,client_id,relative_path,quarantine_key,
                size_bytes,sha256,mime_type,media_kind,product_target,state
            ) VALUES (
                :id,:batch,:inc,'ortho-2','flight/ortho2.tif',:key,
                :size,:sha,'image/tiff','GEOTIFF','ORTHOMOSAIC','VERIFIED'
            )
        """),
            {
                "id": file_id,
                "batch": batch_id,
                "inc": incident,
                "key": promoted_key,
                "size": len(raw),
                "sha": digest,
            },
        )
        step_id = uuid4()
        await conn.execute(
            text("""
            INSERT INTO platform.ingest_steps(
                id,batch_id,incident_id,logical_key,stage,state,
                units_total,input_file_ids
            ) VALUES (:id,:batch,:inc,'orthomosaic','ORTHOMOSAIC','PENDING',1,ARRAY[:fid]::uuid[])
        """),
            {"id": step_id, "batch": batch_id, "inc": incident, "fid": file_id},
        )

    async with (
        worker.worker_pool(database.login_url("rv_worker")) as pool,
        pool.connection() as conn,
    ):
        assert await ingest_worker.schedule_pending_steps(conn) == 1
        row = await (
            await conn.execute(
                "SELECT id FROM public.processing_jobs WHERE payload->>'ingest_step_id'=%s",
                (str(step_id),),
            )
        ).fetchone()
        assert row is not None
        stale_job = await worker.claim(conn, row[0])
        assert stale_job is not None
        # Simulate worker killed after claim: expire lease, reclaim once.
        async with conn.transaction():
            await conn.execute(
                "UPDATE public.processing_jobs SET lease_expires_at = now() - interval '5 seconds' "
                "WHERE id = %s",
                (stale_job.id,),
            )
        assert await worker.reclaim(worker.configure(pool, {}), conn) >= 1
        # Reclaim requeues the same job. Reconciliation must leave the binding intact.
        assert await ingest_worker.reconcile_reclaimed_steps(conn) == 0
        assert await ingest_worker.schedule_pending_steps(conn) == 0
        assert await (
            await conn.execute(
                "SELECT state,current_job_id FROM platform.ingest_steps WHERE id=%s", (step_id,)
            )
        ).fetchone() == ("RUNNING", stale_job.id)
        # Late completion from killed worker must be fenced off cleanly.
        await ingest_worker.execute_step(conn, store, stale_job)

        # Now cancel batch mid-flight and confirm a fresh claim is fenced off too.
        fresh_job = await worker.claim(conn, stale_job.id)
        assert fresh_job is not None
        async with (
            pool.connection() as cancel,
            asyncio.TaskGroup() as tasks,
            cancel.transaction(),
        ):
            await cancel.execute(
                "UPDATE platform.ingest_batches SET state='CANCELLED' WHERE id=%s", (batch_id,)
            )
            tasks.create_task(ingest_worker.execute_step(conn, store, fresh_job))
            await _wait_for_lock(cancel, conn)
        await ingest_worker.execute_step(conn, store, fresh_job)

    async with owner.connect() as conn:
        artifacts = await conn.scalar(
            text("SELECT count(*) FROM platform.ingest_artifacts WHERE batch_id=:id"),
            {"id": batch_id},
        )
        assert artifacts == 0


async def _wait_for_lock(holder: worker.Connection, waiter: worker.Connection) -> None:
    async with asyncio.timeout(30):
        while True:
            row = await (
                await holder.execute(
                    "SELECT 1 WHERE pg_backend_pid() = ANY(pg_blocking_pids(%s))",
                    (waiter.info.backend_pid,),
                )
            ).fetchone()
            if row:
                return
            await asyncio.sleep(0.02)


async def test_interactive_jobs_committing_during_scheduling_keep_headroom(
    database: IsolatedDatabase, factory: Factory
) -> None:
    agency = await factory.agency()
    incident = await factory.incident(lead_agency_id=agency)
    analyst = await factory.user(agency_id=agency, role="ANALYST")
    async with (
        worker.worker_pool(database.login_url("rv_worker")) as pool,
        pool.connection() as conn,
        pool.connection() as interactive,
    ):
        await conn.execute(
            """
            WITH batch AS (
                INSERT INTO platform.ingest_batches(incident_id,owner_user_id,name,state)
                VALUES (%s,%s,'Flight','RUNNING') RETURNING id,incident_id
            )
            INSERT INTO platform.ingest_steps(batch_id,incident_id,logical_key,stage)
            SELECT id,incident_id,'ortho-'||n,'ORTHOMOSAIC' FROM batch, generate_series(1,4) n
            """,
            (incident, analyst),
        )
        async with asyncio.TaskGroup() as tasks, interactive.transaction():
            await interactive.execute(
                "INSERT INTO processing_jobs(incident_id,job_type) "
                "VALUES (%s,'EMBED'),(%s,'EMBED')",
                (incident, incident),
            )
            scheduled = tasks.create_task(ingest_worker.schedule_pending_steps(conn))
            await _wait_for_lock(interactive, conn)
        assert scheduled.result() == 1
        assert await ingest_worker.schedule_pending_steps(conn) == 0
        assert await (
            await conn.execute("SELECT count(*) FROM platform.ingest_steps WHERE state='PENDING'")
        ).fetchone() == (3,)
        await conn.execute(
            "UPDATE processing_jobs SET status='FAILED',error_code='invalid_raster',"
            "finished_at=now() "
            "WHERE job_type='REGISTER_RASTER'"
        )
        assert await ingest_worker.reconcile_reclaimed_steps(conn) == 1
