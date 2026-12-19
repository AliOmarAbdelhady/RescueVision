"""Citizen request review under staff RLS."""

import httpx
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncEngine

from tests.fixtures.factories import Factory
from tests.fixtures.intake import reports
from tests.fixtures.staff import signed_in


async def test_decisions_require_live_membership_and_are_final(
    db_client: httpx.AsyncClient, owner: AsyncEngine, factory: Factory
) -> None:
    agency = await factory.agency()
    incident = await factory.incident(lead_agency_id=agency)
    actor = await signed_in(db_client, factory, agency_id=agency, role="COMMANDER")
    db_client.headers.update(actor.headers)
    first, last = await reports(owner, incident)
    root = f"/api/v1/incidents/{incident}/citizen-requests"
    detail = await db_client.get(f"{root}/{last}")
    assert detail.status_code == 200, detail.text
    assert detail.json()["candidates"] == [str(first)]
    assert "phone" not in detail.text
    responder = await signed_in(db_client, factory, agency_id=agency, role="FIELD_RESPONDER")
    denied = await db_client.post(
        f"{root}/{last}/verify",
        headers=responder.headers,
        json={"outcome": "HAZARD", "hazard_type": "FLOOD_WATER", "severity": 4},
    )
    assert denied.status_code == 403, denied.text
    assert denied.json()["code"] == "permission_denied"
    wrong = await db_client.post(f"{root}/{first}/duplicate", json={"duplicate_of_id": str(last)})
    assert wrong.status_code == 409, wrong.text
    case = await db_client.post(f"{root}/{first}/verify", json={"outcome": "NEW_CASE"})
    assert case.status_code == 200, case.text
    assert case.json()["status"] == "CONVERTED"
    duplicate = await db_client.post(
        f"{root}/{last}/duplicate", json={"duplicate_of_id": str(first)}
    )
    assert duplicate.status_code == 200, duplicate.text
    assert duplicate.json()["status"] == "DUPLICATE"
    repeated = await db_client.post(f"{root}/{first}/reject", json={"reason": "Late"})
    assert repeated.status_code == 409
    async with owner.begin() as conn:
        assert (
            await conn.scalar(
                text(
                    "SELECT count(*) FROM assistance_cases "
                    "WHERE citizen_request_id=:id AND status='VERIFIED'"
                ),
                {"id": first},
            )
            == 1
        )


async def test_existing_case_link_and_rejection(
    db_client: httpx.AsyncClient, owner: AsyncEngine, factory: Factory
) -> None:
    agency = await factory.agency()
    incident = await factory.incident(lead_agency_id=agency)
    actor = await signed_in(db_client, factory, agency_id=agency, role="COMMANDER")
    db_client.headers.update(actor.headers)
    first, last = await reports(owner, incident)
    async with owner.begin() as conn:
        case = await conn.scalar(
            text("""
         INSERT INTO assistance_cases(incident_id,code,source,reported_by,location,status)
         VALUES (:i,'EXISTING','RESPONDER_REPORT',:actor,
                 ST_SetSRID(ST_Point(31.235,30.045),4326),'VERIFIED')
         RETURNING id
        """),
            {"i": incident, "actor": actor.user_id},
        )
    root = f"/api/v1/incidents/{incident}/citizen-requests"
    body = {"outcome": "LINK_CASE", "existing_case_id": str(case)}
    linked = await db_client.post(f"{root}/{first}/verify", json=body)
    assert linked.status_code == 200, linked.text
    assert linked.json()["status"] == "VERIFIED"
    assert (await db_client.post(f"{root}/{last}/verify", json=body)).status_code == 409
    rejected = await db_client.post(f"{root}/{last}/reject", json={"reason": "No emergency"})
    assert rejected.status_code == 200, rejected.text
    assert (await db_client.get(f"{root}/{last}")).json()["rejection_reason"] == "No emergency"


async def test_od31_citizen_request_converts_to_hazard_or_road_observation(
    db_client: httpx.AsyncClient, owner: AsyncEngine, factory: Factory
) -> None:
    agency = await factory.agency()
    incident = await factory.incident(lead_agency_id=agency)
    actor = await signed_in(db_client, factory, agency_id=agency, role="COMMANDER")
    db_client.headers.update(actor.headers)
    first, second = await reports(owner, incident)
    async with owner.begin() as conn:
        edge = await conn.scalar(
            text("""
            WITH nodes AS (
                INSERT INTO road_nodes(incident_id,geom)
                SELECT :incident,ST_SetSRID(ST_MakePoint(31.231+i*0.001,30.045),4326)
                FROM generate_series(0,1) i RETURNING id,geom
            )
            INSERT INTO road_segments(incident_id,source,target,geom,length_m,
                                      base_travel_s,cost,reverse_cost,oneway)
            SELECT :incident,a.id,b.id,ST_MakeLine(a.geom,b.geom),96,10,10,10,false
            FROM nodes a JOIN nodes b ON a.id+1=b.id RETURNING id
        """),
            {"incident": incident},
        )
    root = f"/api/v1/incidents/{incident}/citizen-requests"
    as_hazard = await db_client.post(
        f"{root}/{first}/verify",
        json={"outcome": "HAZARD", "hazard_type": "FLOOD_WATER", "severity": 4},
    )
    assert as_hazard.status_code == 200, as_hazard.text
    assert as_hazard.json()["status"] == "CONVERTED"
    assert as_hazard.json()["hazard_id"] is not None
    as_road = await db_client.post(
        f"{root}/{second}/verify",
        json={"outcome": "ROAD_OBSERVATION", "segment_id": edge, "road_condition": "BLOCKED"},
    )
    assert as_road.status_code == 200, as_road.text
    assert as_road.json()["status"] == "CONVERTED"
    assert as_road.json()["observation_id"] is not None


async def test_od04_unmatched_queue_and_triage(
    db_client: httpx.AsyncClient, owner: AsyncEngine, factory: Factory
) -> None:
    agency = await factory.agency()
    incident = await factory.incident(lead_agency_id=agency)
    commander = await signed_in(db_client, factory, agency_id=agency, role="COMMANDER")
    actor = await signed_in(db_client, factory, agency_id=None, role="PLATFORM_ADMIN")
    root = "/api/v1/admin/citizen-requests"
    async with owner.begin() as conn:
        citizen_id = await conn.scalar(
            text("INSERT INTO citizens(phone) VALUES ('+201234567899') RETURNING id")
        )
        first, second = (
            await conn.scalars(
                text("""
                INSERT INTO citizen_requests(citizen_id,request_type,location,description)
                VALUES (:c,'TRAPPED',ST_SetSRID(ST_Point(31.5,30.5),4326),'First'),
                       (:c,'TRAPPED',ST_SetSRID(ST_Point(31.6,30.6),4326),'Second')
                RETURNING id
            """),
                {"c": citizen_id},
            )
        ).all()
    for denied in (
        await db_client.get(root + "/unmatched", headers=commander.headers),
        await db_client.post(
            f"{root}/{first}/triage",
            headers=commander.headers,
            json={"action": "REJECT", "reason": "Invalid"},
        ),
    ):
        assert denied.status_code == 403, denied.text
        assert denied.json()["code"] == "permission_denied"
    db_client.headers.update(actor.headers)
    listed = await db_client.get(root + "/unmatched")
    assert listed.status_code == 200, listed.text
    assert {item["id"] for item in listed.json()["items"]} == {str(first), str(second)}
    assigned = await db_client.post(
        f"{root}/{first}/triage",
        json={"action": "ASSIGN_INCIDENT", "incident_id": str(incident)},
    )
    assert assigned.status_code == 200, assigned.text
    assert assigned.json()["incident_id"] == str(incident)
    rejected = await db_client.post(
        f"{root}/{second}/triage",
        json={"action": "REJECT", "reason": "Outside scope"},
    )
    assert rejected.status_code == 200, rejected.text
    assert rejected.json()["status"] == "REJECTED"
    repeat = await db_client.post(
        f"{root}/{second}/triage",
        json={"action": "REJECT", "reason": "Again"},
    )
    assert repeat.status_code == 409, repeat.text
    assert repeat.json()["code"] == "citizen_request_decided"


async def test_media_link_requires_visibility_and_expires(
    db_client: httpx.AsyncClient, owner: AsyncEngine, factory: Factory
) -> None:
    agency = await factory.agency()
    incident = await factory.incident(lead_agency_id=agency)
    actor = await signed_in(db_client, factory, agency_id=agency, role="FIELD_RESPONDER")
    other = await signed_in(db_client, factory, agency_id=agency, role="COMMANDER")
    async with owner.begin() as conn:
        identifier = await conn.scalar(
            text("""
            WITH f AS (SELECT uuidv7() AS id)
            INSERT INTO media_files(id,storage_key,mime_type,sha256,uploaded_by_user)
            SELECT id,'incidents/'||CAST(:incident AS text)||'/media/'||id::text,
                   'image/png',repeat('a',64),:actor FROM f RETURNING id
        """),
            {"incident": str(incident), "actor": actor.user_id},
        )
    path = f"/api/v1/media/{identifier}/download-url"
    hidden = await db_client.get(path, headers=other.headers)
    assert hidden.status_code == 404
    answer = await db_client.get(path, headers=actor.headers)
    assert answer.status_code == 200
    assert "no-store" in answer.headers["cache-control"]
    assert "X-Amz-Expires=60" in answer.json()["url"]
