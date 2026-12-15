"""Human verification, field updates, event history and receiving facilities."""

from uuid import UUID, uuid4

import httpx
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncEngine

from tests.fixtures.detections import sample
from tests.fixtures.factories import Factory
from tests.fixtures.staff import SignedIn, signed_in

POINT = {"lon": 31.235, "lat": 30.045}
REPORT = {"people_count": 2, "location": POINT, "location_error_m": 4}
FACILITIES = "/api/v1/facilities"


def keyed(actor: SignedIn) -> dict[str, str]:
    return {**actor.headers, "Idempotency-Key": str(uuid4())}


async def test_human_verifies_before_dispatch_and_actor_is_recorded(
    db_client: httpx.AsyncClient, factory: Factory, owner: AsyncEngine
) -> None:
    agency = await factory.agency()
    incident = await factory.incident(lead_agency_id=agency)
    mission = await factory.mission(incident_id=incident, agency_id=agency)
    actor = await signed_in(db_client, factory, agency_id=agency, role="COMMANDER")
    track, _ = await sample(owner, incident)
    async with owner.begin() as conn:
        case = await conn.scalar(
            text("""
           INSERT INTO assistance_cases(incident_id,code,source,track_id,location)
           SELECT incident_id,'AI','AI_DETECTION',id,last_position FROM person_tracks
           WHERE id=:id RETURNING id
        """),
            {"id": track},
        )
    db_client.headers.update(actor.headers)
    root = f"/api/v1/incidents/{incident}/cases/{case}"
    body = {"mission_id": str(mission)}
    forbidden = await db_client.post(root + "/assign", json=body)
    assert forbidden.status_code == 409, forbidden.text
    verified = await db_client.post(root + "/verify", json={"note": "Confirmed by phone"})
    assert verified.status_code == 200, verified.text
    assert (await db_client.post(root + "/verify", json={})).status_code == 409
    assigned = await db_client.post(root + "/assign", json=body)
    assert assigned.status_code == 200, assigned.text
    result = await db_client.get(root)
    assert result.status_code == 200, result.text
    assert result.json()["assigned_mission_id"] == str(mission)
    assert result.json()["is_outdated"]
    assert result.json()["verified_by"] == str(actor.user_id)
    timeline = (await db_client.get(root + "/events")).json()["items"]
    assert [e["to_status"] for e in timeline] == ["ASSIGNED", "VERIFIED", "DETECTED"]
    assert timeline[1]["note"] == "Confirmed by phone"
    assert all(e["actor_id"] == str(actor.user_id) for e in timeline[:2])


async def test_no_second_conversion_and_nearby_case_warning(
    db_client: httpx.AsyncClient, factory: Factory, owner: AsyncEngine
) -> None:
    agency = await factory.agency()
    incident = await factory.incident(lead_agency_id=agency)
    actor = await signed_in(db_client, factory, agency_id=agency, role="ANALYST")
    track, _ = await sample(owner, incident)
    root = f"/api/v1/incidents/{incident}"
    headers = keyed(actor)
    created = await db_client.post(root + "/cases", json=REPORT, headers=headers)
    assert created.status_code == 201, created.text
    assert (
        await db_client.post(root + "/cases", json=REPORT, headers=headers)
    ).json() == created.json()
    path = f"{root}/tracks/{track}/convert-to-case"
    db_client.headers.update(actor.headers)
    assert (await db_client.post(path, json={})).status_code == 409
    forced = await db_client.post(path, json={"force_create": True})
    assert forced.status_code == 201, forced.text
    assert (await db_client.post(path, json={"force_create": True})).status_code == 409
    page = await db_client.get(root + "/cases?limit=1")
    assert page.status_code == 200, page.text
    assert page.json()["next_cursor"]
    assert page.json()["items"][0]["status"] == "VERIFIED"


async def _facility(client: httpx.AsyncClient, factory: Factory, agency: UUID) -> str:
    admin = await signed_in(client, factory, agency_id=agency, role="AGENCY_ADMIN")
    response = await client.post(
        FACILITIES,
        headers=admin.headers,
        json={
            "name": "Hospital",
            "facility_type": "HOSPITAL",
            "geom": POINT,
            "capacity_total": 12,
            "capacity_available": 3,
        },
    )
    assert response.status_code == 201, response.text
    return str(response.json()["id"])


async def test_capacity_and_cross_agency_rules(
    db_client: httpx.AsyncClient, factory: Factory
) -> None:
    agency = await factory.agency()
    identifier = await _facility(db_client, factory, agency)
    admin = await signed_in(db_client, factory, agency_id=agency, role="AGENCY_ADMIN")
    other = await signed_in(
        db_client, factory, agency_id=await factory.agency(), role="AGENCY_ADMIN"
    )
    url = FACILITIES + "/" + identifier
    refused = await db_client.patch(url, headers=other.headers, json={"capacity_available": 1})
    assert refused.status_code in (403, 404)
    db_client.headers.update(admin.headers)
    assert (await db_client.patch(url, json={"capacity_total": 2})).status_code == 422
    result = await db_client.get(FACILITIES + "?near=31.235,30.045&has_capacity=true")
    assert result.status_code == 200, result.text
    assert result.json()["items"][0]["distance_m"] == 0
    assert (await db_client.patch(url, json={"capacity_available": 0})).status_code == 200
    assert (await db_client.get(FACILITIES + "?has_capacity=true")).json()["items"] == []


async def test_rescue_transport_and_replay(db_client: httpx.AsyncClient, factory: Factory) -> None:
    agency = await factory.agency()
    incident = await factory.incident(lead_agency_id=agency)
    responder = await signed_in(db_client, factory, agency_id=agency, role="FIELD_RESPONDER")
    commander = await signed_in(db_client, factory, agency_id=agency, role="COMMANDER")
    mission = await factory.mission(
        incident_id=incident, agency_id=agency, user_id=responder.user_id
    )
    facility = await _facility(db_client, factory, agency)
    root = f"/api/v1/incidents/{incident}/cases"
    result = await db_client.post(root, json=REPORT, headers=keyed(responder))
    assert result.status_code == 201, result.text
    path = root + "/" + result.json()["case_id"]
    assigned = await db_client.post(
        path + "/assign", json={"mission_id": str(mission)}, headers=commander.headers
    )
    assert assigned.status_code == 200, assigned.text
    event = {"event_type": "LOCATION", "location": POINT}
    headers = keyed(responder)
    saved = await db_client.post(path + "/events", json=event, headers=headers)
    assert saved.status_code == 201, saved.text
    assert (
        await db_client.post(path + "/events", json=event, headers=headers)
    ).json() == saved.json()
    history = await db_client.get(path + "/events?event_type=LOCATION", headers=responder.headers)
    assert [e["location"] for e in history.json()["items"]] == [POINT]
    triage = await db_client.post(
        path + "/triage", json={"triage": "IMMEDIATE"}, headers=keyed(responder)
    )
    assert triage.status_code == 200, triage.text
    for status, expected in (
        ("RESCUED", 409),
        ("EN_ROUTE", 200),
        ("ON_SCENE", 200),
        ("RESCUED", 200),
        ("TRANSPORTED", 422),
    ):
        update = await db_client.post(
            path + "/status", json={"status": status}, headers=keyed(responder)
        )
        assert update.status_code == expected, update.text
    closed = await db_client.get(path, headers=responder.headers)
    assert closed.json()["closed_at"]
    transport = {"status": "TRANSPORTED", "transported_to_facility_id": facility}
    accepted = await db_client.post(path + "/status", json=transport, headers=keyed(responder))
    assert accepted.status_code == 200, accepted.text
    assert (
        await db_client.post(path + "/status", json=transport, headers=keyed(responder))
    ).status_code == 409


async def test_historical_and_declined_assignments_do_not_allow_writes(
    db_client: httpx.AsyncClient, factory: Factory, owner: AsyncEngine
) -> None:
    agency = await factory.agency()
    actor = await signed_in(db_client, factory, agency_id=agency, role="FIELD_RESPONDER")
    archive = await factory.incident(lead_agency_id=agency, historical=True)
    refused = await db_client.post(
        f"/api/v1/incidents/{archive}/cases", json=REPORT, headers=keyed(actor)
    )
    assert refused.status_code == 403
    incident = await factory.incident(lead_agency_id=agency)
    mission = await factory.mission(incident_id=incident, agency_id=agency, user_id=actor.user_id)
    async with owner.begin() as conn:
        await conn.execute(
            text("""
           UPDATE mission_assignments SET response='DECLINED',responded_at=now()
           WHERE mission_id=:id
        """),
            {"id": mission},
        )
        case = await conn.scalar(
            text("""
           INSERT INTO assistance_cases(incident_id,code,source,reported_by,assigned_mission_id,
              location,status)
           VALUES (:incident,'TEST','RESPONDER_REPORT',:user,:mission,
                   ST_SetSRID(ST_Point(31.235,30.045),4326),'ASSIGNED') RETURNING id
        """),
            {"incident": incident, "user": actor.user_id, "mission": mission},
        )
    path = f"/api/v1/incidents/{incident}/cases/{case}"
    for suffix, body in (
        ("status", {"status": "ON_SCENE"}),
        ("events", {"event_type": "NOTE", "note": "Update"}),
        ("triage", {"triage": "MINOR"}),
    ):
        response = await db_client.post(path + "/" + suffix, json=body, headers=keyed(actor))
        assert response.status_code == 404, response.text
    assert (
        await db_client.patch(path, json={"people_count": 3}, headers=keyed(actor))
    ).status_code == 404
