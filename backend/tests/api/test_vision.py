"""Opt-in frame inference keeps uncertain results pending and skips coarse images."""

from datetime import UTC, datetime
from uuid import UUID, uuid4

import httpx
import pytest
from asgi_lifespan import LifespanManager
from rescuevision_api.core.features import VISION
from rescuevision_api.core.settings import StationaryPolicy
from rescuevision_api.jobs import ai, vision, worker
from rescuevision_api.main import Replacements
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncEngine

from tests.fixtures.app import build_app, ok_probe
from tests.fixtures.database import IsolatedDatabase
from tests.fixtures.factories import Factory
from tests.fixtures.inference import InferenceService
from tests.fixtures.staff import signed_in


def test_vision_switch_expires_and_defaults_off() -> None:
    today = datetime.now(UTC).date()
    assert VISION.owner
    assert not VISION.enabled(False, today)
    assert VISION.enabled(True, today)
    assert not VISION.enabled(True, VISION.expires)


async def _images(owner: AsyncEngine, incident: UUID) -> UUID:
    capture = uuid4()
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
           INSERT INTO ai_models(name,version,task,architecture,weights_uri,weights_sha256,
                                 metrics,is_active)
           VALUES ('test','v1','PERSON_DETECTION','Test','models/test.onnx',
                   repeat('a',64),jsonb_build_object('recall',0.8),true)
        """)
        )
        for resolution in (5, 5.1):
            identifier = uuid4()
            await conn.execute(
                text("""
              INSERT INTO images(id,session_id,storage_key,sha256,width_px,height_px,
                                 captured_at,gsd_cm,footprint)
              VALUES (:id,:capture,:key,:sha,1000,800,now(),:resolution,
                      ST_MakeEnvelope(31.23,30.04,31.24,30.05,4326))
            """),
                {
                    "id": identifier,
                    "capture": capture,
                    "key": f"incidents/{incident}/captures/{capture}/raw/{identifier}",
                    "sha": identifier.hex * 2,
                    "resolution": resolution,
                },
            )
    return capture


async def test_vision_boundary(
    db_client: httpx.AsyncClient,
    owner: AsyncEngine,
    factory: Factory,
    database: IsolatedDatabase,
    fakes: Replacements,
) -> None:
    agency = await factory.agency()
    incident = await factory.incident(lead_agency_id=agency)
    capture = await _images(owner, incident)
    actor = await signed_in(db_client, factory, agency_id=agency, role="ANALYST")
    path = f"/api/v1/incidents/{incident}/jobs"
    body = {"job_type": "ANALYZE", "session_id": str(capture), "tasks": ["PERSON_DETECTION"]}
    headers = {**actor.headers, "Idempotency-Key": str(uuid4())}
    refused = await db_client.post(path, json=body, headers=headers)
    assert refused.status_code == 409, refused.text
    assert refused.json()["code"] == "task_disabled"
    app = build_app(
        database.settings(vision_enabled=True),
        {"database": ok_probe, "storage": ok_probe},
        fakes=fakes,
    )
    async with (
        LifespanManager(app),
        httpx.AsyncClient(
            transport=httpx.ASGITransport(app=app), base_url="https://test"
        ) as client,
    ):
        response = await client.post(path, json=body, headers=headers)
        assert response.status_code == 202, response.text
    fake = InferenceService()
    async with (
        worker.worker_pool(database.login_url("rv_worker")) as pool,
        httpx.AsyncClient(transport=httpx.MockTransport(fake)) as http,
    ):
        async with pool.connection() as conn:
            job = await worker.claim(conn, UUID(response.json()["job_id"]))
        assert job
        await vision.detect(pool, ai.Client(http), job)
        await vision.detect(pool, ai.Client(http), job)
        async with pool.connection() as conn:
            assert await worker.finish(conn, job)
    assert len(fake.requests) == 1
    assert fake.requests[0].gsd_m == 0.05
    detail = await db_client.get(response.json()["status_url"], headers=actor.headers)
    assert detail.json()["skipped_low_resolution"] == 1
    async with owner.connect() as conn:
        rows = await conn.execute(
            text("""
            SELECT review_status,visibility,bbox_x,bbox_h,track_id IS NOT NULL
            FROM person_detections WHERE incident_id=:id
        """),
            {"id": incident},
        )
        assert rows.all() == [("PENDING", "PARTIAL", 100, 160, True)]
        assert await conn.scalar(text("SELECT count(*) FROM assistance_cases")) == 0


@pytest.fixture
async def vision_job(
    db_client: httpx.AsyncClient,
    owner: AsyncEngine,
    factory: Factory,
    database: IsolatedDatabase,
    fakes: Replacements,
) -> tuple[UUID, UUID]:
    agency = await factory.agency()
    incident = await factory.incident(lead_agency_id=agency)
    capture = await _images(owner, incident)
    async with owner.begin() as conn:
        for seconds in (30, 60):
            identifier = uuid4()
            await conn.execute(
                text("""
                INSERT INTO images(id,session_id,storage_key,sha256,width_px,height_px,
                                   captured_at,gsd_cm,footprint)
                SELECT :id,session_id,:key,:sha,width_px,height_px,
                       captured_at-make_interval(secs=>:seconds),gsd_cm,footprint
                FROM images WHERE session_id=:capture AND gsd_cm=5 ORDER BY captured_at DESC LIMIT 1
                """),
                {
                    "id": identifier,
                    "key": f"incidents/{incident}/captures/{capture}/raw/{identifier}",
                    "sha": identifier.hex * 2,
                    "capture": capture,
                    "seconds": seconds,
                },
            )
    actor = await signed_in(db_client, factory, agency_id=agency, role="ANALYST")
    app = build_app(
        database.settings(vision_enabled=True),
        {"database": ok_probe, "storage": ok_probe},
        fakes=fakes,
    )
    async with (
        LifespanManager(app),
        httpx.AsyncClient(
            transport=httpx.ASGITransport(app=app), base_url="https://test"
        ) as client,
    ):
        response = await client.post(
            f"/api/v1/incidents/{incident}/jobs",
            json={"job_type": "ANALYZE", "session_id": str(capture), "tasks": ["PERSON_DETECTION"]},
            headers={**actor.headers, "Idempotency-Key": str(uuid4())},
        )
        assert response.status_code == 202, response.text
    return incident, UUID(response.json()["job_id"])


@pytest.mark.parametrize("scenario", [(11, 31, 1), (9, 31, 0), (11, 29, 0)])
async def test_repeated_sightings_only_flag_for_review(
    owner: AsyncEngine,
    database: IsolatedDatabase,
    vision_job: tuple[UUID, UUID],
    scenario: tuple[int, int, int],
) -> None:
    incident, identifier = vision_job
    radius, gap, expected = scenario
    policy = StationaryPolicy(duration_s=60, max_gap_s=gap, radius_m=radius)
    async with (
        worker.worker_pool(database.login_url("rv_worker")) as pool,
        httpx.AsyncClient(transport=httpx.MockTransport(InferenceService())) as http,
    ):
        async with pool.connection() as conn:
            job = await worker.claim(conn, identifier)
        assert job
        await vision.detect(pool, ai.Client(http), job, policy=policy)
        await vision.detect(pool, ai.Client(http), job, policy=policy)
    async with owner.connect() as conn:
        events = await conn.scalars(
            text(
                "SELECT payload FROM platform.incident_events "
                "WHERE type='track.stationary' AND incident_id=:id"
            ),
            {"id": incident},
        )
        track = (
            await conn.execute(
                text("SELECT id,movement_state FROM person_tracks WHERE incident_id=:id"),
                {"id": incident},
            )
        ).one()
        assert track.movement_state == ("STATIONARY" if expected else "UNKNOWN")
        assert events.all() == [{"track_id": str(track.id)}] * expected
        assert await conn.scalar(text("SELECT count(*) FROM assistance_cases")) == 0
