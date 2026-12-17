"""Real job queue, raster tiling, private object storage and proposal-only inference."""

import asyncio
import hashlib
from uuid import UUID, uuid4

import httpx
from asgi_lifespan import LifespanManager
from rescuevision_api.core.storage import Quarantine
from rescuevision_api.jobs import ai, damage, embedding, worker
from rescuevision_api.main import Replacements
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncEngine

from tests.fixtures.analysis import geotiff, raster
from tests.fixtures.app import build_app, ok_probe
from tests.fixtures.database import IsolatedDatabase
from tests.fixtures.factories import Factory
from tests.fixtures.inference import InferenceService
from tests.fixtures.staff import signed_in


async def _seed(
    owner: AsyncEngine, incident: UUID, user: UUID, capture: UUID, store: Quarantine
) -> None:
    key = await raster(owner, incident, capture)
    data = await asyncio.to_thread(geotiff)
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


async def test_one_bounded_building_embedding_per_job(
    factory: Factory,
    owner: AsyncEngine,
    database: IsolatedDatabase,
    store: Quarantine,
    fakes: Replacements,
) -> None:
    agency = await factory.agency()
    incident = await factory.incident(lead_agency_id=agency)
    capture = uuid4()
    app = build_app(
        database.settings(embeddings_enabled=True),
        {"database": ok_probe, "storage": ok_probe},
        fakes=fakes,
    )
    async with (
        LifespanManager(app),
        httpx.AsyncClient(
            transport=httpx.ASGITransport(app=app), base_url="https://test"
        ) as client,
    ):
        actor = await signed_in(client, factory, agency_id=agency, role="ANALYST")
        await _seed(owner, incident, actor.user_id, capture, store)
        async with owner.begin() as conn:
            building = await conn.scalar(
                text("SELECT id FROM buildings WHERE incident_id=:id"), {"id": incident}
            )
            await conn.execute(
                text("""
                INSERT INTO ai_models(name,version,task,architecture,weights_uri,weights_sha256,
                                      metrics,is_active)
                VALUES ('crop','v1','IMAGE_EMBEDDING','Test','models/test.onnx',
                        repeat('d',64),jsonb_build_object('recall',0.8),true)
            """)
            )
        path = f"/api/v1/incidents/{incident}/jobs"
        body = {"job_type": "EMBED", "tasks": ["IMAGE_EMBEDDING"], "session_id": str(capture)}
        client.headers.update(actor.headers)
        refused = await client.post(
            path,
            json={**body, "building_id": str(uuid4())},
            headers={"Idempotency-Key": str(uuid4())},
        )
        assert refused.status_code == 409 and refused.json()["code"] == "analysis_input_missing"
        queued = await client.post(
            path,
            json={**body, "building_id": str(building)},
            headers={"Idempotency-Key": str(uuid4())},
        )
        assert queued.status_code == 202, queued.text
    fake = InferenceService()
    async with (
        worker.worker_pool(database.login_url("rv_worker")) as pool,
        httpx.AsyncClient(transport=httpx.MockTransport(fake)) as http,
    ):
        async with pool.connection() as conn:
            job = await worker.claim(conn, UUID(queued.json()["job_id"]))
        assert job
        await embedding.embed_building(pool, store, ai.Client(http), job)
        await embedding.embed_building(pool, store, ai.Client(http), job)
    assert len(fake.requests) == 1
    async with owner.connect() as conn:
        result = await conn.execute(
            text("""
            SELECT building_id,source_kind FROM image_embeddings WHERE incident_id=:incident
        """),
            {"incident": incident},
        )
        assert result.all() == [(building, "BUILDING_CROP")]
