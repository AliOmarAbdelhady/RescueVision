"""Road import runs as the worker and commits a whole graph or nothing."""

from uuid import UUID, uuid4

import pytest
from rescuevision_api.jobs import roads, worker
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncEngine

from tests.fixtures.database import IsolatedDatabase
from tests.fixtures.factories import Factory


def _network(end: float) -> roads.Network:
    return roads.Network.model_validate(
        {
            "type": "FeatureCollection",
            "features": [
                {
                    "type": "Feature",
                    "properties": {"speed_kmh": 36, "oneway": i == 0},
                    "geometry": {
                        "type": "LineString",
                        "coordinates": [[start, 30.045], [finish, 30.045]],
                    },
                }
                for i, (start, finish) in enumerate(((31.231, 31.232), (31.232, end)))
            ],
        }
    )


async def test_import_rolls_back_outside_area_then_replays_once(
    database: IsolatedDatabase, owner: AsyncEngine, factory: Factory
) -> None:
    agency = await factory.agency()
    incident = await factory.incident(lead_agency_id=agency)
    analyst = await factory.user(agency_id=agency, role="ANALYST")
    async with owner.begin() as conn:
        identifier: UUID = (
            await conn.execute(
                text("""
             INSERT INTO processing_jobs(incident_id,requested_by,job_type,correlation_id)
             VALUES (:incident,:user,'IMPORT_ROADS',:correlation) RETURNING id
        """),
                {"incident": incident, "user": analyst, "correlation": uuid4()},
            )
        ).scalar_one()
    async with worker.worker_pool(database.login_url("rv_worker")) as pool, pool.connection() as db:
        job = await worker.claim(db, identifier)
        assert job
        with pytest.raises(roads.InvalidNetworkError):
            await roads.install(db, job, _network(33.1))
        assert await (
            await db.execute("SELECT count(*) FROM road_nodes WHERE incident_id=%s", (incident,))
        ).fetchone() == (0,)
        for _ in range(2):
            await roads.install(db, job, _network(31.233))
        assert await (
            await db.execute(
                """
            SELECT count(*),count(*) FILTER(WHERE reverse_cost<0) FROM road_segments
            WHERE incident_id=%s
        """,
                (incident,),
            )
        ).fetchone() == (2, 1)
        assert await (
            await db.execute("SELECT count(*) FROM road_nodes WHERE incident_id=%s", (incident,))
        ).fetchone() == (3,)
        assert await (
            await db.execute(
                """
             SELECT count(*) FROM platform.incident_events
             WHERE incident_id=%s AND type='layer.available'
        """,
                (incident,),
            )
        ).fetchone() == (1,)
