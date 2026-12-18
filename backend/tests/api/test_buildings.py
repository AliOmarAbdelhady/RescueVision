"""Damage decisions, concurrent reviewers and immutable cost snapshots."""

import asyncio
from uuid import UUID, uuid4

import httpx
from rescuevision_api.jobs import footprints, worker
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncEngine

from tests.fixtures import buildings
from tests.fixtures.database import IsolatedDatabase
from tests.fixtures.factories import Factory
from tests.fixtures.staff import signed_in

FOOTPRINT = {
    "type": "Polygon",
    "coordinates": [
        [
            [31.233, 30.043],
            [31.2331, 30.043],
            [31.2331, 30.0431],
            [31.233, 30.0431],
            [31.233, 30.043],
        ]
    ],
}
RATE = {
    "occupancy": "UNKNOWN",
    "construction": "UNKNOWN",
    "cost_per_m2_low": 100,
    "cost_per_m2_high": 200,
}
PROFILE = {
    "name": "Example",
    "region": "Cairo",
    "currency": "EGP",
    "source": "Fixture",
    "valid_from": "2026-01-01",
    "unit_rates": [RATE],
    "repair_ratios": [{"damage_grade": "MAJOR", "ratio_low": "0.5", "ratio_high": "0.75"}],
}
PRICES = "/api/v1/cost-profiles"


async def test_human_review_and_immutable_estimates(
    db_client: httpx.AsyncClient, owner: AsyncEngine, factory: Factory
) -> None:
    agency = await factory.agency()
    incident = await factory.incident(lead_agency_id=agency)
    actor = await signed_in(db_client, factory, agency_id=agency, role="ANALYST")
    second = await signed_in(db_client, factory, agency_id=agency, role="ANALYST")
    db_client.headers.update(actor.headers)
    root = f"/api/v1/incidents/{incident}"
    created = await db_client.post(root + "/buildings", json={"footprint": FOOTPRINT, "floors": 2})
    assert created.status_code == 201, created.text
    identifier = UUID(created.json()["id"])
    target = f"{root}/buildings/{identifier}"
    summary = await db_client.get(root + "/damage-summary")
    assert summary.json() == [
        {"damage_grade": "UNCLASSIFIED", "count": 1, "confirmed": 0, "pending": 0}
    ]
    registered = await db_client.post(PRICES, json=PROFILE)
    assert registered.status_code == 201, registered.text
    profile = registered.json()["id"]
    pending = uuid4()
    await buildings.pending(owner, identifier, pending, actor.user_id)
    cost = target + "/cost-estimates"
    params = {"cost_profile_id": profile}
    assert (await db_client.post(cost, json=params)).status_code == 409
    path = f"{target}/assessments/{pending}/review"
    body = {**params, "decision": "CORRECTED", "damage_grade": "MAJOR"}
    assert (await db_client.post(path, json=body)).status_code == 422
    body["reason"] = "Confirmed structural damage"
    answers = await asyncio.gather(
        db_client.post(path, json=body), db_client.post(path, json=body, headers=second.headers)
    )
    assert sorted(a.status_code for a in answers) == [200, 409], [a.text for a in answers]
    reviewed = next(a.json() for a in answers if a.status_code == 200)
    assert reviewed["assessment"]["is_current"]
    assert reviewed["assessment"]["review_note"] == body["reason"]
    estimate = reviewed["estimate"]
    assert float(estimate["cost_low"]) > 0
    assert float(estimate["cost_high"]) == 3 * float(estimate["cost_low"])
    updated = await db_client.patch(
        PRICES + "/" + profile, json={"unit_rates": [{**RATE, "cost_per_m2_low": 150}]}
    )
    assert updated.status_code == 200, updated.text
    revised = await db_client.post(cost, json=params)
    assert revised.status_code == 201, revised.text
    assert float(revised.json()["cost_low"]) > float(estimate["cost_low"])
    history = await db_client.get(cost)
    assert history.json()["items"][1] == estimate


async def test_footprints_prices_and_od26(
    db_client: httpx.AsyncClient, owner: AsyncEngine, factory: Factory
) -> None:
    agency = await factory.agency()
    incident = await factory.incident(lead_agency_id=agency)
    analyst = await signed_in(db_client, factory, agency_id=agency, role="ANALYST")
    responder = await signed_in(db_client, factory, agency_id=agency, role="FIELD_RESPONDER")
    admin = await signed_in(db_client, factory, agency_id=agency, role="AGENCY_ADMIN")
    root = f"/api/v1/incidents/{incident}/buildings"
    db_client.headers.update(analyst.headers)
    outside = {"type": "Polygon", "coordinates": [[[0, 0], [0, 1], [1, 1], [0, 0]]]}
    assert (await db_client.post(root, json={"footprint": outside})).status_code == 422
    for rates in ([RATE, RATE], [{**RATE, "cost_per_m2_low": 300}]):
        invalid = await db_client.post(PRICES, json={**PROFILE, "unit_rates": rates})
        assert invalid.status_code == 422, invalid.text
    result = await db_client.post(root, json={"footprint": FOOTPRINT})
    building_id = result.json()["id"]
    path = root + "/" + building_id + "/assessments"
    denied = await db_client.post(
        path + "/propose",
        headers={**admin.headers, "Idempotency-Key": str(uuid4())},
        json={"damage_grade": "MAJOR", "reason": "Observed"},
    )
    assert denied.status_code == 403, denied.text
    assert denied.json()["code"] == "permission_denied"
    headers = {**responder.headers, "Idempotency-Key": str(uuid4())}
    body = {"damage_grade": "MAJOR", "reason": "Observed on site"}
    answer = await db_client.post(path + "/propose", headers=headers, json=body)
    assert answer.status_code == 201, answer.text
    replay = await db_client.post(path + "/propose", headers=headers, json=body)
    assert replay.status_code == 201
    assert replay.json() == answer.json()
    items = (await db_client.get(path)).json()["items"]
    assert len(items) == 1
    assert items[0]["id"] == answer.json()["assessment_id"]
    assert items[0]["review_status"] == "PENDING"
    assert not items[0]["is_current"]
    async with owner.connect() as conn:
        event_count = await conn.scalar(
            text("""
            SELECT count(*) FROM platform.incident_events
            WHERE incident_id=:id AND type='assessment.created'
              AND payload->>'assessment_id'=:assessment
        """),
            {"id": incident, "assessment": answer.json()["assessment_id"]},
        )
        assert event_count == 1


async def test_worker_clips_a_footprint_and_replays_once(
    database: IsolatedDatabase, factory: Factory, owner: AsyncEngine
) -> None:
    agency = await factory.agency()
    incident = await factory.incident(lead_agency_id=agency)
    actor = await factory.user(agency_id=agency, role="ANALYST")
    async with owner.begin() as conn:
        identifier: UUID = (
            await conn.execute(
                text("""
          INSERT INTO processing_jobs(incident_id,job_type,requested_by,payload,correlation_id)
          VALUES (:incident,'IMPORT_BUILDINGS',:user,jsonb_build_object('source','OSM'),uuidv7())
          RETURNING id
        """),
                {"incident": incident, "user": actor},
            )
        ).scalar_one()
    polygon = {
        "type": "Polygon",
        "coordinates": [
            [
                [31.2299, 30.045],
                [31.2301, 30.045],
                [31.2301, 30.0452],
                [31.2299, 30.0452],
                [31.2299, 30.045],
            ]
        ],
    }
    data = footprints.Footprints.model_validate(
        {
            "type": "FeatureCollection",
            "features": [{"type": "Feature", "id": "123", "geometry": polygon}],
        }
    )
    async with (
        worker.worker_pool(database.login_url("rv_worker")) as pool,
        pool.connection() as conn,
    ):
        job = await worker.claim(conn, identifier)
        assert job
        for _ in range(2):
            await footprints.install(conn, job, data)
        assert await worker.finish(conn, job)
    async with owner.connect() as check:
        rows = await check.execute(
            text("""
           SELECT b.external_ref,ST_Covers(i.area,b.footprint)
           FROM buildings b JOIN incidents i ON i.id=b.incident_id WHERE i.id=:id
        """),
            {"id": incident},
        )
        assert rows.all() == [("OSM:123", True)]
