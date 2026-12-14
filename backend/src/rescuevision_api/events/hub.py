"""Wake-ups for open streams (step 2.7).

``platform.append_event`` sends ``pg_notify('incident_events', incident_id)``
at commit. One dedicated connection per API process listens and wakes the
streams of that incident. A notification is only a hint: streams always read
the rows from the table, and they read again at every heartbeat, so a missed
notification (or a listener that is down) delays an event, never loses it.
After the listener (re)connects it wakes every stream, since notifications
sent while it was down are gone.
"""

from __future__ import annotations

import asyncio
import contextlib
from collections.abc import Awaitable, Callable, Iterator
from functools import partial
from typing import Any, Final
from uuid import UUID

import asyncpg

from rescuevision_api.core.db import PrivilegedLoginError
from rescuevision_api.core.logging import get_logger

log = get_logger(__name__)

CHANNEL: Final = "incident_events"
# Seconds between reconnection attempts: doubling up to the maximum.
FIRST_RETRY_S: Final = 1.0
MAX_RETRY_S: Final = 30.0


# What connecting, listening or closing can raise when the database is down,
# restarting or refuses the login.
_DRIVER_ERRORS = (
    OSError,
    TimeoutError,
    asyncpg.PostgresError,
    asyncpg.InterfaceError,
    PrivilegedLoginError,
)


def _set(event: asyncio.Event, _conn: object) -> None:
    event.set()


class EventHub:
    """The open streams of this process, by incident, and their wake-up flags."""

    def __init__(self) -> None:
        self._waiters: dict[UUID, set[asyncio.Event]] = {}
        self._closed = False

    @property
    def closed(self) -> bool:
        return self._closed

    def __len__(self) -> int:
        return sum(len(waiters) for waiters in self._waiters.values())

    @contextlib.contextmanager
    def subscribe(self, incident_id: UUID) -> Iterator[asyncio.Event]:
        wake = asyncio.Event()
        self._waiters.setdefault(incident_id, set()).add(wake)
        try:
            yield wake
        finally:
            waiters = self._waiters.get(incident_id)
            if waiters is not None:
                waiters.discard(wake)
                if not waiters:
                    del self._waiters[incident_id]

    def wake(self, incident_id: UUID) -> None:
        for wake in self._waiters.get(incident_id, ()):
            wake.set()

    def wake_all(self) -> None:
        for waiters in self._waiters.values():
            for wake in waiters:
                wake.set()

    def close(self) -> None:
        """Shutdown: every stream ends at its next wake-up, which is now."""
        self._closed = True
        self.wake_all()


Connect = Callable[[], Awaitable[Any]]


class EventListener:
    """Keeps one ``LISTEN`` connection open, reconnecting with back-off."""

    def __init__(self, hub: EventHub, connect: Connect) -> None:
        self._hub = hub
        self._connect = connect
        self._task: asyncio.Task[None] | None = None
        self.connected = asyncio.Event()

    def start(self) -> None:
        self._task = asyncio.create_task(self._run(), name="event-listener")

    async def stop(self) -> None:
        if self._task is not None:
            task = self._task
            task.cancel()
            # Only the listener's own cancellation is expected. Preserve
            # cancellation of the caller and surface any listener failure.
            await asyncio.wait({task})
            self._task = None
            if not task.cancelled():
                task.result()

    def _notified(self, _conn: object, _pid: int, _channel: str, payload: str) -> None:
        try:
            incident_id = UUID(payload)
        except ValueError:
            log.warning("event_notification_ignored")
            return
        self._hub.wake(incident_id)

    async def _run(self) -> None:
        delay = FIRST_RETRY_S
        while True:
            conn: Any = None
            try:
                conn = await self._connect()
                lost = asyncio.Event()
                conn.add_termination_listener(partial(_set, lost))
                await conn.add_listener(CHANNEL, self._notified)
                self.connected.set()
                log.info("event_listener_connected")
                delay = FIRST_RETRY_S
                self._hub.wake_all()
                await lost.wait()
                log.warning("event_listener_lost")
            except asyncio.CancelledError:
                raise
            except _DRIVER_ERRORS as err:  # the database is down or refused us: retry
                log.warning("event_listener_down", error=type(err).__name__)
            finally:
                self.connected.clear()
                if conn is not None and not conn.is_closed():
                    await _close(conn)
            # Streams still read at every heartbeat while the listener is down.
            self._hub.wake_all()
            await asyncio.sleep(delay)
            delay = min(delay * 2, MAX_RETRY_S)


async def _close(conn: Any) -> None:
    try:
        await conn.close(timeout=2)
    except _DRIVER_ERRORS as err:
        # The connection is gone either way; the next attempt opens a new one.
        log.warning("event_listener_close_failed", error=type(err).__name__)
