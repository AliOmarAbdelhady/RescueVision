"""T5. Uploaded imagery, private inference, human decisions and an unavailable model."""

import asyncio
import hashlib
from io import BytesIO
from time import perf_counter
from typing import Any
from uuid import uuid4

import httpx
from PIL import Image
from rescuevision_api.core.storage import Quarantine
from rescuevision_api.jobs import ai, damage, products, uploads, worker
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncEngine

from tests.fixtures.analysis import geotiff
from tests.fixtures.database import IsolatedDatabase
from tests.fixtures.factories import Factory
from tests.fixtures.inference import InferenceService
from tests.fixtures.staff import signed_in


async def _post(
    client: httpx.AsyncClient, path: str, data: dict[str, Any], code: int
) -> dict[str, Any]:
    answer = await client.post(path, json=data, headers={"Idempotency-Key": str(uuid4())})
    assert answer.status_code == code, answer.text
    result: dict[str, Any] = answer.json()
    return result


def _box(west: float, south: float, east: float, north: float) -> dict[str, Any]:
    return {
        "type": "Polygon",
        "coordinates": [
            [[west, south], [east, south], [east, north], [west, north], [west, south]]
        ],
    }


async def _register(
    client: httpx.AsyncClient, root: str, pool: worker.Pool, store: Quarantine
) -> str:
    capture = await _post(
        client, root + "/capture-sessions", {"source_type": "DRONE", "phase": "POST_EVENT"}, 201
    )
    data = await asyncio.to_thread(geotiff)
    base = root + "/import-upload-intents"
    intent = await _post(
        client,
        base,
        {"purpose": "RASTER_PRODUCT", "declared_mime": "image/tiff", "size_bytes": len(data)},
        201,
    )
    url = httpx.URL(intent["put_urls"][0])
    assert url.netloc == client.base_url.netloc
    assert url.scheme == client.base_url.scheme
    async with httpx.AsyncClient(timeout=30) as direct:
        for method in ("POST", "PATCH", "DELETE", "OPTIONS"):
            assert (await direct.request(method, url)).status_code in (404, 405)
        assert (await direct.put(url.copy_with(path="/another-bucket/file"))).status_code == 404
        assert (await direct.get(url.copy_with(query=None))).status_code == 404
        put = await direct.put(
            intent["put_urls"][0], content=data, headers={"Content-Type": "image/tiff"}
        )
        assert put.status_code == 200
        assert put.headers["cache-control"] == "no-store"
        key = url.path.split("/", 2)[2]
        saved = await asyncio.to_thread(store.client.get_object, Bucket=store.bucket, Key=key)
        assert await asyncio.to_thread(saved["Body"].read) == data
    path = base + "/" + intent["intent_id"]
    await _post(client, path + "/complete", {}, 202)
    async with pool.connection() as conn:
        assert await uploads.validate_one(conn, store)
    status = await client.get(path)
    assert status.json()["status"] == "ACCEPTED", status.text
    await _post(
        client,
        root + "/capture-sessions/" + capture["id"] + "/rasters/register",
        {
            "product_type": "ORTHOMOSAIC",
            "expected_sha256": hashlib.sha256(data).hexdigest(),
            "resolution_m": 0.04,
            "intent_id": intent["intent_id"],
            "bounds": _box(31.231, 30.041, 31.239, 30.049),
        },
        202,
    )
    return str(capture["id"])


async def _review(client: httpx.AsyncClient, root: str) -> None:
    listing = await client.get(root + "/buildings")
    buildings = listing.json()["items"]
    assert len(buildings) == 2
    for item, body in zip(
        buildings,
        [
            {"decision": "CONFIRMED"},
            {"decision": "CORRECTED", "damage_grade": "MINOR", "reason": "Verified in field"},
        ],
        strict=True,
    ):
        base = root + "/buildings/" + item["id"] + "/assessments"
        history = await client.get(base)
        (proposal,) = history.json()["items"]
        assert proposal["review_status"] == "PENDING"
        verdict = await _post(client, base + "/" + proposal["id"] + "/review", body, 200)
        assert verdict["assessment"]["review_status"] == body["decision"]


async def _measure(client: httpx.AsyncClient, root: str, headers: dict[str, str]) -> None:
    samples = []
    for _ in range(20):
        start = perf_counter()
        result = await client.get(root + "/buildings")
        samples.append(perf_counter() - start)
        assert result.status_code == 200
    assert sorted(samples)[18] < 0.5, samples
    start = perf_counter()
    alert = await client.post(
        root + "/sos",
        headers={**headers, "Idempotency-Key": str(uuid4())},
        json={"location": {"lon": 31.235, "lat": 30.045}, "location_error_m": 4},
    )
    elapsed = perf_counter() - start
    assert alert.status_code == 201, alert.text
    assert elapsed < 1, elapsed


async def test_flow_one(
    imagery_client: httpx.AsyncClient,
    database: IsolatedDatabase,
    factory: Factory,
    owner: AsyncEngine,
    store: Quarantine,
) -> None:
    client = imagery_client
    agency = await factory.agency()
    incident = await factory.incident(lead_agency_id=agency)
    actor = await signed_in(client, factory, agency_id=agency, role="ANALYST")
    client.headers.update(actor.headers)
    root = f"/api/v1/incidents/{incident}"
    async with owner.begin() as conn:
        await conn.execute(
            text("""
          INSERT INTO ai_models(name,version,task,architecture,weights_uri,
                                weights_sha256,metrics,is_active)
          VALUES ('fixture','v1','DAMAGE_CLASSIFICATION','Test','models/test.onnx',
                  repeat('b',64),jsonb_build_object('recall',0.8),true)
        """)
        )
    for x in (31.234, 31.235):
        await _post(
            client, root + "/buildings", {"footprint": _box(x, 30.0449, x + 0.0001, 30.0451)}, 201
        )
    fake = InferenceService()
    responder = await signed_in(client, factory, agency_id=agency, role="FIELD_RESPONDER")

    async def inference(request: httpx.Request) -> httpx.Response:
        # Hold the model response while measuring the API with ANALYZE running.
        if not fake.requests:
            await _measure(client, root, responder.headers)
        return fake(request)

    async with (
        worker.worker_pool(database.login_url("rv_worker")) as pool,
        httpx.AsyncClient(transport=httpx.MockTransport(inference)) as http,
    ):

        async def register(job: worker.Job) -> None:
            async with pool.connection() as conn:
                await products.register(conn, store, job)

        async def analyze(job: worker.Job) -> None:
            await damage.analyze(pool, store, ai.Client(http), job)

        app = worker.configure(pool, {"REGISTER_RASTER": register, "ANALYZE": analyze})

        async def run() -> None:
            async with pool.connection() as conn:
                assert await worker.relay(app, conn) == 1
            await app.run_worker_async(
                queues=["heavy"], wait=False, install_signal_handlers=False, listen_notify=False
            )

        async with app.open_async(pool=pool):
            capture = await _register(client, root, pool, store)
            await run()
            rasters = await client.get(root + "/rasters")
            download = httpx.URL(rasters.json()["items"][0]["download_url"])
            assert download.netloc == client.base_url.netloc
            async with httpx.AsyncClient(timeout=30) as direct:
                result = await direct.get(download)
                assert result.status_code == 200
                assert result.content == await asyncio.to_thread(geotiff)
                size = len(result.content)
                for span, start, end in (("0-7", 0, 7), ("-22", size - 22, size - 1)):
                    part = await direct.get(download, headers={"Range": f"bytes={span}"})
                    assert part.status_code == 206
                    assert part.headers["content-range"] == f"bytes {start}-{end}/{size}"
                    assert part.content == result.content[start : end + 1]
            body = {
                "job_type": "ANALYZE",
                "session_id": capture,
                "tasks": ["DAMAGE_CLASSIFICATION"],
            }
            async with client.stream(
                "GET", root + "/events", headers={"Accept": "text/event-stream"}
            ) as stream:
                assert stream.status_code == 200
                await _post(client, root + "/jobs", body, 202)
                await run()
                needed = {"job.progress", "layer.available"}
                async with asyncio.timeout(30):
                    async for line in stream.aiter_lines():
                        needed.discard(line.removeprefix("event: "))
                        if not needed:
                            break
                assert not needed
            await _review(client, root)
            fake.statuses.extend([503] * ai.ATTEMPTS)
            receipt = await _post(client, root + "/jobs", body, 202)
            await run()
            detail = await client.get(receipt["status_url"])
            assert detail.json()["status"] == "QUEUED", detail.text
            layers = await client.get(root + "/layers")
            assert layers.json()["ai_unavailable"] is True
            assert (await client.get(root + "/buildings")).status_code == 200


async def test_capture_png_at_console_origin(
    imagery_client: httpx.AsyncClient, factory: Factory
) -> None:
    agency = await factory.agency()
    incident = await factory.incident(lead_agency_id=agency)
    actor = await signed_in(imagery_client, factory, agency_id=agency, role="ANALYST")
    imagery_client.headers.update(actor.headers)
    root = f"/api/v1/incidents/{incident}/capture-sessions"
    capture = await _post(
        imagery_client, root, {"source_type": "DRONE", "phase": "POST_EVENT"}, 201
    )
    base = f"{root}/{capture['id']}/upload-intents"
    async with httpx.AsyncClient(timeout=30) as browser:
        for size in ((480, 320), (1024, 512)):
            buffer = BytesIO()
            Image.new("RGB", size).save(buffer, "PNG", compress_level=0)
            data = buffer.getvalue()
            intent = await _post(
                imagery_client,
                base,
                {
                    "media_kind": "PHOTO",
                    "spectral_band": "RGB",
                    "declared_mime": "image/png",
                    "size_bytes": len(data),
                },
                201,
            )
            url = httpx.URL(intent["put_urls"][0])
            assert url.netloc == imagery_client.base_url.netloc
            assert url.scheme == imagery_client.base_url.scheme
            reply = await browser.put(url, content=data, headers={"Content-Type": "image/png"})
            assert reply.status_code == 200
            assert reply.headers["etag"]
            await _post(imagery_client, f"{base}/{intent['intent_id']}/complete", {}, 202)
