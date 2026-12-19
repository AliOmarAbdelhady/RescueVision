"""OD-35 retention purge verified by moving the clock (D6)."""

from datetime import UTC, datetime, timedelta
from uuid import UUID

from rescuevision_api.jobs import worker
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncEngine

from tests.fixtures.database import IsolatedDatabase
from tests.fixtures.factories import Factory


async def test_retention_purge_respects_boundaries_and_keeps_audit_log(
    database: IsolatedDatabase, owner: AsyncEngine, factory: Factory
) -> None:
    agency = await factory.agency()
    responder = await factory.user(agency_id=agency, role="FIELD_RESPONDER")
    now = datetime.now(UTC)
    async with owner.begin() as conn:
        incident: UUID = (
            await conn.execute(
                text("""
                INSERT INTO incidents(
                    code,name,disaster_type,severity,lead_agency_id,area,
                    status,started_at,closed_at
                ) VALUES (
                    'RET-JOB-1','Closed Incident','FLOOD',2,:agency,
                    ST_Multi(ST_MakeEnvelope(31.20,30.00,31.22,30.02,4326)),
                    'CLOSED',:started,:closed
                ) RETURNING id
            """),
                {
                    "agency": agency,
                    "started": now - timedelta(days=2),
                    "closed": now - timedelta(days=1),
                },
            )
        ).scalar_one()
        await conn.execute(
            text("""
            INSERT INTO responder_positions(user_id,incident_id,recorded_at,geom,accuracy_m)
            VALUES (:user,:inc,:ts,ST_SetSRID(ST_MakePoint(31.21,30.01),4326),5)
        """),
            {"user": responder, "inc": incident, "ts": now - timedelta(days=1)},
        )
        cit: UUID = (
            await conn.execute(
                text("INSERT INTO citizens(phone) VALUES ('+201000009911') RETURNING id")
            )
        ).scalar_one()
        req: UUID = (
            await conn.execute(
                text("""
                INSERT INTO citizen_requests(citizen_id,incident_id,request_type,location)
                VALUES (:cit,:inc,'TRAPPED',ST_SetSRID(ST_MakePoint(31.21,30.01),4326))
                RETURNING id
            """),
                {"cit": cit, "inc": incident},
            )
        ).scalar_one()
        key = f"incidents/{incident}/media/retention-photo.jpg"
        mf: UUID = (
            await conn.execute(
                text("""
                INSERT INTO media_files(storage_key,mime_type,sha256,uploaded_by_citizen)
                VALUES (:key,'image/jpeg',repeat('f',64),:cit) RETURNING id
            """),
                {"key": key, "cit": cit},
            )
        ).scalar_one()
        await conn.execute(
            text("INSERT INTO citizen_request_media(request_id,media_id) VALUES (:req,:mf)"),
            {"req": req, "mf": mf},
        )
        audit_before = int(
            (await conn.execute(text("SELECT count(*) FROM audit_log"))).scalar_one()
        )

    async with (
        worker.worker_pool(database.login_url("rv_worker")) as pool,
        pool.connection() as conn,
    ):
        row = await (
            await conn.execute(
                "SELECT platform.purge_expired_data(%s)", (now + timedelta(days=10),)
            )
        ).fetchone()
        assert row is not None
        assert row[0]["positions"] == 0
        assert row[0]["citizen_requests"] == 0

        row = await (
            await conn.execute(
                "SELECT platform.purge_expired_data(%s)", (now + timedelta(days=35),)
            )
        ).fetchone()
        assert row is not None
        assert row[0]["positions"] >= 1
        assert row[0]["citizen_requests"] == 0

        row = await (
            await conn.execute(
                "SELECT platform.purge_expired_data(%s)", (now + timedelta(days=95),)
            )
        ).fetchone()
        assert row is not None
        assert row[0]["citizen_requests"] >= 1
        assert row[0]["media_queued"] >= 1

    async with owner.connect() as conn:
        queued = await conn.scalar(
            text("SELECT count(*) FROM platform.deleted_objects WHERE key=:k"), {"k": key}
        )
        assert queued == 1
        audit_after = int((await conn.execute(text("SELECT count(*) FROM audit_log"))).scalar_one())
        assert audit_after >= audit_before
