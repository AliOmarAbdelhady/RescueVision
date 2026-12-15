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
    db_client.headers.update(analyst.headers)
    root = f"/api/v1/incidents/{incident}"
    path = f"{root}/detections/{identifier}"
    response = await db_client.post(path + "/review", json={"decision": "CONFIRMED"})
    assert response.status_code == 403, response.text
    assert response.json()["code"] == "detection_review_owner_required"
    current = (await db_client.get(path)).json()
    assert current["review_status"] == "PENDING"
    assert current["location_error_m"] == 4
    assert current["confidence"] == 0.78
    assert current["track_id"] == str(track)
    result = await db_client.get(f"{root}/tracks/{track}")
    assert result.status_code == 200, result.text
    assert result.json()["detection_ids"] == [identifier]
    assert result.json()["is_outdated"]
    assert result.json()["age_seconds"] >= 360
    async with owner.begin() as conn:
        await conn.execute(
            text("""
           UPDATE person_detections SET review_status='REJECTED',reviewed_at=now(),
                  reviewed_by=:actor WHERE id=:id
        """),
            {"actor": analyst.user_id, "id": identifier},
        )
    assert (await db_client.get(root + "/detections")).json()["items"] == []
    rejected = await db_client.get(root + "/detections?review_status=REJECTED")
    assert rejected.json()["items"][0]["id"] == identifier
    assert (await db_client.get(f"{root}/tracks/{track}")).json()["path"] == []
