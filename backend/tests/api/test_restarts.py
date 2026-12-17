"""A restarted Uvicorn process must recover a durable SOS receipt."""

from uuid import uuid4

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncEngine

from tests.fixtures.analysis import raster
from tests.fixtures.crash import server
from tests.fixtures.database import IsolatedDatabase
from tests.fixtures.factories import Factory
from tests.fixtures.staff import signed_in


async def test_restart_preserves_sos_receipt(
    database: IsolatedDatabase, factory: Factory, owner: AsyncEngine
) -> None:
    agency = await factory.agency()
    incident = await factory.incident(lead_agency_id=agency)
    path = f"/api/v1/incidents/{incident}/sos"
    payload = {"location": {"lon": 31.23, "lat": 30.04}, "location_error_m": 4}
    async with server(database) as first:
        actor = await signed_in(first, factory, agency_id=agency, role="FIELD_RESPONDER")
        headers = {**actor.headers, "Idempotency-Key": str(uuid4())}
        result = await first.post(path, json=payload, headers=headers)
        assert result.status_code == 201, result.text
    async with server(database) as second:
        replay = await second.post(path, json=payload, headers=headers)
        assert replay.status_code == 201, replay.text
        assert replay.json() == result.json()
    async with owner.connect() as conn:
        assert (
            await conn.scalar(
                text("SELECT count(*) FROM sos_alerts WHERE incident_id=:id"), {"id": incident}
            )
            == 1
        )


async def test_restart_preserves_hazard_decision(
    database: IsolatedDatabase, factory: Factory, owner: AsyncEngine
) -> None:
    agency = await factory.agency()
    incident = await factory.incident(lead_agency_id=agency)
    path = f"/api/v1/incidents/{incident}/hazards"
    payload = {
        "hazard_type": "FLOOD_WATER",
        "severity": 4,
        "location_error_m": 3,
        "geom": {"type": "Point", "coordinates": [31.235, 30.045]},
    }
    async with server(database) as first:
        actor = await signed_in(first, factory, agency_id=agency, role="ANALYST")
        headers = {**actor.headers, "Idempotency-Key": str(uuid4())}
        result = await first.post(path, json=payload, headers=headers)
        assert result.status_code == 201, result.text
    async with server(database) as second:
        replay = await second.post(path, json=payload, headers=headers)
        assert replay.status_code == 201, replay.text
        assert replay.json() == result.json()
    async with owner.connect() as conn:
        count = await conn.scalar(
            text("SELECT count(*) FROM hazards WHERE incident_id=:id"), {"id": incident}
        )
        assert count == 1


async def test_restart_preserves_queued_analysis(
    database: IsolatedDatabase, factory: Factory, owner: AsyncEngine
) -> None:
    agency = await factory.agency()
    incident = await factory.incident(lead_agency_id=agency)
    capture = uuid4()
    await raster(owner, incident, capture)
    path = f"/api/v1/incidents/{incident}/jobs"
    payload = {
        "job_type": "ANALYZE",
        "session_id": str(capture),
        "tasks": ["DAMAGE_CLASSIFICATION"],
    }
    async with server(database) as first:
        actor = await signed_in(first, factory, agency_id=agency, role="ANALYST")
        headers = {**actor.headers, "Idempotency-Key": str(uuid4())}
        result = await first.post(path, json=payload, headers=headers)
        assert result.status_code == 202, result.text
    async with server(database) as second:
        replay = await second.post(path, json=payload, headers=headers)
        assert replay.status_code == 202, replay.text
        assert replay.json() == result.json()
        status = await second.get(replay.json()["status_url"], headers=actor.headers)
        assert status.status_code == 200, status.text
    async with owner.connect() as conn:
        count = await conn.scalar(
            text("SELECT count(*) FROM processing_jobs WHERE incident_id=:id"), {"id": incident}
        )
        assert count == 1
