"""Expand committed alerts into inbox rows and deliver generic, non-sensitive notices."""

from __future__ import annotations

import asyncio
from dataclasses import dataclass, field
from typing import TYPE_CHECKING, Literal, Protocol
from uuid import UUID

from rescuevision_api.core.logging import get_logger

if TYPE_CHECKING:
    from rescuevision_api.jobs.worker import Connection, Pool

log = get_logger(__name__)
type Channel = Literal["PUSH", "SMS", "EMAIL"]


@dataclass(frozen=True, slots=True)
class Notice:
    identifier: UUID
    channel: Channel
    destination: str = field(repr=False)
    template: str


class DeliveryError(Exception):
    """Provider refused a delivery. Do not persist its raw response."""


class Sender(Protocol):
    async def send(self, notice: Notice) -> None: ...


class DevelopmentSender:
    async def send(self, notice: Notice) -> None:
        log.info(
            "development_notice", channel=notice.channel, notification_id=str(notice.identifier)
        )


class UnconfiguredSender:
    async def send(self, notice: Notice) -> None:
        msg = "No delivery provider configured"
        raise DeliveryError(msg)


@dataclass(frozen=True, slots=True)
class Providers:
    push: Sender
    sms: Sender
    email: Sender


async def expand(conn: Connection) -> int:
    """The row lock, notification fan-out and dispatch mark share a transaction."""
    async with conn.transaction():
        rows = await conn.execute("""
            WITH pending AS MATERIALIZED (
              SELECT id,payload FROM platform.outbox
              WHERE kind='PUSH' AND dispatched_at IS NULL AND available_at<=now()
              ORDER BY (payload->>'critical'='true') DESC NULLS LAST,available_at,id
              LIMIT 32 FOR UPDATE SKIP LOCKED
            ), targets AS (
              SELECT p.id,u.id AS recipient,s.incident_id,'SOS' AS kind,s.id AS sos_id,
                     NULL::uuid AS mission_id
              FROM pending p JOIN sos_alerts s ON s.id::text=p.payload->>'sos_id'
              JOIN incident_agencies ia ON ia.incident_id=s.incident_id AND ia.status='ACTIVE'
              JOIN users u ON u.agency_id=ia.agency_id
              WHERE u.role_code='COMMANDER' OR EXISTS (
                  SELECT FROM team_members member JOIN team_members leader USING(team_id)
                  WHERE member.user_id=s.user_id AND leader.user_id=u.id AND leader.is_leader
                    AND member.left_at IS NULL AND leader.left_at IS NULL)
              UNION ALL
              SELECT p.id,u.id,ia.incident_id,'INVITATION',NULL,NULL
              FROM pending p JOIN incident_agencies ia
                ON ia.incident_id::text=p.payload->>'incident_id'
                AND ia.agency_id::text=p.payload->>'invited_agency_id' AND ia.status='INVITED'
              JOIN users u ON u.agency_id=ia.agency_id AND u.role_code='COMMANDER'
              UNION ALL
              SELECT p.id,u.id,m.incident_id,'ASSIGNMENT',NULL,m.id
              FROM pending p JOIN mission_assignments a ON a.id::text=p.payload->>'assignment_id'
              JOIN missions m ON m.id=a.mission_id
              JOIN incident_agencies ia ON ia.incident_id=m.incident_id AND ia.status='ACTIVE'
                 AND ia.agency_id=m.agency_id
              JOIN users u ON u.agency_id=m.agency_id
              WHERE CASE WHEN p.payload->>'declined'='true' THEN u.role_code='COMMANDER'
                ELSE a.released_at IS NULL AND a.response<>'DECLINED' AND (
                  u.id=a.user_id OR EXISTS(SELECT FROM team_members t
                    WHERE t.team_id=a.team_id AND t.user_id=u.id AND t.left_at IS NULL)) END
            ), created AS (
              INSERT INTO notifications(user_id,incident_id,kind,title,body,severity,sos_id,
                                        mission_id,next_delivery_at)
              SELECT t.recipient,t.incident_id,t.kind::notification_kind,
                     'notifications.'||lower(t.kind)||'.title',
                     'notifications.'||lower(t.kind)||'.body',
                     CASE WHEN t.kind='SOS' THEN 5 ELSE 3 END,t.sos_id,t.mission_id,now()
              FROM targets t JOIN users u ON u.id=t.recipient
              WHERE u.status='ACTIVE' AND u.deleted_at IS NULL
                AND (t.kind='INVITATION'
                     OR platform.may_notify(t.recipient,t.incident_id,t.mission_id))
              RETURNING 1
            )
            UPDATE platform.outbox SET dispatched_at=clock_timestamp(),attempts=attempts+1
            FROM pending p WHERE platform.outbox.id=p.id
        """)
        return rows.rowcount


async def push_one(conn: Connection, sender: Sender) -> bool:
    """One short delivery attempt. Provider idempotency uses the notification ID."""
    async with conn.transaction():
        row = await (
            await conn.execute("""
            SELECT n.id,n.kind,n.delivery_attempts,
                   ARRAY(SELECT d.push_token FROM user_devices d WHERE d.user_id=u.id),
                   (n.kind='INVITATION'::notification_kind
                    OR platform.may_notify(n.user_id,n.incident_id,n.mission_id))
            FROM notifications n JOIN users u ON u.id=n.user_id
            WHERE n.delivered_at IS NULL AND n.next_delivery_at<=now()
              AND u.status='ACTIVE' AND u.deleted_at IS NULL
            ORDER BY n.severity DESC,n.next_delivery_at,n.id LIMIT 1 FOR UPDATE OF n SKIP LOCKED
        """)
        ).fetchone()
        if row is None:
            return False
        identifier, kind, attempts, tokens, allowed = row
        if not allowed:
            await conn.execute(
                "UPDATE notifications SET delivered_at=now(),next_delivery_at=NULL WHERE id=%s",
                (identifier,),
            )
            return True
        try:
            async with asyncio.timeout(5):
                for token in tokens:
                    await sender.send(Notice(identifier, "PUSH", token, kind))
        except (TimeoutError, DeliveryError, OSError):
            await conn.execute(
                """
                UPDATE notifications SET delivery_attempts=delivery_attempts+1,
                    delivery_error='provider_unavailable',
                    next_delivery_at=CASE WHEN delivery_attempts<4
                      THEN now()+make_interval(secs=>%s) END WHERE id=%s
            """,
                (2**attempts, identifier),
            )
        else:
            await conn.execute(
                """
                UPDATE notifications SET delivery_attempts=delivery_attempts+1,
                    delivered_at=CASE WHEN %s THEN now() END,next_delivery_at=NULL,
                    delivery_error=NULL WHERE id=%s
            """,
                (bool(tokens), identifier),
            )
        return True


async def contact_one(conn: Connection, providers: Providers) -> bool:
    """Resolve a recipient at dispatch time. No addresses or codes in the outbox."""
    async with conn.transaction():
        row = await (
            await conn.execute("""
            SELECT o.id,o.kind,o.payload->>'template',o.attempts,
                   CASE WHEN o.kind='SMS' THEN u.phone ELSE u.email::text END
            FROM platform.outbox o LEFT JOIN users u ON u.id::text=o.payload->>'user_id'
               AND u.status='ACTIVE' AND u.deleted_at IS NULL
            WHERE o.kind IN ('SMS','EMAIL') AND o.dispatched_at IS NULL
              AND o.available_at<=now() AND o.attempts<5
            ORDER BY o.available_at,o.id LIMIT 1 FOR UPDATE OF o SKIP LOCKED
        """)
        ).fetchone()
        if row is None:
            return False
        identifier, kind, template, attempts, address = row
        sender = providers.sms if kind == "SMS" else providers.email
        if not address or template not in {
            "ASSIGNMENT",
            "SOS",
            "INVITATION",
            "ROUTE_CHANGED",
            "CASE_UPDATE",
            "HAZARD_ALERT",
        }:
            await conn.execute(
                """
               UPDATE platform.outbox SET attempts=5,last_error='unsupported_notice' WHERE id=%s
            """,
                (identifier,),
            )
            return True
        try:
            async with asyncio.timeout(5):
                await sender.send(Notice(identifier, kind, address, template))
        except (TimeoutError, DeliveryError, OSError):
            await conn.execute(
                """
                UPDATE platform.outbox SET attempts=attempts+1,last_error='provider_unavailable',
                    available_at=now()+make_interval(secs=>%s) WHERE id=%s
            """,
                (2**attempts, identifier),
            )
        else:
            await conn.execute(
                """
                UPDATE platform.outbox SET attempts=attempts+1,last_error=NULL,
                    dispatched_at=clock_timestamp() WHERE id=%s
            """,
                (identifier,),
            )
        return True


async def deliver(pool: Pool, providers: Providers, stop: asyncio.Event) -> None:
    """Provider deadlines do not block the separate job relay."""
    while not stop.is_set():
        async with pool.connection() as conn:
            await expand(conn)
            pushed = await push_one(conn, providers.push)
            contacted = await contact_one(conn, providers)
        if not pushed and not contacted:
            try:
                await asyncio.wait_for(stop.wait(), 1)
            except TimeoutError:
                continue
