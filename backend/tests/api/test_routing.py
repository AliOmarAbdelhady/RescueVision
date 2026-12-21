"""Vehicle-specific routes through the service's real PostgreSQL login."""

from dataclasses import dataclass
from time import perf_counter
from uuid import UUID

import httpx
import pytest
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncEngine

from tests.fixtures.factories import Factory
from tests.fixtures.staff import SignedIn, signed_in


@dataclass(frozen=True)
class Dispatch:
    incident: UUID
    mission: UUID
    vehicle: UUID
    planner: SignedIn
    responder: SignedIn

    @property
    def root(self) -> str:
        return f"/api/v1/incidents/{self.incident}/routes"

    @property
    def request(self) -> dict[str, object]:
        return {
            "origin": {"lon": 31.231, "lat": 30.045},
            "destination": {"lon": 31.232, "lat": 30.045},
            "mission_id": str(self.mission),
            "vehicle_id": str(self.vehicle),
        }


@pytest.fixture
async def dispatch(factory: Factory, db_client: httpx.AsyncClient) -> Dispatch:
    agency = await factory.agency()
    incident = await factory.incident(lead_agency_id=agency)
    responder = await signed_in(db_client, factory, agency_id=agency, role="FIELD_RESPONDER")
    mission = await factory.mission(
        incident_id=incident, agency_id=agency, user_id=responder.user_id
    )
    return Dispatch(
        incident,
        mission,
        await factory.vehicle(agency_id=agency),
        await signed_in(db_client, factory, agency_id=agency, role="COMMANDER"),
        responder,
    )


async def _two_edges(owner: AsyncEngine, dispatch: Dispatch) -> list[int]:
    async with owner.begin() as conn:
        await conn.execute(
            text("UPDATE vehicles SET max_water_depth_cm=30 WHERE id=:id"), {"id": dispatch.vehicle}
        )
        rows = await conn.scalars(
            text("""
            WITH nodes AS (
                INSERT INTO road_nodes(incident_id,geom)
                SELECT :id,ST_SetSRID(ST_Point(31.231+i*0.0005,30.045),4326)
                FROM generate_series(0,2) i RETURNING id,geom
            )
            INSERT INTO road_segments(incident_id,source,target,geom,length_m,
                                      base_travel_s,cost,reverse_cost)
            SELECT :id,a.id,b.id,ST_MakeLine(a.geom,b.geom),48,5,5,5
            FROM nodes a JOIN nodes b ON a.id+1=b.id ORDER BY a.id RETURNING id
        """),
            {"id": dispatch.incident},
        )
        return list(rows)


async def test_recheck_depth_and_declined_mission(
    db_client: httpx.AsyncClient, owner: AsyncEngine, dispatch: Dispatch
) -> None:
    edges = await _two_edges(owner, dispatch)
    db_client.headers.update(dispatch.planner.headers)
    plan = dispatch.root + "/plan"
    first = await db_client.post(plan, json=dispatch.request)
    assert first.status_code == 200, first.text
    assert first.json()["options"][0]["unverified"] == edges
    save = {**dispatch.request, "rank": 1, "segment_ids": edges}
    async with owner.begin() as conn:
        await conn.execute(
            text("""
           UPDATE road_segments SET water_depth_cm=31,condition='FLOODED',cost=-1,reverse_cost=-1
           WHERE id=:id
        """),
            {"id": edges[0]},
        )
    blocked = await db_client.post(plan, json=dispatch.request)
    assert blocked.json() == {"options": [], "blocking_segments": [edges[0]]}
    assert (await db_client.post(dispatch.root, json=save)).status_code == 409
    async with owner.begin() as conn:
        await conn.execute(
            text("UPDATE road_segments SET water_depth_cm=29 WHERE id=:id"), {"id": edges[0]}
        )
    for _ in range(2):
        result = await db_client.post(dispatch.root, json=save)
        assert result.status_code == 201, result.text
        assert result.json()["segment_ids"] == edges
        (step,) = result.json()["steps"]
        assert (step["turn"], step["length_m"]) == ("DEPART", 96)
        assert step["at"] == pytest.approx({"lon": 31.231, "lat": 30.045})
    routes = await db_client.get(dispatch.root)
    assert [r["status"] for r in routes.json()["items"]] == ["ACTIVE", "SUPERSEDED"]
    mine = f"/api/v1/me/missions/{dispatch.mission}/route"
    db_client.headers.update(dispatch.responder.headers)
    assert (await db_client.get(mine)).json()["id"] == result.json()["id"]
    async with owner.begin() as conn:
        await conn.execute(
            text("""
          UPDATE mission_assignments SET response='DECLINED',responded_at=now()
          WHERE mission_id=:id
        """),
            {"id": dispatch.mission},
        )
    assert (await db_client.get(mine)).status_code == 404


async def test_plan_50000_edges_p95(
    db_client: httpx.AsyncClient, owner: AsyncEngine, dispatch: Dispatch
) -> None:
    """A 160 by 160 city grid, with the last 880 connections omitted."""
    async with owner.begin() as conn:
        result = await conn.execute(
            text("""
          WITH points AS (
             INSERT INTO road_nodes(incident_id,geom)
             SELECT :id,ST_SetSRID(ST_Point(31.231+(i%160)*0.00005,
                                             30.045+(i/160)*0.00003),4326)
             FROM generate_series(0,25599) i ORDER BY i RETURNING id,geom
          ), numbered AS (
             SELECT id,geom,row_number() OVER w-1 AS idx,
                    lead(id) OVER w AS east,lead(geom) OVER w AS east_geom,
                    lead(id,160) OVER w AS north,lead(geom,160) OVER w AS north_geom
             FROM points WINDOW w AS (ORDER BY id)
          ), links AS (
             SELECT a.id AS src,d.dst,ST_MakeLine(a.geom,d.endpoint) AS shape
             FROM numbered a CROSS JOIN LATERAL (
                VALUES (CASE WHEN a.idx%160<159 THEN a.east END,a.east_geom),
                       (a.north,a.north_geom)
             ) d(dst,endpoint)
             WHERE d.dst IS NOT NULL ORDER BY a.id,d.dst LIMIT 50000
          )
          INSERT INTO road_segments(incident_id,source,target,geom,length_m,base_travel_s,
                                    cost,reverse_cost)
          SELECT :id,src,dst,shape,ST_Length(shape::geography),1,1,1 FROM links
        """),
            {"id": dispatch.incident},
        )
        assert result.rowcount == 50000
        await conn.execute(text("ANALYZE road_segments"))
        plan = await conn.scalar(
            text("""
           EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON)
           SELECT id FROM road_segments WHERE incident_id=:id
            AND geom && ST_MakeEnvelope(31.231,30.045,31.2311,30.0451,4326)
        """),
            {"id": dispatch.incident},
        )
        assert plan[0]["Plan"]["Actual Rows"] > 0
        assert "Shared Hit Blocks" in plan[0]["Plan"]
        assert "Index" in str(plan[0]["Plan"])
    timings = []
    for _ in range(20):
        start = perf_counter()
        result_plan = await db_client.post(
            dispatch.root + "/plan", headers=dispatch.planner.headers, json=dispatch.request
        )
        timings.append(perf_counter() - start)
        assert result_plan.status_code == 200, result_plan.text
        assert len(result_plan.json()["options"]) == 3
    assert sorted(timings)[18] < 5, timings


@pytest.mark.parametrize("algorithm", ["ASTAR", "DIJKSTRA"])
async def test_fast_detour_outside_local_search(
    db_client: httpx.AsyncClient, owner: AsyncEngine, dispatch: Dispatch, algorithm: str
) -> None:
    """Three local choices must never hide a faster road beyond the search area."""
    await _two_edges(owner, dispatch)
    async with owner.begin() as conn:
        await conn.execute(
            text("""
              WITH endpoints AS (
                SELECT min(id) AS first_id,max(id) AS last_id
                FROM road_nodes WHERE incident_id=:incident
              ), more AS (
                INSERT INTO road_nodes(incident_id,geom)
                SELECT :incident,ST_SetSRID(ST_Point(x,y),4326)
                FROM (VALUES (31.2315,30.0451),(31.2315,30.0449),
                             (31.236,30.045),(31.237,30.045)) AS p(x,y)
                ORDER BY x,y RETURNING id,geom
              ), vertices AS (
                SELECT id,geom FROM more UNION ALL
                SELECT id,geom FROM road_nodes WHERE incident_id=:incident
              ), links AS (
                SELECT e.first_id AS src,m.id AS dst,6 AS seconds
                FROM endpoints e,more m WHERE ST_X(m.geom)<31.235
                UNION ALL
                SELECT m.id,e.last_id,6 FROM endpoints e,more m WHERE ST_X(m.geom)<31.235
                UNION ALL SELECT first_id,last_id+3,1 FROM endpoints
                UNION ALL SELECT last_id+3,last_id+4,1 FROM endpoints
                UNION ALL SELECT last_id+4,last_id,1 FROM endpoints
              )
              INSERT INTO road_segments(incident_id,source,target,geom,length_m,base_travel_s,
                                        cost,reverse_cost)
              SELECT :incident,a.id,b.id,ST_MakeLine(a.geom,b.geom),100,l.seconds,l.seconds,-1
              FROM links l JOIN vertices a ON a.id=l.src JOIN vertices b ON b.id=l.dst
            """),
            {"incident": dispatch.incident},
        )
    response = await db_client.post(
        dispatch.root + "/plan",
        headers=dispatch.planner.headers,
        json={**dispatch.request, "algorithm": algorithm},
    )
    assert response.status_code == 200, response.text
    assert [option["est_travel_s"] for option in response.json()["options"]] == [3, 10, 12]
