"""C4 and B5. A previous mobile payload and a retained expired receipt."""

from pathlib import Path
from uuid import uuid4

import httpx
from rescuevision_api.jobs import worker
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncEngine

from tests.fixtures.database import IsolatedDatabase
from tests.fixtures.factories import Factory
from tests.fixtures.staff import STAFF_CREDENTIAL, signed_in

SOS_V1 = Path(__file__).parents[1] / "fixtures" / "offline" / "sos-v1.json"


async def test_old_sos_survives_a_new_session_and_expired_key_is_refused(
    db_client: httpx.AsyncClient, owner: AsyncEngine, factory: Factory, database: IsolatedDatabase
) -> None:
    agency = await factory.agency()
    incident = await factory.incident(lead_agency_id=agency)
    actor = await signed_in(db_client, factory, agency_id=agency, role="FIELD_RESPONDER")
    commander = await signed_in(db_client, factory, agency_id=agency, role="COMMANDER")
    root = f"/api/v1/incidents/{incident}"
    key = str(uuid4())
    request = {"Idempotency-Key": key, "Content-Type": "application/json"}
    original = await db_client.post(
        root + "/sos", content=SOS_V1.read_bytes(), headers={**actor.headers, **request}
    )
    assert original.status_code == 201, original.text
    async with owner.begin() as conn:
        await conn.execute(
            text("""
           UPDATE platform.idempotency_keys SET created_at=now()-interval '6 hours',
                 expires_at=now()+interval '6 days 18 hours' WHERE key=:key
        """),
            {"key": key},
        )
    login = await db_client.post(
        "/api/v1/auth/login",
        json={"email": actor.email, "password": STAFF_CREDENTIAL, "client_type": "MOBILE"},
    )
    assert login.status_code == 200
    headers = {**request, "Authorization": "Bearer " + login.json()["access_token"]}
    replay = await db_client.post(root + "/sos", content=SOS_V1.read_bytes(), headers=headers)
    assert replay.status_code == 201, replay.text
    assert replay.json() == original.json()
    async with (
        worker.worker_pool(database.login_url("rv_worker")) as pool,
        pool.connection() as conn,
    ):
        assert await worker.expire_receipts(conn) == 0
    first = await db_client.get(root + "/events?since=0&limit=1", headers=commander.headers)
    assert [row["type"] for row in first.json()["events"]] == ["sos.raised"]
    cursor = first.json()["next_since"]
    more = await db_client.get(root + f"/events?since={cursor}", headers=commander.headers)
    assert more.json()["events"] == []
    async with owner.begin() as conn:
        await conn.execute(
            text("""
           UPDATE platform.idempotency_keys SET created_at=now()-interval '8 days',
                  expires_at=now()-interval '1 day' WHERE key=:key
        """),
            {"key": key},
        )
    expired = await db_client.post(root + "/sos", content=SOS_V1.read_bytes(), headers=headers)
    assert expired.status_code == 409, expired.text
    assert expired.json()["code"] == "idempotency_key_expired"
    async with owner.connect() as conn:
        assert (
            await conn.scalar(
                text("SELECT count(*) FROM sos_alerts WHERE incident_id=:id"), {"id": incident}
            )
            == 1
        )
    async with (
        worker.worker_pool(database.login_url("rv_worker")) as pool,
        pool.connection() as conn,
    ):
        assert await worker.expire_receipts(conn) == 1
        assert await worker.expire_receipts(conn) == 0
