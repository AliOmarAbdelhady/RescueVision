"""Detection provenance, uncertainty, stale tracks and OD-07."""

import httpx
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncEngine

from tests.fixtures.detections import sample
from tests.fixtures.factories import Factory
from tests.fixtures.staff import signed_in


async def test_od07_review_is_explicit_and_preserves_inference(
    db_client: httpx.AsyncClient, owner: AsyncEngine, factory: Factory
) -> None:
    agency = await factory.agency()
    incident = await factory.incident(lead_agency_id=agency)
    track, identifier = await sample(owner, incident)
    analyst = await signed_in(db_client, factory, agency_id=agency, role="ANALYST")
    responder = await signed_in(db_client, factory, agency_id=agency, role="FIELD_RESPONDER")
    root = f"/api/v1/incidents/{incident}"
    path = f"{root}/detections/{identifier}"
    denied = await db_client.post(
        path + "/review", headers=responder.headers, json={"decision": "CONFIRMED"}
    )
    assert denied.status_code == 403, denied.text
    assert denied.json()["code"] == "permission_denied"
    db_client.headers.update(analyst.headers)
    confirmed = await db_client.post(
        path + "/review", json={"decision": "CONFIRMED", "note": "Visible on roof"}
    )
    assert confirmed.status_code == 200, confirmed.text
    current = confirmed.json()
    assert current["review_status"] == "CONFIRMED"
    assert current["location_error_m"] == 4
    assert current["confidence"] == 0.78
    assert current["track_id"] == str(track)
    result = await db_client.get(f"{root}/tracks/{track}")
    assert result.status_code == 200, result.text
    assert result.json()["detection_ids"] == [identifier]
    assert result.json()["is_outdated"]
    assert result.json()["age_seconds"] >= 360
    rejected_answer = await db_client.post(
        path + "/review", json={"decision": "REJECTED", "note": "Shadow"}
    )
    assert rejected_answer.status_code == 200, rejected_answer.text
    assert rejected_answer.json()["review_status"] == "REJECTED"
    async with owner.connect() as conn:
        events = await conn.scalars(
            text("""
            SELECT payload->>'status' FROM platform.incident_events
            WHERE incident_id=:id AND type='detection.reviewed' ORDER BY seq
        """),
            {"id": incident},
        )
        assert events.all() == ["CONFIRMED", "REJECTED"]
    assert (await db_client.get(root + "/detections")).json()["items"] == []
    rejected = await db_client.get(root + "/detections?review_status=REJECTED")
    assert rejected.json()["items"][0]["id"] == identifier
    assert (await db_client.get(f"{root}/tracks/{track}")).json()["path"] == []
