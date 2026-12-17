"""SQL of the event log (MIG-01, MIG-19). Every read runs in the user's own
unit of work, so RLS keeps the incidents and the audiences the user may see."""

from __future__ import annotations

import json
from dataclasses import dataclass
from typing import cast
from uuid import UUID

from pydantic import TypeAdapter
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from rescuevision_api.events.schemas import AudienceEntry, EventOut, NewEvent

_APPEND = text(
    "SELECT platform.append_event(:incident, :type, CAST(:version AS bigint),"
    " CAST(:audience AS jsonb), CAST(:payload AS jsonb), :correlation,"
    " CAST(:expires AS timestamptz))"
)
_HEAD = text(
    "SELECT last_seq, min_retained_seq FROM platform.incident_event_counters"
    " WHERE incident_id = :incident"
)
# Rows above the head read just before are not returned, so the next cursor
# never jumps past an event that was still being committed. Expired events
# (positions after 24 hours, OD-20) are not delivered even before retention
# deletes them.
_PAGE = text(
    "SELECT seq, type, schema_version, occurred_at, correlation_id, payload"
    " FROM platform.incident_events"
    " WHERE incident_id = :incident AND seq > :after AND seq <= :head"
    "  AND (expires_at IS NULL OR expires_at > now())"
    " ORDER BY seq LIMIT :limit"
)
_SESSION_IS_LIVE = text("SELECT platform.session_is_live(:session)")

_AUDIENCE: TypeAdapter[tuple[AudienceEntry, ...]] = TypeAdapter(tuple[AudienceEntry, ...])


@dataclass(frozen=True, slots=True)
class Head:
    last_seq: int
    min_retained_seq: int


async def append(session: AsyncSession, event: NewEvent) -> int:
    seq = (
        await session.execute(
            _APPEND,
            {
                "incident": event.incident_id,
                "type": event.payload.event_type,
                "version": event.payload.schema_version,
                "audience": _AUDIENCE.dump_json(event.audience).decode(),
                "payload": event.payload.model_dump_json(),
                "correlation": event.correlation_id,
                "expires": event.expires_at,
            },
        )
    ).scalar_one()
    return cast("int", seq)


async def head(session: AsyncSession, incident_id: UUID) -> Head:
    """The incident's last cursor and lowest retained one; (0, 0) before any event."""
    row = (await session.execute(_HEAD, {"incident": incident_id})).one_or_none()
    if row is None:
        return Head(0, 0)
    return Head(int(row.last_seq), int(row.min_retained_seq))


async def page(
    session: AsyncSession, incident_id: UUID, after: int, up_to: int, limit: int
) -> list[EventOut]:
    rows = (
        await session.execute(
            _PAGE, {"incident": incident_id, "after": after, "head": up_to, "limit": limit}
        )
    ).all()
    return [
        EventOut(
            id=row.seq,
            schema_version=row.schema_version,
            incident_id=incident_id,
            type=row.type,
            occurred_at=row.occurred_at,
            correlation_id=row.correlation_id,
            payload=row.payload if isinstance(row.payload, dict) else json.loads(row.payload),
        )
        for row in rows
    ]


async def session_is_live(session: AsyncSession, session_id: UUID) -> bool:
    live = (await session.execute(_SESSION_IS_LIVE, {"session": session_id})).scalar_one()
    return live is True
