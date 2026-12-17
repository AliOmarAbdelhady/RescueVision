"""Appending events and reading them back (step 2.7, docs/BACKEND.md, "Events and live updates").

``append`` is what every domain service calls, inside its own unit of work, as
the last statement before commit (the counter row stays locked until then).
``read_page`` is the one read used by the JSON catch-up and by the stream, so
both filter exactly alike: RLS limits the incidents and the audiences.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Final
from uuid import UUID

from sqlalchemy.ext.asyncio import AsyncSession

from rescuevision_api.core import access
from rescuevision_api.core.auth import Principal
from rescuevision_api.events import repository as repo
from rescuevision_api.events.schemas import EventOut, NewEvent

# The stream reads in pages of this size (B12).
STREAM_PAGE: Final = 100


@dataclass(frozen=True, slots=True)
class Page:
    events: list[EventOut]
    next_since: int
    resync_required: bool


async def append(session: AsyncSession, event: NewEvent) -> int:
    """Append one event for the signed-in user of ``session``; returns its cursor.

    The database refuses a user whose agency does not actively take part in a
    live incident (42501), an invalid audience and an oversized payload.
    """
    return await repo.append(session, event)


def needs_resync(after: int, head: repo.Head) -> bool:
    """Events after ``after`` are no longer all retained, or the cursor is
    from the future (another database, or a forged value)."""
    return after + 1 < head.min_retained_seq or after > head.last_seq


async def read_page(
    session: AsyncSession, principal: Principal, incident_id: UUID, after: int, limit: int
) -> Page:
    """The events after ``after`` that the user may receive, at most ``limit``.

    404 when the user may not see the incident. ``next_since`` moves past the
    events the user may not receive, so a later read does not scan them again.
    """
    await access.incident_member(session, principal, incident_id)
    head = await repo.head(session, incident_id)
    if needs_resync(after, head):
        return Page([], head.last_seq, resync_required=True)
    events = await repo.page(session, incident_id, after, head.last_seq, limit)
    next_since = events[-1].id if len(events) == limit else head.last_seq
    return Page(events, next_since, resync_required=False)


async def start_cursor(session: AsyncSession, principal: Principal, incident_id: UUID) -> int:
    """Where a stream opened without a cursor starts: the incident's head (404
    when the user may not see the incident)."""
    await access.incident_member(session, principal, incident_id)
    return (await repo.head(session, incident_id)).last_seq
