"""Road reads, provenance, current-state projection and OD-30."""

from dataclasses import dataclass
from uuid import UUID, uuid4

import httpx
import pytest
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncEngine

from tests.fixtures.factories import Factory
from tests.fixtures.staff import SignedIn, signed_in


@dataclass(frozen=True)
class Network:
    incident: UUID
    analyst: SignedIn
    responder: SignedIn
    agency: UUID
    edge: int

    @property
    def path(self) -> str:
        return f"/api/v1/incidents/{self.incident}/roads"

    @property
    def observations(self) -> str:
        return f"{self.path}/{self.edge}/observations"


def _key(actor: SignedIn) -> dict[str, str]:
    return {**actor.headers, "Idempotency-Key": str(uuid4())}


@pytest.fixture
async def network(db_client: httpx.AsyncClient, owner: AsyncEngine, factory: Factory) -> Network:
    agency = await factory.agency()
    incident = await factory.incident(lead_agency_id=agency)
    analyst = await signed_in(db_client, factory, agency_id=agency, role="ANALYST")
    responder = await signed_in(db_client, factory, agency_id=agency, role="FIELD_RESPONDER")
    async with owner.begin() as conn:
        edges = await conn.execute(
            text("""
            WITH nodes AS (
                INSERT INTO road_nodes(incident_id,geom)
                SELECT :incident,ST_SetSRID(ST_MakePoint(31.231+i*0.001,30.045),4326)
                FROM generate_series(0,4) i RETURNING id,geom
            )
            INSERT INTO road_segments(incident_id,source,target,geom,length_m,
                                      base_travel_s,cost,reverse_cost,oneway)
            SELECT :incident,a.id,b.id,ST_MakeLine(a.geom,b.geom),96,10,10,-1,true
            FROM nodes a JOIN nodes b ON a.id+1=b.id ORDER BY a.id RETURNING id
        """),
            {"incident": incident},
        )
        edge = min(edges.scalars())
    return Network(incident, analyst, responder, agency, edge)


async def test_od30_and_hazard_closures_do_not_record_an_observation(
    db_client: httpx.AsyncClient, network: Network, owner: AsyncEngine, factory: Factory
) -> None:
    admin = await signed_in(db_client, factory, agency_id=network.agency, role="AGENCY_ADMIN")
    clear = {"condition": "CLEAR"}
    denied = await db_client.post(network.observations, json=clear, headers=_key(admin))
    assert denied.status_code == 403, denied.text
    assert denied.json()["code"] == "permission_denied"
    reported = await db_client.post(
        network.observations,
        json={"condition": "BLOCKED"},
        headers=_key(network.responder),
    )
    assert reported.status_code == 201, reported.text
    detail = await db_client.get(f"{network.path}/{network.edge}", headers=network.analyst.headers)
    assert detail.json()["condition"] == "BLOCKED"
    assert detail.json()["cost"] == -1
    async with owner.begin() as conn:
        await conn.execute(
            text("""
           UPDATE road_segments SET condition='HAZARD_CLOSED',cost=-1 WHERE id=:id
        """),
            {"id": network.edge},
        )
    for actor in (network.responder, network.analyst):
        blocked = await db_client.post(network.observations, json=clear, headers=_key(actor))
        assert blocked.status_code == 409, blocked.text
        assert blocked.json()["code"] == "road_hazard_closed"
    history = await db_client.get(network.observations, headers=network.analyst.headers)
    assert len(history.json()["items"]) == 1


async def test_road_viewport_nearby_and_filter_scoped_cursor(
    db_client: httpx.AsyncClient, network: Network
) -> None:
    db_client.headers.update(network.analyst.headers)
    path = network.path
    first = await db_client.get(path + "?limit=2&bbox=31.230,30.040,31.240,30.050")
    assert first.status_code == 200, first.text
    cursor = first.json()["next_cursor"]
    assert cursor
    second = await db_client.get(
        path,
        params={"limit": "2", "bbox": "31.230,30.040,31.240,30.050", "cursor": cursor},
    )
    assert second.status_code == 200, second.text
    assert len({row["id"] for page in (first, second) for row in page.json()["items"]}) == 4
    assert (await db_client.get(path, params={"cursor": cursor})).status_code == 422
    nearby = await db_client.get(path + "?near=31.231,30.045&radius_m=20")
    assert nearby.status_code == 200, nearby.text
    assert [row["id"] for row in nearby.json()["items"]] == [network.edge]
    for bad in ("nan,30", "31,95", "31", "0,0,0"):
        assert (await db_client.get(path, params={"near": bad})).status_code == 422


async def test_current_observation_replays_and_preserves_oneway(
    db_client: httpx.AsyncClient, network: Network, owner: AsyncEngine
) -> None:
    path = network.observations
    headers = _key(network.analyst)
    body = {"condition": "FLOODED", "water_depth_cm": 42}
    first = await db_client.post(path, json=body, headers=headers)
    assert first.status_code == 201, first.text
    replay = await db_client.post(path, json=body, headers=headers)
    assert replay.status_code == 201
    assert replay.json() == first.json()
    late = await db_client.post(
        path,
        json={"condition": "CLEAR", "observed_at": "2020-01-01T00:00:00Z"},
        headers=_key(network.analyst),
    )
    assert late.status_code == 201, late.text
    detail = f"{network.path}/{network.edge}"
    road = await db_client.get(detail, headers=network.analyst.headers)
    assert road.status_code == 200, road.text
    assert road.json()["condition"] == "FLOODED"
    assert road.json()["cost"] == -1
    assert road.json()["water_depth_cm"] == 42
    history = await db_client.get(path, headers=network.analyst.headers)
    assert [r["condition"] for r in history.json()["items"]] == ["FLOODED", "CLEAR"]
    assert all(r["reported_by"] == str(network.analyst.user_id) for r in history.json()["items"])
    clear = await db_client.post(path, json={"condition": "CLEAR"}, headers=_key(network.analyst))
    assert clear.status_code == 201, clear.text
    road = await db_client.get(detail, headers=network.analyst.headers)
    assert (road.json()["cost"], road.json()["reverse_cost"]) == (10, -1)
    async with owner.connect() as conn:
        assert (
            await conn.scalar(
                text("""
           SELECT count(*) FROM platform.incident_events
           WHERE incident_id=:id AND type='road.condition_changed'
        """),
                {"id": network.incident},
            )
            == 2
        )


async def test_blocking_a_used_segment_cuts_the_route_and_warns_the_assignee(
    db_client: httpx.AsyncClient, network: Network, owner: AsyncEngine, factory: Factory
) -> None:
    mission = await factory.mission(
        incident_id=network.incident, agency_id=network.agency, user_id=network.responder.user_id
    )
    route = uuid4()
    async with owner.begin() as conn:
        await conn.execute(
            text("""
          WITH created AS (
            INSERT INTO routes(id,incident_id,mission_id,requested_by,vehicle_type,
                               origin,destination,geom,length_m,est_travel_s)
            SELECT :route,incident_id,:mission,:user,'AMBULANCE',
                   ST_StartPoint(geom),ST_EndPoint(geom),geom,length_m,base_travel_s
            FROM road_segments WHERE id=:id RETURNING id
          )
          INSERT INTO route_segments(route_id,seq,segment_id) SELECT id,1,:id FROM created
        """),
            {
                "route": route,
                "mission": mission,
                "user": network.analyst.user_id,
                "id": network.edge,
            },
        )
    for _ in range(2):
        result = await db_client.post(
            network.observations, json={"condition": "BLOCKED"}, headers=_key(network.analyst)
        )
        assert result.status_code == 201, result.text
    async with owner.connect() as conn:
        assert (
            await conn.scalar(text("SELECT status FROM routes WHERE id=:id"), {"id": route})
            == "INVALIDATED"
        )
        users = await conn.scalars(
            text("SELECT user_id FROM notifications WHERE route_id=:id"), {"id": route}
        )
        assert users.all() == [network.responder.user_id]
        assert (
            await conn.scalar(
                text("""
            SELECT count(*) FROM platform.incident_events
            WHERE incident_id=:id AND type='route.invalidated' AND payload->>'route_id'=:route
        """),
                {"id": network.incident, "route": str(route)},
            )
            == 1
        )
