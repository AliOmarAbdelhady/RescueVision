"""Exercise the file verifier on PostgreSQL, stubbing only object storage."""

import asyncio
import hashlib
import io
import zipfile
from pathlib import Path
from typing import Any, cast
from uuid import uuid4

import pytest
from rescuevision_api.core.storage import Quarantine
from rescuevision_api.jobs import ingest_worker, worker
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncEngine

from tests.fixtures.database import IsolatedDatabase
from tests.fixtures.factories import Factory
from tests.unit.test_ingest_inspect import _JpegOpts, _make_jpeg
from tests.unit.test_ingest_worker_loop import _LoopS3


@pytest.mark.parametrize(
    "case", ["missing", "wrong_hash", "wrong_size", "metadata", "corrupt", "cancel"]
)
async def test_verification_isolates_files_and_persists_review_reasons(
    case: str, database: IsolatedDatabase, factory: Factory, tmp_path: Path
) -> None:
    agency = await factory.agency()
    incident = await factory.incident(lead_agency_id=agency)
    analyst = await factory.user(agency_id=agency, role="ANALYST")
    batch = uuid4()
    photo = tmp_path / "flight.jpg"
    _make_jpeg(photo, _JpegOpts(description="thermal RGB", captured="2026:12:19 12:03:01"))
    raw = photo.read_bytes()
    data = io.BytesIO()
    with zipfile.ZipFile(data, "w", compression=zipfile.ZIP_DEFLATED) as archive:
        archive.writestr("photo.jpg", raw)
    packed = data.getvalue()
    if case == "corrupt":
        # Invalid deflate block type immediately after the local header and file name.
        packed = packed[:39] + b"\x07" + packed[40:]
    storage = Quarantine(cast(Any, _LoopS3({"zip": packed, "photo": raw})), "bucket")
    async with (
        worker.worker_pool(database.login_url("rv_worker")) as pool,
        pool.connection() as conn,
    ):
        await conn.execute(
            """
            INSERT INTO platform.ingest_batches(id,incident_id,owner_user_id,name,state)
            VALUES (%s,%s,%s,'Flight','UPLOADING')
            """,
            (batch, incident, analyst),
        )
        key = "missing" if case == "missing" else "zip"
        if case not in ("metadata", "cancel"):
            await conn.execute(
                """
                INSERT INTO platform.ingest_files(batch_id,incident_id,client_id,relative_path,
                    quarantine_key,size_bytes,sha256,media_kind,state)
                VALUES (%s,%s,'archive','flight.zip',%s,%s,%s,'ARCHIVE','UPLOADED')
                """,
                (
                    batch,
                    incident,
                    key,
                    len(packed) + int(case == "wrong_size"),
                    "0" * 64 if case == "wrong_hash" else hashlib.sha256(packed).hexdigest(),
                ),
            )
        await conn.execute(
            """
            INSERT INTO platform.ingest_files(batch_id,incident_id,client_id,relative_path,
                quarantine_key,size_bytes,sha256,media_kind,mime_type,state)
            VALUES (%s,%s,'photo','flight.jpg','photo',%s,%s,'PHOTO','image/jpeg','UPLOADED')
            """,
            (batch, incident, len(raw), hashlib.sha256(raw).hexdigest()),
        )
        if case == "cancel":
            loop = asyncio.get_running_loop()

            async def cancel() -> None:
                async with pool.connection() as other:
                    await other.execute(
                        "UPDATE platform.ingest_batches SET state='CANCELLED' WHERE id=%s", (batch,)
                    )

            def on_download(_key: str) -> None:
                asyncio.run_coroutine_threadsafe(cancel(), loop).result(timeout=10)

            cast(_LoopS3, storage.client).on_get = on_download
            assert await ingest_worker.verify_one_file(conn, storage)
            assert await (
                await conn.execute("SELECT state FROM platform.ingest_files")
            ).fetchone() == ("UPLOADED",)
            assert await (
                await conn.execute("SELECT reason FROM platform.deleted_objects")
            ).fetchone() == ("batch_cancelled",)
            return
        if case != "metadata":
            assert await ingest_worker.verify_one_file(conn, storage)
            if case == "missing":
                assert await (
                    await conn.execute(
                        "SELECT verify_attempts, verify_after > now() FROM platform.ingest_files "
                        "WHERE client_id='archive'"
                    )
                ).fetchone() == (1, True)
            else:
                assert await (
                    await conn.execute(
                        "SELECT state FROM platform.ingest_files WHERE client_id='archive'"
                    )
                ).fetchone() == ("REJECTED",)
        assert await ingest_worker.verify_one_file(conn, storage)
        assert await (
            await conn.execute("SELECT state FROM platform.ingest_files WHERE client_id='photo'")
        ).fetchone() == ("VERIFIED",)
        if case != "missing":
            result = await (
                await conn.execute(
                    "SELECT state,groups FROM platform.ingest_batches WHERE id=%s", (batch,)
                )
            ).fetchone()
            assert result
            assert result[0] == "READY"
            assert result[1][0]["needs_review_reasons"] == [
                "missing_gps",
                "conflicting_thermal_tags",
            ]


async def test_worker_advances_skipped_only_batch_without_an_upload(
    database: IsolatedDatabase, factory: Factory
) -> None:
    agency = await factory.agency()
    incident = await factory.incident(lead_agency_id=agency)
    analyst = await factory.user(agency_id=agency, role="ANALYST")
    storage = Quarantine(cast(Any, _LoopS3()), "bucket")
    async with (
        worker.worker_pool(database.login_url("rv_worker")) as pool,
        pool.connection() as conn,
    ):
        await conn.execute(
            """
            WITH batch AS (
                INSERT INTO platform.ingest_batches(incident_id,owner_user_id,name,state)
                VALUES (%s,%s,'Skipped','UPLOADING') RETURNING id,incident_id
            )
            INSERT INTO platform.ingest_files(batch_id,incident_id,client_id,relative_path,
                quarantine_key,size_bytes,sha256,state,skip_reason)
            SELECT id,incident_id,'a','a.txt','unused',1,repeat('a',64),'SKIPPED','unsupported_type'
              FROM batch
            """,
            (incident, analyst),
        )
        stop = asyncio.Event()
        async with asyncio.TaskGroup() as tasks:
            tasks.create_task(ingest_worker.process(pool, storage, stop))
            try:
                async with asyncio.timeout(10):
                    while True:
                        result = await (
                            await conn.execute("SELECT state FROM platform.ingest_batches")
                        ).fetchone()
                        if result == ("READY",):
                            break
                        await asyncio.sleep(0.05)
            finally:
                stop.set()


async def test_model_step_without_an_executor_releases_its_job(
    database: IsolatedDatabase, factory: Factory, owner: AsyncEngine
) -> None:
    agency = await factory.agency()
    incident = await factory.incident(lead_agency_id=agency)
    analyst = await factory.user(agency_id=agency, role="ANALYST")
    async with owner.begin() as session:
        await session.execute(
            text("""
            INSERT INTO ai_models(name,version,task,architecture,weights_uri,weights_sha256,
                                  metrics,is_active)
            VALUES ('fixture','1','PERSON_DETECTION','fixture','fixture',repeat('a',64),
                    jsonb_build_object('fixture',true),true)
            """)
        )
    async with (
        worker.worker_pool(database.login_url("rv_worker")) as pool,
        pool.connection() as conn,
    ):
        await conn.execute(
            """
            WITH batch AS (
                INSERT INTO platform.ingest_batches(incident_id,owner_user_id,name,state)
                VALUES (%s,%s,'Flight','RUNNING') RETURNING id,incident_id
            )
            INSERT INTO platform.ingest_steps(batch_id,incident_id,logical_key,stage)
            SELECT id,incident_id,'person','PERSON_DETECTION' FROM batch
            """,
            (incident, analyst),
        )
        assert await ingest_worker.schedule_pending_steps(conn) == 1
        row = await (await conn.execute("SELECT id FROM processing_jobs")).fetchone()
        assert row
        job = await worker.claim(conn, row[0])
        assert job
        await ingest_worker.execute_step(conn, Quarantine(cast(Any, _LoopS3()), "bucket"), job)
        assert await (
            await conn.execute("SELECT state,current_job_id,reason_code FROM platform.ingest_steps")
        ).fetchone() == ("WAITING_CAPABILITY", None, "capability_disabled")
        assert await (
            await conn.execute("SELECT state FROM platform.ingest_batches")
        ).fetchone() == ("WAITING",)
