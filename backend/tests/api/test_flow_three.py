"""T5. Deliver an offline queue twice through Caddy with scoped staff credentials."""

from uuid import uuid4

import httpx
import pytest
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncEngine

from tests.fixtures.factories import Factory
from tests.fixtures.staff import SignedIn, signed_in

POINT = {"lon": 31.235, "lat": 30.045}
HAZARD = {
    "hazard_type": "FLOOD_WATER",
    "severity": 4,
    "location_error_m": 3,
    "geom": {"type": "Point", "coordinates": [31.235, 30.045]},
}
SOS = {"location": POINT, "location_error_m": 5, "message": "Need help"}


def _key(actor: SignedIn) -> dict[str, str]:
    return {**actor.headers, "Idempotency-Key": str(uuid4())}


async def _accept(
    client: httpx.AsyncClient, root: str, commander: SignedIn, responder: SignedIn
) -> str:
    result = await client.post(
        root + "/missions",
        json={"title": "Reach the clinic", "mission_type": "MEDICAL_EVACUATION"},
        headers=commander.headers,
    )
    assert result.status_code == 201, result.text
    mission = str(result.json()["id"])
    path = f"{root}/missions/{mission}/assignments"
    assigned = await client.post(
        path, json={"user_id": str(responder.user_id)}, headers=commander.headers
    )
    assert assigned.status_code == 201, assigned.text
    answer = await client.post(
        path + "/" + assigned.json()["id"] + "/respond",
        json={"response": "ACCEPTED"},
        headers=_key(responder),
    )
    assert answer.status_code == 200, answer.text
    return mission


@pytest.mark.parametrize("edge_client", [1000000000], indirect=True)
async def test_offline_field_queue_delivered_twice(
    edge_client: httpx.AsyncClient, owner: AsyncEngine, factory: Factory
) -> None:
    client = edge_client
    agency = await factory.agency()
    incident = await factory.incident(lead_agency_id=agency)
    commander = await signed_in(client, factory, agency_id=agency, role="COMMANDER")
    analyst = await signed_in(client, factory, agency_id=agency, role="ANALYST")
    responder = await signed_in(client, factory, agency_id=agency, role="FIELD_RESPONDER")
    root = f"/api/v1/incidents/{incident}"
    mission = await _accept(client, root, commander, responder)
    report = await client.post(
        root + "/cases",
        json={"location": POINT, "location_error_m": 5, "people_count": 1},
        headers=_key(responder),
    )
    assert report.status_code == 201, report.text
    case = root + "/cases/" + report.json()["case_id"]
    assigned = await client.post(
        case + "/assign", json={"mission_id": mission}, headers=commander.headers
    )
    assert assigned.status_code == 200, assigned.text
    cursor = (await client.get(root + "/events?since=0", headers=commander.headers)).json()[
        "next_since"
    ]
    # No network calls while the phone queues these commands. OD-01 prevents
    # the responder from executing a hazard effect under the locked policies.
    queue = [
        (root + "/hazards", HAZARD, _key(responder), 403),
        (case + "/status", {"status": "ON_SCENE"}, _key(responder), 200),
        (root + "/sos", SOS, _key(responder), 201),
    ]
    for _ in range(2):
        for path, body, headers, expected in queue:
            answer = await client.post(path, json=body, headers=headers)
            assert answer.status_code == expected, answer.text
            if expected == 403:
                assert answer.json()["code"] == "hazard_engine_owner_required"
    async with owner.connect() as conn:
        assert (
            await conn.scalar(
                text("SELECT count(*) FROM hazards WHERE incident_id=:id"), {"id": incident}
            )
            == 0
        )
    # Independent human report by an authorized analyst, never an automatic retry
    # using someone else's identity.
    analyst_key = _key(analyst)
    for _ in range(2):
        hazard = await client.post(root + "/hazards", json=HAZARD, headers=analyst_key)
        assert hazard.status_code == 201, hazard.text
    catchup = await client.get(root + f"/events?since={cursor}", headers=commander.headers)
    assert catchup.status_code == 200, catchup.text
    data = catchup.json()
    assert not data["resync_required"]
    events = [row["type"] for row in data["events"]]
    for event in ("case.updated", "sos.raised", "hazard.reported"):
        assert events.count(event) == 1
    next_page = await client.get(
        root + f"/events?since={data['next_since']}", headers=commander.headers
    )
    assert next_page.json()["events"] == []
    async with owner.connect() as conn:
        counts = (
            await conn.execute(
                text("""
         SELECT (SELECT count(*) FROM hazards WHERE incident_id=:id),
                (SELECT count(*) FROM sos_alerts WHERE incident_id=:id),
                (SELECT count(*) FROM case_events e JOIN assistance_cases c ON c.id=e.case_id
                 WHERE c.incident_id=:id AND e.to_status='ON_SCENE')
        """),
                {"id": incident},
            )
        ).one()
        assert tuple(counts) == (1, 1, 1)
