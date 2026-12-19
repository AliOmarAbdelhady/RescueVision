"""The live stream of one incident (B12, docs/BACKEND.md, "Events and live updates").

A stream holds no database connection while it waits or sends. Each round
opens a short unit of work as the user: it checks the session is still live
(``platform.session_is_live``, which does not slide the web idle window),
that the user may still see the incident, and reads the next page. A round
runs on every wake-up (at most every ``min_read_interval_s``) and at least
every heartbeat, so a revoked session, a suspension or a withdrawal ends the
stream within one heartbeat. A heartbeat is a comment plus ``id:`` with the
last cursor read, so a client that received only filtered-out events still
resumes after them.

Backpressure: every frame must be accepted by the client within
``send_timeout_s``, or the stream ends and the client reconnects with
``Last-Event-ID``. Streams are capped per user (429) and per process (503).
"""

from __future__ import annotations

import asyncio
from collections.abc import AsyncGenerator
from dataclasses import dataclass, field
from datetime import UTC, datetime
from typing import Final
from uuid import UUID

from fastapi.sse import format_sse_event
from starlette.responses import StreamingResponse
from starlette.types import Message, Receive, Scope, Send

from rescuevision_api.core.auth import Principal
from rescuevision_api.core.errors import (
    ForbiddenError,
    NotFoundError,
    RateLimitedError,
    UnavailableError,
)
from rescuevision_api.core.logging import get_logger
from rescuevision_api.core.uow import Database
from rescuevision_api.events import repository as repo
from rescuevision_api.events.hub import EventHub
from rescuevision_api.events.schemas import EventOut, ResyncOut
from rescuevision_api.events.service import STREAM_PAGE, read_page

log = get_logger(__name__)

# How long a browser waits before reconnecting (the ``retry:`` field).
RETRY_MS: Final = 3000
# Seconds a refused client should wait before asking for a stream again.
SLOT_RETRY_AFTER_S: Final = 5
STREAM_HEADERS: Final = {
    "Cache-Control": "no-store",
    # Tells a buffering proxy (nginx-style) to pass frames through at once (B14).
    "X-Accel-Buffering": "no",
}


@dataclass
class StreamSlots:
    """Open streams per user and per process (B6: 5 and 200 by default)."""

    per_user: int
    total: int
    _by_user: dict[UUID, int] = field(default_factory=dict)
    _open: int = 0

    @property
    def open(self) -> int:
        return self._open

    def acquire(self, user_id: UUID) -> Slot:
        if self._open >= self.total:
            raise UnavailableError("streams_full", headers={"Retry-After": str(SLOT_RETRY_AFTER_S)})
        if self._by_user.get(user_id, 0) >= self.per_user:
            raise RateLimitedError(SLOT_RETRY_AFTER_S, "too_many_streams")
        self._by_user[user_id] = self._by_user.get(user_id, 0) + 1
        self._open += 1
        return Slot(self, user_id)

    def give_back(self, user_id: UUID) -> None:
        """Called once per slot, by ``Slot.release``."""
        self._open -= 1
        left = self._by_user[user_id] - 1
        if left:
            self._by_user[user_id] = left
        else:
            del self._by_user[user_id]


@dataclass
class Slot:
    slots: StreamSlots
    user_id: UUID
    released: bool = False

    def release(self) -> None:
        if not self.released:
            self.released = True
            self.slots.give_back(self.user_id)


@dataclass(frozen=True, slots=True)
class StreamConfig:
    heartbeat_s: float
    send_timeout_s: float
    min_read_interval_s: float


class SlowClientError(Exception):
    """The client did not accept a frame in time."""


class EventStreamResponse(StreamingResponse):
    """A stream that holds a slot until it ends and drops a client that
    stops reading (B12: bounded buffers)."""

    media_type = "text/event-stream"

    def __init__(self, frames: AsyncGenerator[bytes], *, slot: Slot, send_timeout_s: float) -> None:
        super().__init__(frames, headers=STREAM_HEADERS)
        self._frames = frames
        self._slot = slot
        self._send_timeout_s = send_timeout_s

    async def stream_response(self, send: Send) -> None:
        async def bounded(message: Message) -> None:
            try:
                await asyncio.wait_for(send(message), self._send_timeout_s)
            except TimeoutError as err:
                raise SlowClientError from err

        await super().stream_response(bounded)

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        try:
            await super().__call__(scope, receive, send)
        except SlowClientError:
            log.info("event_stream_slow_client")
        finally:
            self._slot.release()
            await self._frames.aclose()


EVENTS_STATE_KEY: Final = "events"


@dataclass(frozen=True, slots=True)
class LiveServices:
    """What the event route needs, built once at startup and kept on ``app.state``."""

    db: Database
    hub: EventHub
    slots: StreamSlots
    config: StreamConfig


def _event_frame(event: EventOut) -> bytes:
    return format_sse_event(data_str=event.model_dump_json(), event=event.type, id=str(event.id))


def _resync_frame(incident_id: UUID, next_since: int) -> bytes:
    # The id moves the browser's Last-Event-ID to next_since, so its automatic
    # reconnection continues from there once the client has reloaded.
    frame = ResyncOut(incident_id=incident_id, next_since=next_since)
    return format_sse_event(data_str=frame.model_dump_json(), event=frame.type, id=str(next_since))


def heartbeat_frame(cursor: int) -> bytes:
    return format_sse_event(comment="heartbeat", id=str(cursor))


async def frames(
    live: LiveServices, principal: Principal, incident_id: UUID, cursor: int
) -> AsyncGenerator[bytes]:
    """The frames of one stream, starting after ``cursor``."""
    db, hub, config = live.db, live.hub, live.config
    loop = asyncio.get_running_loop()
    opened = datetime.now(UTC)
    yield format_sse_event(comment="open", id=str(cursor), retry=RETRY_MS)
    last_sent = loop.time()
    with hub.subscribe(incident_id) as wake:
        while not hub.closed:
            wake.clear()
            async with db.as_user(principal.user_id) as session:
                if not await repo.session_is_live(session, principal.session_id):
                    log.info("event_stream_closed", reason="session")
                    return
                try:
                    page = await read_page(session, principal, incident_id, cursor, STREAM_PAGE)
                except (NotFoundError, ForbiddenError):
                    log.info("event_stream_closed", reason="membership")
                    return
            if page.resync_required:
                yield _resync_frame(incident_id, page.next_since)
                return
            live_times = [e.occurred_at for e in page.events if e.occurred_at >= opened]
            if live_times:
                lag = (datetime.now(UTC) - min(live_times)).total_seconds()
                log.info("sse_delivery", lag_ms=max(0, round(lag * 1000)))
            for event in page.events:
                yield _event_frame(event)
                last_sent = loop.time()
            cursor = page.next_since
            if len(page.events) == STREAM_PAGE:
                continue  # more are waiting
            if loop.time() - last_sent >= config.heartbeat_s:
                yield heartbeat_frame(cursor)
                last_sent = loop.time()
            wait = max(0.0, config.heartbeat_s - (loop.time() - last_sent))
            try:
                await asyncio.wait_for(wake.wait(), wait)
            except TimeoutError:
                continue  # the heartbeat round: check again, then send it
            await asyncio.sleep(config.min_read_interval_s)
