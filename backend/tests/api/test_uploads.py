"""Direct upload, completion, validation and deletion against Docker SeaweedFS."""

import asyncio
from collections.abc import AsyncIterator
from io import BytesIO
from uuid import uuid4

import httpx
import pytest
from asgi_lifespan import LifespanManager
from botocore.exceptions import BotoCoreError, ClientError
from PIL import Image
from rescuevision_api.core.storage import Quarantine, create_s3_client
from rescuevision_api.jobs import uploads, worker
from rescuevision_api.main import Replacements
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncEngine
from testcontainers.core.container import DockerContainer

from tests.fixtures.app import build_app, ok_probe
from tests.fixtures.database import IsolatedDatabase, point_ryuk_at_the_vm_socket
from tests.fixtures.factories import Factory
from tests.fixtures.staff import SignedIn, signed_in

BASE = "/api/v1/media/upload-intents"
IMAGE = (
    "chrislusf/seaweedfs:3.97@"
    "sha256:bb05d66d2963b1cc48073190781c3dd29e2c4c88a2ae2986bf58e38c86d89c6e"
)


def _headers(user: SignedIn) -> dict[str, str]:
    return {**user.headers, "Idempotency-Key": str(uuid4())}


@pytest.fixture
async def store(database: IsolatedDatabase) -> AsyncIterator[Quarantine]:
    point_ryuk_at_the_vm_socket()
    container = (
        DockerContainer(IMAGE)
        .with_kwargs(platform="linux/amd64")
        .with_exposed_ports(8333)
        .with_command("server -dir=/data -s3 -ip=127.0.0.1 -ip.bind=0.0.0.0")
    )
    await asyncio.to_thread(container.start)
    try:
        endpoint = f"http://127.0.0.1:{container.get_exposed_port(8333)}"
        settings = database.settings(s3_endpoint_url=endpoint, readiness_timeout_s=5.0)
        client = create_s3_client(settings)
        try:
            async with asyncio.timeout(90):
                for _ in range(90):
                    try:
                        await asyncio.to_thread(client.create_bucket, Bucket=settings.s3_bucket)
                        break
                    except (BotoCoreError, ClientError, OSError):
                        await asyncio.sleep(1)
                else:
                    pytest.fail("SeaweedFS failed to create the private test bucket")
            yield Quarantine(client, settings.s3_bucket)
        finally:
            client.close()
    finally:
        await asyncio.to_thread(container.stop)


@pytest.fixture
async def upload_api(
    database: IsolatedDatabase, fakes: Replacements, store: Quarantine
) -> AsyncIterator[httpx.AsyncClient]:
    settings = database.settings(
        s3_endpoint_url=store.client.meta.endpoint_url, readiness_timeout_s=5.0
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
