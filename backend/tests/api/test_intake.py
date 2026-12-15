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
    for target in ("HAZARD", "ROAD_OBSERVATION"):
        refusal = await db_client.post(f"{root}/{last}/verify", json={"outcome": target})
        assert refusal.status_code == 403, refusal.text
        assert refusal.json()["code"] == "citizen_conversion_owner_required"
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


async def test_od04_unmatched_requires_owner(
    db_client: httpx.AsyncClient, owner: AsyncEngine, factory: Factory
) -> None:
    actor = await signed_in(db_client, factory, agency_id=None, role="PLATFORM_ADMIN")
    db_client.headers.update(actor.headers)
    root = "/api/v1/admin/citizen-requests"
    agency = await factory.agency()
    incident = await factory.incident(lead_agency_id=agency)
    first, _ = await reports(owner, incident)
    for result in (
        await db_client.get(root + "/unmatched"),
        await db_client.post(
            f"{root}/{first}/triage", json={"action": "REJECT", "reason": "Invalid"}
        ),
    ):
        assert result.status_code == 403, result.text
        assert result.json()["code"] == "unmatched_owner_required"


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
