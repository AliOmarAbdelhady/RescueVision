"""Direct upload, completion, validation and deletion against Docker SeaweedFS."""

import asyncio
from collections.abc import AsyncIterator
from io import BytesIO
from uuid import uuid4

import httpx
import pytest
from asgi_lifespan import LifespanManager
from PIL import Image
from rescuevision_api.core.storage import Quarantine
from rescuevision_api.jobs import uploads, worker
from rescuevision_api.main import Replacements
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncEngine

from tests.fixtures.app import build_app, ok_probe
from tests.fixtures.database import IsolatedDatabase
from tests.fixtures.factories import Factory
from tests.fixtures.staff import SignedIn, signed_in

BASE = "/api/v1/media/upload-intents"


def _headers(user: SignedIn) -> dict[str, str]:
    return {**user.headers, "Idempotency-Key": str(uuid4())}


@pytest.fixture
async def upload_api(
    database: IsolatedDatabase, fakes: Replacements, store: Quarantine
) -> AsyncIterator[httpx.AsyncClient]:
    settings = database.settings(
        s3_endpoint_url=store.client.meta.endpoint_url,
        console_origin=store.client.meta.endpoint_url.replace("127.0.0.1", "localhost"),
        readiness_timeout_s=5.0,
    )
    app = build_app(settings, {"database": ok_probe, "storage": ok_probe}, fakes=fakes)
    async with (
        LifespanManager(app) as manager,
        httpx.AsyncClient(
            transport=httpx.ASGITransport(app=manager.app), base_url="https://test"
        ) as client,
    ):
        yield client


async def test_upload_replay_owner_validation_and_promotion(
    database: IsolatedDatabase,
    upload_api: httpx.AsyncClient,
    store: Quarantine,
    factory: Factory,
    owner: AsyncEngine,
) -> None:
    agency = await factory.agency()
    incident = await factory.incident(lead_agency_id=agency)
    actor = await signed_in(upload_api, factory, agency_id=agency, role="FIELD_RESPONDER")
    other = await signed_in(upload_api, factory, agency_id=agency, role="FIELD_RESPONDER")
    buf = BytesIO()
    Image.new("RGB", (12, 16)).save(buf, "PNG")
    data = buf.getvalue()
    body = {
        "purpose": "SOS_PHOTO",
        "declared_mime": "image/png",
        "size_bytes": len(data),
        "incident_id": str(incident),
    }
    headers = _headers(actor)
    created = await upload_api.post(BASE, headers=headers, json=body)
    assert created.status_code == 201, created.text
    replay = await upload_api.post(BASE, headers=headers, json=body)
    assert replay.json()["intent_id"] == created.json()["intent_id"]
    path = BASE + "/" + created.json()["intent_id"]
    assert (await upload_api.get(path, headers=other.headers)).status_code == 404
    assert (
        await upload_api.post(path + "/complete", headers=_headers(other), json={})
    ).status_code == 404
    assert (
        await upload_api.post(path + "/complete", headers=_headers(actor), json={})
    ).status_code == 409
    async with httpx.AsyncClient(timeout=20) as direct:
        sent = await direct.put(
            created.json()["put_urls"][0], content=data, headers={"Content-Type": "image/png"}
        )
        assert sent.status_code == 200
    completion = _headers(actor)
    for _ in range(2):
        result = await upload_api.post(path + "/complete", headers=completion, json={})
        assert result.status_code == 202, result.text
        assert result.json()["status_url"] == path
    assert (
        await upload_api.post(path + "/complete", headers=_headers(actor), json={})
    ).status_code == 409
    async with (
        worker.worker_pool(database.login_url("rv_worker")) as pool,
        pool.connection() as conn,
    ):
        assert await uploads.validate_one(conn, store)
        assert not await uploads.validate_one(conn, store)
        await conn.execute("UPDATE platform.deleted_objects SET requested_at=now()")
        assert await uploads.delete_one(conn, store)
    status = await upload_api.get(path, headers=actor.headers)
    assert status.json()["status"] == "ACCEPTED"
    alert_path = f"/api/v1/incidents/{incident}/sos"
    payload = {
        "location": {"lat": 30.04, "lon": 31.24},
        "location_error_m": 5,
        "media_id": status.json()["result_id"],
    }
    denied = await upload_api.post(alert_path, json=payload, headers=_headers(other))
    assert denied.status_code == 404, denied.text
    keys = _headers(actor)
    posted = await upload_api.post(alert_path, json=payload, headers=keys)
    assert posted.status_code == 201, posted.text
    assert (await upload_api.post(alert_path, json=payload, headers=keys)).json() == posted.json()
    alerts = await upload_api.get(alert_path, headers=actor.headers)
    (item,) = alerts.json()["items"]
    assert item["media_id"] == payload["media_id"]
    async with owner.connect() as connection:
        assert await connection.scalar(text("SELECT count(*) FROM media_files")) == 1
        assert (
            await connection.scalar(
                text("""
            SELECT count(*) FROM platform.idempotency_keys WHERE response_body::text LIKE '%X-Amz-%'
        """)
            )
            == 0
        )


async def test_expiry_aborts_only_the_abandoned_multipart_upload(
    upload_api: httpx.AsyncClient,
    database: IsolatedDatabase,
    store: Quarantine,
    factory: Factory,
    owner: AsyncEngine,
) -> None:
    agency = await factory.agency()
    incident = await factory.incident(lead_agency_id=agency)
    actor = await signed_in(upload_api, factory, agency_id=agency, role="ANALYST")
    root = f"/api/v1/incidents/{incident}/import-upload-intents"
    body = {
        "purpose": "RASTER_PRODUCT",
        "declared_mime": "image/tiff",
        "size_bytes": 12 * 1024 * 1024,
        "multipart": True,
    }
    headers = _headers(actor)
    first = await upload_api.post(root, headers=headers, json=body)
    assert first.status_code == 201, first.text
    assert len(first.json()["put_urls"]) > 1
    live = await upload_api.post(root, headers=_headers(actor), json=body)
    assert live.status_code == 201, live.text
    async with owner.begin() as conn:
        await conn.execute(
            text("""
           UPDATE platform.upload_intents SET created_at=now()-interval '11 minutes',
             expires_at=now()-interval '1 minute' WHERE id=:id
        """),
            {"id": first.json()["intent_id"]},
        )
    async with (
        worker.worker_pool(database.login_url("rv_worker")) as pool,
        pool.connection() as conn,
    ):
        assert await uploads.validate_one(conn, store)
        assert not await uploads.validate_one(conn, store)
        assert await uploads.delete_one(conn, store)
        assert not await uploads.delete_one(conn, store)
    remaining = await asyncio.to_thread(store.client.list_multipart_uploads, Bucket=store.bucket)
    assert len(remaining.get("Uploads", [])) == 1
    assert (await upload_api.post(root, headers=headers, json=body)).status_code == 409
    status = await upload_api.get(root + "/" + live.json()["intent_id"], headers=actor.headers)
    assert status.json()["status"] == "PENDING"
