"""EV-01: ``GET /incidents/{incident_id}/events`` (step 2.7).

See docs/BACKEND.md, "Events and live updates".

One route, two answers: ``?since=`` gives the JSON catch-up whatever the
``Accept`` header says; otherwise ``Accept: text/event-stream`` opens the live
stream, resuming after ``Last-Event-ID`` (or ``?after=``), or at the head when
neither is sent; anything else is 406.
"""

from __future__ import annotations

import re
from typing import Annotated, Any, Final, cast
from uuid import UUID

from fastapi import APIRouter, Depends, Header, Query, Request, Response
from fastapi.responses import JSONResponse
from pydantic import BaseModel, ConfigDict, Field

from rescuevision_api.core.auth import Principal, current_principal
from rescuevision_api.core.errors import InvalidInputError, NotAcceptableError
from rescuevision_api.core.ratelimit import LimitedRoute, limited
from rescuevision_api.events.schemas import MAX_SEQ, CatchUpOut
from rescuevision_api.events.service import read_page, start_cursor
from rescuevision_api.events.stream import (
    EVENTS_STATE_KEY,
    EventStreamResponse,
    LiveServices,
    frames,
)

router = APIRouter(tags=["events"], route_class=LimitedRoute)

CurrentUser = Annotated[Principal, Depends(current_principal)]
EVENT_STREAM: Final = "text/event-stream"
# A Last-Event-ID is a cursor we sent: digits only, within bigint.
_DIGITS: Final = re.compile(r"[0-9]{1,19}")

_RESPONSES: dict[int | str, dict[str, Any]] = {
    200: {
        "content": {EVENT_STREAM: {"schema": {"type": "string"}}},
        "description": "Missed events as JSON (with ?since=), or a live event stream.",
    },
}


class EventsQuery(BaseModel):
    """``since`` asks for JSON; ``after`` is the stream's cursor when no
    ``Last-Event-ID`` is sent; ``limit`` applies to the JSON page."""

    model_config = ConfigDict(extra="forbid")

    since: int | None = Field(default=None, ge=0, le=MAX_SEQ)
    after: int | None = Field(default=None, ge=0, le=MAX_SEQ)
    limit: int = Field(default=25, ge=1, le=100)


def live_services(request: Request) -> LiveServices:
    return cast("LiveServices", getattr(request.app.state, EVENTS_STATE_KEY))


def wants_stream(accept: str | None) -> bool:
    """Whether the Accept header names text/event-stream (with a non-zero q)."""
    for item in (accept or "").split(","):
        media, *params = (part.strip() for part in item.split(";"))
        if media.lower() != EVENT_STREAM:
            continue
        refused = any(
            name.strip().lower() == "q" and _is_zero(value)
            for name, _, value in (param.partition("=") for param in params)
        )
        if not refused:
            return True
    return False


def _is_zero(value: str) -> bool:
    try:
        return float(value) == 0
    except ValueError:
        return False


def _last_event_id(value: str | None) -> int | None:
    if value is None:
        return None
    if _DIGITS.fullmatch(value) is None or int(value) > MAX_SEQ:
        raise InvalidInputError("invalid_cursor")
    return int(value)


@router.get(
    "/incidents/{incident_id}/events",
    response_model=CatchUpOut,
    responses=_RESPONSES,
    dependencies=limited("read"),
)
async def incident_events(
    incident_id: UUID,
    request: Request,
    principal: CurrentUser,
    query: Annotated[EventsQuery, Query()],
    last_event_id: Annotated[str | None, Header(max_length=32)] = None,
) -> Response:
    services = live_services(request)
    since, after, limit = query.since, query.after, query.limit
    if since is not None:
        if after is not None:
            raise InvalidInputError
        async with services.db.as_user(principal.user_id) as session:
            page = await read_page(session, principal, incident_id, since, limit)
        out = CatchUpOut(
            events=page.events, next_since=page.next_since, resync_required=page.resync_required
        )
        return JSONResponse(out.model_dump(mode="json"))
    if not wants_stream(request.headers.get("accept")):
        raise NotAcceptableError
    # The header wins over ?after=: it is what a browser resends on reconnecting.
    cursor = _last_event_id(last_event_id)
    if cursor is None:
        cursor = after
    async with services.db.as_user(principal.user_id) as session:
        head = await start_cursor(session, principal, incident_id)
    slot = services.slots.acquire(principal.user_id)
    return EventStreamResponse(
        frames(services, principal, incident_id, head if cursor is None else cursor),
        slot=slot,
        send_timeout_s=services.config.send_timeout_s,
    )
