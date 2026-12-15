"""Real job queue, raster tiling, private object storage and proposal-only inference."""

import asyncio
import hashlib
from uuid import UUID, uuid4

import httpx
from rasterio.io import DatasetWriter, MemoryFile
from rasterio.transform import from_bounds
from rescuevision_api.core.storage import Quarantine
from rescuevision_api.jobs import ai, damage, worker
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncEngine

from tests.fixtures.analysis import raster
from tests.fixtures.database import IsolatedDatabase
from tests.fixtures.factories import Factory
from tests.fixtures.inference import InferenceService
from tests.fixtures.staff import signed_in


def _geotiff() -> bytes:
    with MemoryFile() as mem:
        with mem.open(
            driver="GTiff",
            width=1024,
            height=32,
            count=1,
            dtype="uint8",
            transform=from_bounds(31.231, 30.041, 31.239, 30.049, 1024, 32),
            crs="EPSG:4326",
        ) as output:
            assert isinstance(output, DatasetWriter)
        return mem.read()


async def _seed(
    owner: AsyncEngine, incident: UUID, user: UUID, capture: UUID, store: Quarantine
) -> None:
    key = await raster(owner, incident, capture)
    data = await asyncio.to_thread(_geotiff)
    await asyncio.to_thread(store.client.put_object, Bucket=store.bucket, Key=key, Body=data)
    async with owner.begin() as conn:
        await conn.execute(
            text("""
          WITH f AS (
            INSERT INTO media_files(storage_key,mime_type,sha256,uploaded_by_user)
            VALUES (:key,'image/tiff',:digest,:actor) RETURNING id
          )
          INSERT INTO platform.upload_intents(incident_id,purpose,owner_user_id,quarantine_key,
               declared_size,declared_mime,status,result_id)
          SELECT :incident,'RASTER_PRODUCT',:actor,'quarantine/'||id::text,:size,
                 'image/tiff','ACCEPTED',id FROM f
        """),
            {
                "key": key,
                "digest": hashlib.sha256(data).hexdigest(),
                "actor": user,
                "incident": incident,
                "size": len(data),
            },
        )
        await conn.execute(
            text("""
          INSERT INTO buildings(incident_id,footprint,source)
          VALUES (:incident,ST_MakeEnvelope(31.2349,30.0449,31.2351,30.0451,4326),'MANUAL')
        """),
            {"incident": incident},
        )


async def test_analysis_saves_only_one_pending_verdict_after_worker_restart(
    db_client: httpx.AsyncClient,
    factory: Factory,
    owner: AsyncEngine,
    database: IsolatedDatabase,
    store: Quarantine,
) -> None:
    agency = await factory.agency()
    actor = await signed_in(db_client, factory, agency_id=agency, role="ANALYST")
    incident = await factory.incident(lead_agency_id=agency)
    capture = uuid4()
    await _seed(owner, incident, actor.user_id, capture, store)
    root = f"/api/v1/incidents/{incident}/jobs"
    db_client.headers.update(actor.headers)
    data = {"job_type": "ANALYZE", "session_id": str(capture), "tasks": ["DAMAGE_CLASSIFICATION"]}
    key = {"Idempotency-Key": str(uuid4())}
    queued = await db_client.post(root, json=data, headers=key)
    assert queued.status_code == 202, queued.text
    assert (await db_client.post(root, json=data, headers=key)).json() == queued.json()
    target = queued.json()["status_url"]
    identifier = UUID(queued.json()["job_id"])
    fake = InferenceService()
    async with (
        worker.worker_pool(database.login_url("rv_worker")) as pool,
        httpx.AsyncClient(transport=httpx.MockTransport(fake)) as http,
    ):
        async with pool.connection() as conn:
            job = await worker.claim(conn, identifier)
        assert job
        client = ai.Client(http)
        await damage.analyze(pool, store, client, job)
        await damage.analyze(pool, store, client, job)
        async with pool.connection() as conn:
            assert await worker.finish(conn, job)
    assert len(fake.requests) == 1
    detail = await db_client.get(target)
    assert detail.status_code == 200, detail.text
    assert detail.json()["status"] == "SUCCEEDED"
    assert len(detail.json()["inference_run_ids"]) == 1
    async with owner.connect() as conn:
        verdicts = await conn.execute(
            text("""
          SELECT a.damage_grade,a.review_status,a.is_current,r.model_digest
          FROM building_assessments a JOIN inference_runs r ON r.id=a.inference_run_id
          WHERE r.job_id=:job
        """),
            {"job": identifier},
        )
        assert verdicts.all() == [("MAJOR", "PENDING", False, "b" * 64)]
        events = await conn.execute(
            text("""
           SELECT type FROM platform.incident_events WHERE incident_id=:id ORDER BY seq
        """),
            {"id": incident},
        )
        assert list(events.scalars()) == ["job.progress", "layer.available", "job.finished"]


async def test_disabled_tasks_and_missing_raster_never_enqueue(
    db_client: httpx.AsyncClient, factory: Factory
) -> None:
    agency = await factory.agency()
    incident = await factory.incident(lead_agency_id=agency)
    actor = await signed_in(db_client, factory, agency_id=agency, role="ANALYST")
    db_client.headers.update(actor.headers)
    path = f"/api/v1/incidents/{incident}/jobs"
    for kind, task, code in (
        ("ANALYZE", "DAMAGE_CLASSIFICATION", "analysis_input_missing"),
        ("STITCH", "DAMAGE_CLASSIFICATION", "job_type_disabled"),
        ("ANALYZE", "PERSON_DETECTION", "task_disabled"),
    ):
        answer = await db_client.post(
            path,
            json={"job_type": kind, "tasks": [task], "session_id": str(uuid4())},
            headers={"Idempotency-Key": str(uuid4())},
        )
        assert answer.status_code == 409, answer.text
        assert answer.json()["code"] == code
    assert (await db_client.get(path)).json()["items"] == []
