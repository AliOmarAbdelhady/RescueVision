"""Mission history, actor checks and replay against real staff logins."""

from dataclasses import dataclass
from uuid import UUID, uuid4

import httpx
import pytest
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncEngine

from tests.fixtures.factories import Factory
from tests.fixtures.queries import count_queries
from tests.fixtures.staff import SignedIn, signed_in

CREATE = {"title": "Reach the clinic", "mission_type": "MEDICAL_EVACUATION"}


@dataclass(frozen=True)
class Crew:
    lead: SignedIn
    responder: SignedIn
    agency: UUID
    incident: UUID

    @property
    def path(self) -> str:
        return f"/api/v1/incidents/{self.incident}/missions"


@pytest.fixture
async def crew(db_client: httpx.AsyncClient, factory: Factory) -> Crew:
    home = await factory.agency()
    return Crew(
        await signed_in(db_client, factory, agency_id=home, role="COMMANDER"),
        await signed_in(db_client, factory, agency_id=home, role="FIELD_RESPONDER"),
        home,
        await factory.incident(lead_agency_id=home),
    )


def _key(user: SignedIn) -> dict[str, str]:
    return {**user.headers, "Idempotency-Key": str(uuid4())}


async def _create(client: httpx.AsyncClient, crew: Crew) -> str:
    response = await client.post(crew.path, json=CREATE, headers=crew.lead.headers)
    assert response.status_code == 201, response.text
    return crew.path + "/" + str(response.json()["id"])


async def _assign(client: httpx.AsyncClient, crew: Crew, path: str) -> str:
    response = await client.post(
        path + "/assignments",
        json={"user_id": str(crew.responder.user_id)},
        headers=crew.lead.headers,
    )
    assert response.status_code == 201, response.text
    return path + "/assignments/" + str(response.json()["id"])


async def test_one_decline_replays_but_no_longer_authorizes_updates(
    db_client: httpx.AsyncClient, crew: Crew
) -> None:
    path = await _create(db_client, crew)
    assignment = await _assign(db_client, crew, path)
    headers = _key(crew.responder)
    for _ in range(2):
        reply = await db_client.post(
            assignment + "/respond",
            headers=headers,
            json={"response": "DECLINED", "note": "Unavailable"},
        )
        assert reply.status_code == 200, reply.text
        assert reply.json()["status"] == "PLANNED"
    stale = await db_client.post(
        path + "/status", headers=_key(crew.responder), json={"status": "IN_PROGRESS"}
    )
    assert stale.status_code == 404, stale.text
    mine = await db_client.get("/api/v1/me/missions", headers=crew.responder.headers)
    assert mine.json()["items"] == []
    history = await db_client.get(path + "/history", headers=crew.lead.headers)
    assert [r["to_status"] for r in history.json()["items"]] == ["PLANNED", "ASSIGNED", "PLANNED"]


async def test_commander_aborts_with_a_reason_releasing_the_assignment(
    db_client: httpx.AsyncClient, crew: Crew
) -> None:
    path = await _create(db_client, crew)
    early = await db_client.post(
        path + "/status", headers=_key(crew.lead), json={"status": "IN_PROGRESS"}
    )
    assert early.status_code == 409
    assignment = await _assign(db_client, crew, path)
    accepted = await db_client.post(
        assignment + "/respond", headers=_key(crew.responder), json={"response": "ACCEPTED"}
    )
    assert accepted.status_code == 200, accepted.text
    headers = _key(crew.responder)
    for _ in range(2):
        result = await db_client.post(
            path + "/status", headers=headers, json={"status": "IN_PROGRESS"}
        )
        assert result.status_code == 200, result.text
    changed = await db_client.post(path + "/status", headers=headers, json={"status": "COMPLETED"})
    assert changed.status_code == 409
    cancel = {"status": "CANCELLED"}
    assert (
        await db_client.post(path + "/status", headers=_key(crew.responder), json=cancel)
    ).status_code == 403
    assert (
        await db_client.post(path + "/status", headers=_key(crew.lead), json=cancel)
    ).status_code == 422
    reason = "Bridge closed"
    cancelled = await db_client.post(
        path + "/status", headers=_key(crew.lead), json={**cancel, "note": reason}
    )
    assert cancelled.status_code == 200, cancelled.text
    latest = (await db_client.get(path + "/history", headers=crew.lead.headers)).json()["items"][0]
    assert latest["note"] == reason
    assert latest["changed_by"] == str(crew.lead.user_id)
    detail = await db_client.get(path, headers=crew.lead.headers)
    assert detail.json()["assignments"][0]["released_at"] is not None


async def test_only_team_leader_responds_and_release_restores_planned(
    db_client: httpx.AsyncClient, crew: Crew, factory: Factory, owner: AsyncEngine
) -> None:
    path = await _create(db_client, crew)
    team = await factory.team(agency_id=crew.agency, members=(crew.responder.user_id,))
    vehicle = await factory.vehicle(agency_id=crew.agency)
    assigned = await db_client.post(
        path + "/assignments",
        headers=crew.lead.headers,
        json={"team_id": str(team), "vehicle_id": str(vehicle)},
    )
    assert assigned.status_code == 201
    url = path + "/assignments/" + assigned.json()["id"]
    body = {"response": "ACCEPTED"}
    assert (
        await db_client.post(url + "/respond", headers=_key(crew.responder), json=body)
    ).status_code == 409
    async with owner.begin() as conn:
        await conn.execute(
            text("UPDATE team_members SET is_leader=true WHERE team_id=:id"), {"id": team}
        )
    assert (
        await db_client.post(url + "/respond", headers=_key(crew.responder), json=body)
    ).status_code == 200
    released = await db_client.post(url + "/release", headers=crew.lead.headers)
    assert released.json()["status"] == "PLANNED"
    assert (await db_client.post(url + "/release", headers=crew.lead.headers)).status_code == 409


async def test_missions_enforce_agency_status_and_input_bounds(
    db_client: httpx.AsyncClient, crew: Crew, factory: Factory
) -> None:
    path = await _create(db_client, crew)
    partner = await factory.agency()
    await factory.join(crew.incident, partner)
    other = await signed_in(db_client, factory, agency_id=partner, role="COMMANDER")
    assert (
        await db_client.patch(path, headers=other.headers, json={"title": "Other"})
    ).status_code == 403
    db_client.headers.update(crew.lead.headers)
    foreign = await factory.team(agency_id=partner)
    for body, status in [
        ({}, 422),
        ({"team_id": str(foreign), "user_id": str(crew.responder.user_id)}, 422),
        ({"team_id": str(foreign)}, 409),
        ({"user_id": str(crew.responder.user_id), "extra": True}, 422),
    ]:
        result = await db_client.post(path + "/assignments", json=body)
        assert result.status_code == status, result.text
    assert (await db_client.post(crew.path, json={**CREATE, "priority": 0})).status_code == 422
    assert (await db_client.patch(path, json={"agency_id": str(partner)})).status_code == 422
    assert (await db_client.post(path + "/status", json={"status": "CANCELLED"})).status_code == 422
    historical = await factory.incident(lead_agency_id=crew.agency, historical=True)
    denied = await db_client.post(f"/api/v1/incidents/{historical}/missions", json=CREATE)
    assert denied.status_code == 403
    assert denied.json()["code"] == "incident_read_only"


async def test_mission_page_cost(
    db_client: httpx.AsyncClient, crew: Crew, owner: AsyncEngine
) -> None:
    async with owner.begin() as conn:
        await conn.execute(
            text("""
            WITH missions_added AS (
                INSERT INTO missions(incident_id,agency_id,code,title,mission_type)
                SELECT :incident,:agency,'M'||n,'Search','SEARCH_RESCUE'
                FROM generate_series(1,26) n
                RETURNING id)
            INSERT INTO mission_assignments(mission_id,user_id) SELECT id,:user FROM missions_added
        """),
            {"incident": crew.incident, "agency": crew.agency, "user": crew.responder.user_id},
        )
    for url in (crew.path, "/api/v1/me/missions"):
        counts = []
        for size in (1, 25):
            with count_queries() as count:
                page = await db_client.get(
                    url, params={"limit": size}, headers=crew.responder.headers
                )
            assert page.status_code == 200, page.text
            assert len(page.json()["items"]) == size
            counts.append(count.total)
        assert 0 < counts[0] == counts[1] <= 6
        last = await db_client.get(
            url, params={"cursor": page.json()["next_cursor"]}, headers=crew.responder.headers
        )
        assert len(last.json()["items"]) == 1


async def test_completion_is_terminal_and_replay_does_not_duplicate_history(
    db_client: httpx.AsyncClient, crew: Crew
) -> None:
    path = await _create(db_client, crew)
    assignment = await _assign(db_client, crew, path)
    invalid = await db_client.post(
        assignment + "/respond",
        headers=_key(crew.responder),
        json={"response": "ACCEPTED", "responded_at": None},
    )
    assert invalid.status_code == 422
    accepted = await db_client.post(
        assignment + "/respond", headers=_key(crew.responder), json={"response": "ACCEPTED"}
    )
    assert accepted.status_code == 200
    for status in ("IN_PROGRESS", "COMPLETED"):
        headers = _key(crew.responder)
        for _ in range(2):
            result = await db_client.post(
                path + "/status", headers=headers, json={"status": status}
            )
            assert result.status_code == 200, result.text
            assert result.json()["status"] == status
    db_client.headers.update(crew.lead.headers)
    detail = (await db_client.get(path)).json()
    assert detail["completed_at"] >= detail["started_at"]
    assert (await db_client.patch(path, json={"priority": 2})).status_code == 409
    assert (await db_client.post(assignment + "/release")).status_code == 409
    history = (await db_client.get(path + "/history")).json()["items"]
    assert [h["to_status"] for h in history] == ["COMPLETED", "IN_PROGRESS", "ASSIGNED", "PLANNED"]


async def test_od43_all_mission_writes_reject_historical_incidents(
    db_client: httpx.AsyncClient, crew: Crew, factory: Factory
) -> None:
    incident = await factory.incident(lead_agency_id=crew.agency, historical=True)
    root = f"/api/v1/incidents/{incident}/missions"
    path = f"{root}/{uuid4()}"
    assignments = path + "/assignments"
    assignment = f"{assignments}/{uuid4()}"
    for method, url, actor, body in [
        ("POST", root, crew.lead, CREATE),
        ("PATCH", path, crew.lead, {"priority": 2}),
        ("POST", path + "/status", crew.responder, {"status": "IN_PROGRESS"}),
        ("POST", assignments, crew.lead, {"user_id": str(crew.responder.user_id)}),
        ("POST", assignment + "/respond", crew.responder, {"response": "ACCEPTED"}),
        ("POST", assignment + "/release", crew.lead, None),
    ]:
        response = await db_client.request(method, url, headers=_key(actor), json=body)
        assert response.status_code == 403, response.text
        assert response.json()["code"] == "incident_read_only"


async def test_assignment_and_history_page_cost(
    db_client: httpx.AsyncClient, crew: Crew, owner: AsyncEngine
) -> None:
    path = await _create(db_client, crew)
    params = {"mission": UUID(path.rsplit("/", 1)[1]), "user": crew.responder.user_id}
    async with owner.begin() as conn:
        await conn.execute(
            text("""
            INSERT INTO mission_assignments(mission_id,user_id,released_at)
            SELECT :mission,:user,now() FROM generate_series(1,26)
        """),
            params,
        )
        await conn.execute(
            text("""
            INSERT INTO mission_status_history(mission_id,from_status,to_status)
            SELECT :mission,'PLANNED','ASSIGNED' FROM generate_series(1,25)
        """),
            params,
        )
    db_client.headers.update(crew.lead.headers)
    for url, key in ((path, "assignments"), (path + "/history", "items")):
        counts = []
        for size in (1, 25):
            with count_queries() as count:
                page = await db_client.get(url, params={"limit": size})
            assert page.status_code == 200, page.text
            assert len(page.json()[key]) == size
            counts.append(count.total)
        assert 0 < counts[0] == counts[1] <= 6
        last = await db_client.get(url, params={"cursor": page.json()["next_cursor"]})
        assert len(last.json()[key]) == 1
        assert last.json()[key][0]["id"] not in {row["id"] for row in page.json()[key]}
