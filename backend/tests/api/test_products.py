"""Private raster registration and bounded map exports."""

import asyncio
import hashlib
from uuid import UUID, uuid4

import httpx
from rescuevision_api.core.storage import Quarantine
from rescuevision_api.jobs import products, worker
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncEngine

from tests.fixtures.analysis import geotiff
from tests.fixtures.database import IsolatedDatabase
from tests.fixtures.factories import Factory
from tests.fixtures.staff import signed_in


async def test_register_once_and_export_only_public_fields(
    db_client: httpx.AsyncClient,
    factory: Factory,
    owner: AsyncEngine,
    database: IsolatedDatabase,
    store: Quarantine,
) -> None:
    agency = await factory.agency()
    actor = await signed_in(db_client, factory, agency_id=agency, role="ANALYST")
    incident = await factory.incident(lead_agency_id=agency)
    capture, intent = uuid4(), uuid4()
    key = f"incidents/{incident}/media/{uuid4()}"
    data = await asyncio.to_thread(geotiff)
    digest = hashlib.sha256(data).hexdigest()
    await asyncio.to_thread(store.client.put_object, Bucket=store.bucket, Key=key, Body=data)
    async with owner.begin() as conn:
        await conn.execute(
            text("""
          INSERT INTO capture_sessions(id,incident_id,source_type,phase)
          VALUES (:capture,:incident,'DRONE','POST_EVENT')
        """),
            {"capture": capture, "incident": incident},
        )
        await conn.execute(
            text("""
          WITH f AS (INSERT INTO media_files(storage_key,mime_type,sha256,uploaded_by_user)
          VALUES (:key,'image/tiff',:digest,:actor) RETURNING id)
          INSERT INTO platform.upload_intents(id,incident_id,purpose,owner_user_id,quarantine_key,
               declared_size,declared_mime,status,result_id)
          SELECT :intent,:incident,'RASTER_PRODUCT',:actor,'quarantine/'||id::text,:size,
                 'image/tiff','ACCEPTED',id FROM f
        """),
            {
                "intent": intent,
                "key": key,
                "digest": digest,
                "actor": actor.user_id,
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
    db_client.headers.update(actor.headers)
    root = f"/api/v1/incidents/{incident}"
    path = f"{root}/capture-sessions/{capture}/rasters/register"
    payload = {
        "intent_id": str(intent),
        "expected_sha256": digest,
        "product_type": "ORTHOMOSAIC",
        "resolution_m": 0.04,
        "bounds": {
            "type": "Polygon",
            "coordinates": [
                [
                    [31.231, 30.041],
                    [31.239, 30.041],
                    [31.239, 30.049],
                    [31.231, 30.049],
                    [31.231, 30.041],
                ]
            ],
        },
    }
    headers = {"Idempotency-Key": str(uuid4())}
    bad = await db_client.post(path, json={**payload, "expected_sha256": "0" * 64}, headers=headers)
    assert bad.status_code == 409, bad.text
    queued = await db_client.post(path, json=payload, headers=headers)
    assert queued.status_code == 202, queued.text
    assert (await db_client.post(path, json=payload, headers=headers)).json() == queued.json()
    async with (
        worker.worker_pool(database.login_url("rv_worker")) as pool,
        pool.connection() as conn,
    ):
        job = await worker.claim(conn, UUID(queued.json()["job_id"]))
        assert job
        await products.register(conn, store, job)
        await products.register(conn, store, job)
        assert await worker.finish(conn, job)
    result = await db_client.get(root + "/rasters")
    assert result.status_code == 200, result.text
    (item,) = result.json()["items"]
    assert item["download_url"]
    assert item["id"] == str(job.id)
    layers = await db_client.get(root + "/layers")
    assert layers.status_code == 200, layers.text
    export = await db_client.get(root + "/exports/geojson", params={"layer": "buildings"})
    assert export.status_code == 200, export.text
    assert export.headers["content-type"] == "application/geo+json"
    assert export.json()["type"] == "FeatureCollection"
    (feature,) = export.json()["features"]
    assert feature["properties"] == {"category": "MANUAL"}
    assert export.headers["cache-control"] == "private, no-store"


async def test_mask_provenance_uses_the_recorded_run_digest_in_scope(
    db_client: httpx.AsyncClient, factory: Factory, owner: AsyncEngine
) -> None:
    agency = await factory.agency()
    actor = await signed_in(db_client, factory, agency_id=agency, role="ANALYST")
    incident = await factory.incident(lead_agency_id=agency)
    other = await factory.incident(lead_agency_id=agency)
    async with owner.begin() as conn:
        model = await conn.scalar(
            text("""
                INSERT INTO ai_models(name,version,task,architecture)
                VALUES ('Evidence','v1','DAMAGE_CLASSIFICATION','Test') RETURNING id
            """)
        )
        for source in (incident, other):
            await conn.execute(
                text("""
                WITH capture AS (
                  INSERT INTO capture_sessions(incident_id,source_type,phase)
                  VALUES (:id,'DRONE','POST_EVENT') RETURNING id
                ), inputs AS (
                  INSERT INTO capture_sessions(incident_id,source_type,phase)
                  VALUES (:source,'DRONE','POST_EVENT') RETURNING id
                ), raster AS (
                  INSERT INTO raster_products(session_id,product_type,storage_key,bounds)
                  SELECT id,'ORTHOMOSAIC','raster/input',ST_MakeEnvelope(1,1,2,2,4326)
                  FROM inputs RETURNING id
                ), job AS (
                  INSERT INTO processing_jobs(incident_id,job_type)
                  VALUES (:id,'ANALYZE') RETURNING id
                ), run AS (
                  INSERT INTO inference_runs(job_id,model_id,post_raster_id,status,model_digest)
                  SELECT job.id,:model,raster.id,'SUCCEEDED',repeat('c',64)
                  FROM job,raster RETURNING id
                )
                INSERT INTO raster_products(session_id,product_type,storage_key,bounds,
                                            produced_by_run_id)
                SELECT capture.id,'DAMAGE_MASK','raster/mask',ST_MakeEnvelope(1,1,2,2,4326),run.id
                FROM capture,run
                """),
                {"id": incident, "source": source, "model": model},
            )
    result = await db_client.get(
        f"/api/v1/incidents/{incident}/rasters?product_type=DAMAGE_MASK", headers=actor.headers
    )
    assert result.status_code == 200, result.text
    items = result.json()["items"]
    assert len(items) == 2
    (evidence,) = [item["provenance"] for item in items if item["provenance"] is not None]
    assert evidence["model_digest"] == "c" * 64
    assert evidence["task"] == "DAMAGE_CLASSIFICATION"
    assert UUID(evidence["run_id"]) != UUID(evidence["source_raster_id"])
