"""Field reports through the API and PostGIS."""

from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from uuid import UUID, uuid4

import httpx
import pytest
from asgi_lifespan import LifespanManager
from rescuevision_api.main import Replacements
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncEngine

from tests.fixtures.app import build_app, ok_probe
from tests.fixtures.database import IsolatedDatabase
from tests.fixtures.factories import Factory
from tests.fixtures.queries import count_queries
from tests.fixtures.staff import SignedIn, signed_in

POINT = {"lat": 30.04, "lon": 31.24}
ALERT = {"location": POINT, "location_error_m": 5.5, "message": "Need help"}


@dataclass(frozen=True)
class FieldTeam:
    commander: SignedIn
    responder: SignedIn
    agency: UUID
    incident: UUID

    @property
    def path(self) -> str:
        return f"/api/v1/incidents/{self.incident}"


@pytest.fixture
async def team(db_client: httpx.AsyncClient, factory: Factory) -> FieldTeam:
    agency = await factory.agency()
    return FieldTeam(
        await signed_in(db_client, factory, agency_id=agency, role="COMMANDER"),
        await signed_in(db_client, factory, agency_id=agency, role="FIELD_RESPONDER"),
        agency,
        await factory.incident(lead_agency_id=agency),
    )


def _key(user: SignedIn) -> dict[str, str]:
    return {**user.headers, "Idempotency-Key": str(uuid4())}


def _fix(stamp: datetime) -> dict[str, object]:
    return {"geom": POINT, "accuracy_m": 4.5, "recorded_at": stamp.isoformat()}


async def test_offline_positions_are_atomic_and_late_samples_do_not_move_the_marker(
    db_client: httpx.AsyncClient, team: FieldTeam, owner: AsyncEngine
) -> None:
    path = team.path + "/positions"
    now = datetime.now(UTC)
    latest = _fix(now - timedelta(minutes=6))
    late = _fix(now - timedelta(minutes=8))
    headers = _key(team.responder)
    for _ in range(2):
        sent = await db_client.post(path, json={"positions": [latest, late]}, headers=headers)
        assert sent.status_code == 201, sent.text
        assert sent.json() == {"accepted": 2}
    other = await db_client.post(path, json={"positions": [late]}, headers=_key(team.responder))
    assert other.status_code == 201, other.text
    db_client.headers.update(team.commander.headers)
    markers = await db_client.get(path + "/latest?stale_only=true&bbox=31.23,30.03,31.25,30.05")
    assert markers.status_code == 200, markers.text
    (marker,) = markers.json()["items"]
    assert marker["is_stale"]
    assert marker["age_seconds"] >= 360
    assert datetime.fromisoformat(marker["recorded_at"]) == now - timedelta(minutes=6)
    assert marker["geom"] == POINT
    assert marker["full_name"]
    assert marker["agency_type"] in {"GOVERNMENT", "POLICE", "EMS", "FIRE"}
    window = {"from": (now - timedelta(hours=1)).isoformat(), "to": now.isoformat(), "limit": "2"}
    trail = await db_client.get(path + "/history", params=window)
    assert trail.status_code == 200, trail.text
    end = await db_client.get(
        path + "/history", params={**window, "cursor": trail.json()["next_cursor"]}
    )
    assert len(end.json()["items"]) == 1
    assert len({p["id"] for page in (trail, end) for p in page.json()["items"]}) == 3
    async with owner.connect() as conn:
        events = (
            await conn.execute(
                text("""
          SELECT payload,expires_at-occurred_at FROM platform.incident_events
          WHERE incident_id=:id AND type='position.updated'
        """),
                {"id": team.incident},
            )
        ).all()
    assert events == [({"user_id": str(team.responder.user_id)}, timedelta(days=1))]


async def test_sos_receipt_and_response_are_durable(
    db_client: httpx.AsyncClient, team: FieldTeam, owner: AsyncEngine
) -> None:
    path = team.path + "/sos"
    headers = _key(team.responder)
    first = await db_client.post(path, json=ALERT, headers=headers)
    assert first.status_code == 201, first.text
    replay = await db_client.post(path, json=ALERT, headers=headers)
    assert replay.json() == first.json()
    alert = first.json()["sos_id"]
    async with owner.connect() as conn:
        assert (
            await conn.scalar(
                text("""
            SELECT count(*) FROM platform.outbox WHERE kind='PUSH'
            AND payload->>'sos_id'=:id AND payload->>'critical'='true'
        """),
                {"id": alert},
            )
            == 1
        )
    db_client.headers.update(team.commander.headers)
    target = f"{path}/{alert}"
    ack = await db_client.post(target + "/acknowledge")
    assert ack.status_code == 200, ack.text
    assert (await db_client.post(target + "/acknowledge")).status_code == 409
    resolved = await db_client.post(target + "/resolve", json={"note": "Reached safety"})
    assert resolved.status_code == 200, resolved.text
    assert (await db_client.post(target + "/resolve", json={})).status_code == 409
    rows = await db_client.get(path + "?status=RESOLVED")
    assert rows.status_code == 200, rows.text
    (item,) = rows.json()["items"]
    assert item["acknowledged_by"] == str(team.commander.user_id)
    assert item["resolution_note"] == "Reached safety"
    assert item["location_error_m"] == 5.5
    events = (await db_client.get(team.path + "/events?since=0")).json()["events"]
    assert [e["type"] for e in events] == ["sos.raised", "sos.acknowledged", "sos.resolved"]
    assert all(e["payload"] == {"sos_id": alert} for e in events)


async def test_field_bounds_and_historical_refusals(
    db_client: httpx.AsyncClient, team: FieldTeam, factory: Factory
) -> None:
    now = datetime.now(UTC)
    fix = _fix(now)
    for batch in (
        [],
        [{**fix, "heading_deg": 360}],
        [{**fix, "user_id": str(uuid4())}],
    ):
        result = await db_client.post(
            team.path + "/positions", headers=_key(team.responder), json={"positions": batch}
        )
        assert result.status_code == 422
    bad = await db_client.get(
        team.path + "/positions/history",
        headers=team.commander.headers,
        params={"from": (now - timedelta(days=2)).isoformat(), "to": now.isoformat()},
    )
    assert bad.status_code == 422
    for payload in ({**ALERT, "user_id": str(uuid4())}, {**ALERT, "location_error_m": 0}):
        assert (
            await db_client.post(team.path + "/sos", headers=_key(team.responder), json=payload)
        ).status_code == 422
    historical = await factory.incident(lead_agency_id=team.agency, historical=True)
    for suffix, actor, body in [
        ("positions", team.responder, {"positions": [fix]}),
        ("sos", team.responder, ALERT),
        (f"sos/{uuid4()}/acknowledge", team.commander, None),
        (f"sos/{uuid4()}/resolve", team.commander, {}),
    ]:
        denied = await db_client.post(
            f"/api/v1/incidents/{historical}/{suffix}", headers=_key(actor), json=body
        )
        assert denied.status_code == 403, denied.text
        assert denied.json()["code"] == "incident_read_only"


async def test_position_batch_rolls_back_if_a_mission_was_declined(
    db_client: httpx.AsyncClient, team: FieldTeam, owner: AsyncEngine, factory: Factory
) -> None:
    mission = await factory.mission(incident_id=team.incident, agency_id=team.agency)
    async with owner.begin() as conn:
        await conn.execute(
            text("""
            INSERT INTO mission_assignments(mission_id,user_id,response,responded_at)
            VALUES (:mission,:user,'DECLINED',now())
        """),
            {"mission": mission, "user": team.responder.user_id},
        )
    fix = _fix(datetime.now(UTC))
    refused = await db_client.post(
        team.path + "/positions",
        headers=_key(team.responder),
        json={"positions": [fix, {**fix, "mission_id": str(mission)}]},
    )
    assert refused.status_code == 404, refused.text
    markers = await db_client.get(team.path + "/positions/latest", headers=team.commander.headers)
    assert markers.json()["items"] == []


async def test_field_page_cost(
    db_client: httpx.AsyncClient, team: FieldTeam, owner: AsyncEngine
) -> None:
    now = datetime.now(UTC)
    async with owner.begin() as conn:
        await conn.execute(
            text("""
           WITH people AS (
              INSERT INTO users(agency_id,role_code,full_name,email,password_hash)
              SELECT :agency,'FIELD_RESPONDER','Test',uuidv7()::text||'@factory.test','!'
              FROM generate_series(1,26) RETURNING id
           ), alerts AS (
              INSERT INTO sos_alerts(incident_id,user_id,location)
              SELECT :incident,id,ST_SetSRID(ST_MakePoint(31,30),4326) FROM people
           )
           INSERT INTO responder_positions(incident_id,user_id,geom,accuracy_m,recorded_at)
           SELECT :incident,id,ST_SetSRID(ST_MakePoint(31,30),4326),4,:now FROM people
        """),
            {"incident": team.incident, "agency": team.agency, "now": now},
        )
    db_client.headers.update(team.commander.headers)
    window = {
        "from": (now - timedelta(minutes=1)).isoformat(),
        "to": (now + timedelta(minutes=1)).isoformat(),
    }
    for suffix, params in (("sos", {}), ("positions/latest", {}), ("positions/history", window)):
        counts = []
        for size in (1, 25):
            with count_queries() as count:
                page = await db_client.get(
                    f"{team.path}/{suffix}", params={**params, "limit": str(size)}
                )
            assert page.status_code == 200, page.text
            assert len(page.json()["items"]) == size
            counts.append(count.total)
        assert 0 < counts[0] == counts[1] <= 6
        end = await db_client.get(
            f"{team.path}/{suffix}", params={**params, "cursor": page.json()["next_cursor"]}
        )
        assert len(end.json()["items"]) == 1


async def test_position_batch_boundary_with_production_body_limit(
    database: IsolatedDatabase, fakes: Replacements, factory: Factory
) -> None:
    # The default test client caps the request at 2 KiB, before item validation.
    app = build_app(
        database.settings(max_request_body_bytes=1_048_576),
        {"database": ok_probe, "storage": ok_probe},
        fakes=fakes,
    )
    async with (
        LifespanManager(app) as manager,
        httpx.AsyncClient(
            transport=httpx.ASGITransport(app=manager.app), base_url="https://test"
        ) as client,
    ):
        agency = await factory.agency()
        incident = await factory.incident(lead_agency_id=agency)
        actor = await signed_in(client, factory, agency_id=agency, role="FIELD_RESPONDER")
        fix = _fix(datetime.now(UTC))
        for size, expected in [(50, 201), (51, 422)]:
            result = await client.post(
                f"/api/v1/incidents/{incident}/positions",
                headers=_key(actor),
                json={"positions": [fix] * size},
            )
            assert result.status_code == expected, result.text
