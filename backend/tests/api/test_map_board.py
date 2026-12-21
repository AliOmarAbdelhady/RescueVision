"""The incident map feed: every layer in one bounded document, scoped by RLS."""

import httpx
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncEngine

from rescuevision_api.imagery import schemas as c
from tests.fixtures.factories import Factory
from tests.fixtures.staff import signed_in


async def test_board_shows_named_open_items_and_only_problem_roads(
    db_client: httpx.AsyncClient, factory: Factory, owner: AsyncEngine
) -> None:
    agency = await factory.agency()
    incident = await factory.incident(lead_agency_id=agency)
    planner = await signed_in(db_client, factory, agency_id=agency, role="COMMANDER")
    async with owner.begin() as conn:
        await conn.execute(
            text("""
            WITH n AS (
              INSERT INTO road_nodes(incident_id,geom)
              SELECT :id,ST_SetSRID(ST_Point(31.231+i*0.0005,30.045),4326)
              FROM generate_series(0,2) i RETURNING id,geom
            )
            INSERT INTO road_segments(incident_id,source,target,geom,name,length_m,
                                      base_travel_s,cost,reverse_cost,condition)
            SELECT :id,a.id,b.id,ST_MakeLine(a.geom,b.geom),'Tahrir St',48,5,5,5,
                   (CASE WHEN row_number() OVER (ORDER BY a.id)=1 THEN 'CLEAR'
                         ELSE 'BLOCKED' END)::road_condition
            FROM n a JOIN n b ON a.id+1=b.id
        """),
            {"id": incident},
        )
        await conn.execute(
            text("""
            INSERT INTO zones(incident_id,name,zone_type,geom)
            VALUES (:id,'North staging','STAGING_AREA',ST_SetSRID(ST_Point(31.232,30.045),4326))
        """),
            {"id": incident},
        )
    path = f"/api/v1/incidents/{incident}/map"
    db_client.headers.update(planner.headers)
    answer = await db_client.get(path)
    assert answer.status_code == 200, answer.text
    assert answer.headers["cache-control"] == "private, no-store"
    found = c.Board.model_validate(answer.json())
    layers = {f.properties.layer: f.properties for f in found.features}
    assert len(found.features) == len(layers) == 3
    assert set(layers) == {"area", "road", "zone"}
    assert (layers["road"].category, layers["road"].name) == ("BLOCKED", "Tahrir St")
    assert (layers["zone"].category, layers["zone"].name) == ("STAGING_AREA", "North staging")

    stranger = await signed_in(
        db_client, factory, agency_id=await factory.agency(), role="COMMANDER"
    )
    assert (await db_client.get(path, headers=stranger.headers)).status_code == 404
