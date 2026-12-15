"""Notification fan-out, retry and device privacy with the real worker role."""

from uuid import uuid4

from rescuevision_api.jobs import delivery, worker
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncEngine

from tests.fixtures.database import IsolatedDatabase
from tests.fixtures.factories import Factory


class FakeSender:
    def __init__(self) -> None:
        self.delivered: list[delivery.Notice] = []

    async def send(self, notice: delivery.Notice) -> None:
        self.delivered.append(notice)


async def test_sos_fanout_retries_without_duplicate_inbox_rows(
    factory: Factory, database: IsolatedDatabase, owner: AsyncEngine
) -> None:
    agency = await factory.agency()
    other = await factory.agency()
    commander = await factory.user(agency_id=agency, role="COMMANDER")
    await factory.user(agency_id=other, role="COMMANDER")
    responder = await factory.user(agency_id=agency)
    leader = await factory.user(agency_id=agency)
    team = await factory.team(agency_id=agency, members=(responder, leader))
    incident = await factory.incident(lead_agency_id=agency)
    token = str(uuid4())
    async with owner.begin() as conn:
        await conn.execute(
            text("UPDATE team_members SET is_leader=true WHERE team_id=:team AND user_id=:leader"),
            {"team": team, "leader": leader},
        )
        await conn.execute(
            text("""
          INSERT INTO user_devices(user_id,platform,push_token) VALUES (:id,'IOS',:token)
        """),
            {"id": commander, "token": token},
        )
        await conn.execute(
            text("""
          WITH s AS (
            INSERT INTO sos_alerts(incident_id,user_id,location)
            VALUES (:incident,:responder,ST_SetSRID(ST_MakePoint(31,30),4326)) RETURNING id)
          INSERT INTO platform.outbox(kind,payload)
          SELECT 'PUSH',jsonb_build_object('sos_id',id,'critical',true) FROM s
        """),
            {"incident": incident, "responder": responder},
        )
    fake = FakeSender()
    async with (
        worker.worker_pool(database.login_url("rv_worker")) as pool,
        pool.connection() as conn,
    ):
        assert await delivery.expand(conn) == 1
        assert await delivery.expand(conn) == 0
        rows = await (await conn.execute("SELECT user_id,kind FROM notifications")).fetchall()
        assert set(rows) == {(commander, "SOS"), (leader, "SOS")}
        for _ in range(2):
            assert await delivery.push_one(conn, delivery.UnconfiguredSender())
        assert not await delivery.push_one(conn, fake)
        retry = await conn.execute(
            """
            SELECT delivery_attempts,next_delivery_at IS NOT NULL,delivery_error
            FROM notifications WHERE user_id=%s
            """,
            (commander,),
        )
        assert await retry.fetchone() == (1, True, "provider_unavailable")
        await conn.execute(
            "UPDATE notifications SET next_delivery_at=now() WHERE delivery_error IS NOT NULL"
        )
        assert await delivery.push_one(conn, fake)
        assert not await delivery.push_one(conn, fake)
        (notice,) = fake.delivered
        assert notice.destination == token
        assert token not in repr(notice)
        assert notice.template == "SOS"


async def test_contact_retry_uses_current_address_and_keeps_secrets_out_of_payload(
    factory: Factory, database: IsolatedDatabase, owner: AsyncEngine
) -> None:
    user = await factory.user(agency_id=await factory.agency())
    async with owner.begin() as conn:
        await conn.execute(
            text("""
            INSERT INTO platform.outbox(kind,payload)
            VALUES ('EMAIL',jsonb_build_object('user_id',CAST(:id AS uuid),'template','ASSIGNMENT'))
        """),
            {"id": user},
        )
    fake = FakeSender()
    disabled = delivery.UnconfiguredSender()
    async with (
        worker.worker_pool(database.login_url("rv_worker")) as pool,
        pool.connection() as conn,
    ):
        assert await delivery.contact_one(conn, delivery.Providers(fake, fake, disabled))
        await conn.execute("UPDATE platform.outbox SET available_at=now()")
        assert await delivery.contact_one(conn, delivery.Providers(fake, fake, fake))
        assert not await delivery.contact_one(conn, delivery.Providers(fake, fake, fake))
    (notice,) = fake.delivered
    assert notice.destination == await factory.email_of(user)
    assert notice.destination not in repr(notice)
