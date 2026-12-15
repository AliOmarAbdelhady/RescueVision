"""Optional similarity search, with real vector storage and fake model responses."""

from uuid import UUID, uuid4

import httpx
from asgi_lifespan import LifespanManager
from rescuevision_api.core.features import EMBEDDINGS
from rescuevision_api.jobs import ai, embedding, worker
from rescuevision_api.main import Replacements
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncEngine

from tests.fixtures.app import build_app, ok_probe
from tests.fixtures.database import IsolatedDatabase
from tests.fixtures.factories import Factory
from tests.fixtures.inference import InferenceService
from tests.fixtures.staff import signed_in


async def _source(owner: AsyncEngine, incident: UUID) -> tuple[UUID, UUID]:
    image, capture = uuid4(), uuid4()
    async with owner.begin() as conn:
        await conn.execute(
            text("""
          INSERT INTO capture_sessions(id,incident_id,phase,source_type)
          VALUES (:id,:incident,'POST_EVENT','DRONE')
        """),
            {"id": capture, "incident": incident},
        )
        await conn.execute(
            text("""
          INSERT INTO images(id,session_id,storage_key,sha256,width_px,height_px,
                             captured_at,gsd_cm,footprint)
          VALUES (:id,:capture,:key,:sha,1000,800,now(),10,
                   ST_MakeEnvelope(31.23,30.04,31.24,30.05,4326))
        """),
            {
                "id": image,
                "capture": capture,
                "key": f"incidents/{incident}/captures/{capture}/raw/{image}",
                "sha": image.hex * 2,
            },
        )
    return image, capture


async def _compute(database: IsolatedDatabase, job_id: UUID) -> None:
    fake = InferenceService()
    async with (
        worker.worker_pool(database.login_url("rv_worker")) as pool,
        httpx.AsyncClient(transport=httpx.MockTransport(fake)) as http,
    ):
        async with pool.connection() as conn:
            job = await worker.claim(conn, job_id)
        assert job
        await embedding.embed(pool, ai.Client(http), job)
        await embedding.embed(pool, ai.Client(http), job)
        async with pool.connection() as conn:
            assert await worker.finish(conn, job)
    assert len(fake.requests) == 1


async def test_search_excludes_unrelated_live_and_excluded_images(
    db_client: httpx.AsyncClient,
    owner: AsyncEngine,
    factory: Factory,
    database: IsolatedDatabase,
    fakes: Replacements,
) -> None:
    assert not EMBEDDINGS.enabled(True, EMBEDDINGS.expires)
    agency = await factory.agency()
    actor = await signed_in(db_client, factory, agency_id=agency, role="ANALYST")
    live = await factory.incident(lead_agency_id=agency)
    historical = await factory.incident(lead_agency_id=agency, historical=True)
    old, _ = await _source(owner, historical)
    image, capture = await _source(owner, live)
    async with owner.begin() as conn:
        await conn.execute(
            text("""
           INSERT INTO ai_models(name,version,task,architecture,weights_uri,weights_sha256,
                                 metrics,is_active)
           VALUES ('test','v1','IMAGE_EMBEDDING','Test','models/test.onnx',
                   repeat('a',64),jsonb_build_object('recall',0.8),true)
        """)
        )
    root = f"/api/v1/incidents/{live}"
    query = root + "/similar-incidents"
    inputs = {"image_id": str(image)}
    assert (await db_client.post(query, json=inputs, headers=actor.headers)).status_code == 409
    app = build_app(
        database.settings(embeddings_enabled=True),
        {"database": ok_probe, "storage": ok_probe},
        fakes=fakes,
    )
    async with (
        LifespanManager(app),
        httpx.AsyncClient(
            transport=httpx.ASGITransport(app=app), base_url="https://test", headers=actor.headers
        ) as client,
    ):
        assert (await client.post(query, json={})).status_code == 422
        assert (await client.post(query, json=inputs)).status_code == 404
        body = {"job_type": "EMBED", "tasks": ["IMAGE_EMBEDDING"], "session_id": str(capture)}
        queued = await client.post(
            root + "/jobs", json=body, headers={"Idempotency-Key": str(uuid4())}
        )
        assert queued.status_code == 202, queued.text
        await _compute(database, UUID(queued.json()["job_id"]))
        assert (await client.post(query, json=inputs)).json() == []
        async with owner.begin() as conn:
            await conn.execute(
                text("""
              INSERT INTO image_embeddings(model_id,incident_id,source_kind,image_id,embedding)
              SELECT model_id,:old,'SCENE_TILE',:image,embedding FROM image_embeddings
              WHERE image_id=:source
            """),
                {"old": historical, "image": old, "source": image},
            )
        (match,) = (await client.post(query, json=inputs)).json()
        assert match["incident_id"] == str(historical)
        assert match["similarity"] > 0.999
        assert (await client.post(query, json={"image_id": str(old)})).status_code == 404
        async with owner.begin() as conn:
            await conn.execute(text("UPDATE images SET excluded=true WHERE id=:id"), {"id": old})
        assert (await client.post(query, json=inputs)).json() == []
