"""The parts of step 2.7 that need no database: the Accept rule, cursors,
stream slots, the resync rule, payload classes, the hub and the listener."""

from __future__ import annotations

import asyncio
from typing import Any, ClassVar
from uuid import UUID, uuid4

import pytest
from pydantic import ValidationError
from rescuevision_api.core.errors import InvalidInputError, RateLimitedError, UnavailableError
from rescuevision_api.events import hub as hub_module
from rescuevision_api.events.hub import CHANNEL, EventHub, EventListener
from rescuevision_api.events.repository import Head
from rescuevision_api.events.router import _last_event_id, wants_stream
from rescuevision_api.events.schemas import (
    MAX_SEQ,
    EventPayload,
    NewEvent,
    ToEveryone,
    ToPermission,
    ToUsers,
)
from rescuevision_api.events.service import needs_resync
from rescuevision_api.events.stream import StreamSlots, heartbeat_frame


@pytest.mark.parametrize(
    ("accept", "expected"),
    [
        ("text/event-stream", True),
        ("Text/Event-Stream", True),
        ("application/json, text/event-stream;q=0.5", True),
        ("text/event-stream; charset=utf-8", True),
        ("text/event-stream;q=0", False),
        ("text/event-stream; q=0.0", False),
        ("text/event-stream;q=bad", True),
        ("application/json", False),
        ("*/*", False),
        ("text/*", False),
        ("", False),
        (None, False),
    ],
)
def test_only_an_explicit_event_stream_accept_opens_a_stream(
    accept: str | None, expected: bool
) -> None:
    assert wants_stream(accept) is expected


@pytest.mark.parametrize("value", ["0", "1", "42", str(MAX_SEQ)])
def test_a_last_event_id_is_a_cursor_we_could_have_sent(value: str) -> None:
    assert _last_event_id(value) == int(value)


@pytest.mark.parametrize(
    "value", ["", " 1", "1 ", "-1", "+1", "1.0", "0x1", "١", str(MAX_SEQ + 1), "9" * 20]
)
def test_any_other_last_event_id_is_an_invalid_cursor(value: str) -> None:
    with pytest.raises(InvalidInputError) as caught:
        _last_event_id(value)
    assert caught.value.problem_code == "invalid_cursor"


def test_no_last_event_id_is_no_cursor() -> None:
    assert _last_event_id(None) is None


@pytest.mark.parametrize(
    ("after", "last", "min_retained", "expected"),
    [
        (0, 0, 0, False),  # an empty log
        (0, 5, 0, False),
        (0, 5, 1, False),  # nothing deleted yet
        (2, 5, 4, True),  # event 3 is gone
        (3, 5, 4, False),  # everything after 3 is kept
        (5, 5, 6, False),  # all deleted, and the client saw them all
        (4, 5, 6, True),
        (6, 5, 0, True),  # a cursor from the future
    ],
)
def test_resync_is_needed_exactly_when_an_event_after_the_cursor_is_gone(
    after: int, last: int, min_retained: int, expected: bool
) -> None:
    assert needs_resync(after, Head(last, min_retained)) is expected


def test_stream_slots_count_per_user_and_in_total() -> None:
    slots = StreamSlots(per_user=2, total=3)
    one, two = uuid4(), uuid4()
    first = slots.acquire(one)
    slots.acquire(one)
    with pytest.raises(RateLimitedError) as per_user:
        slots.acquire(one)
    assert per_user.value.problem_code == "too_many_streams"
    assert per_user.value.headers == {"Retry-After": "5"}
    slots.acquire(two)
    with pytest.raises(UnavailableError) as full:
        slots.acquire(two)
    assert full.value.problem_code == "streams_full"
    assert full.value.headers == {"Retry-After": "5"}
    first.release()
    first.release()  # a second release gives nothing back
    assert slots.open == 2
    slots.acquire(two)
    with pytest.raises(UnavailableError):
        slots.acquire(one)


def test_a_heartbeat_is_a_comment_that_sets_the_cursor() -> None:
    assert heartbeat_frame(42) == b": heartbeat\nid: 42\n\n"


def test_a_payload_class_must_name_a_valid_event_type() -> None:
    with pytest.raises(TypeError, match="event_type"):

        class Nameless(EventPayload):
            n: int

    with pytest.raises(TypeError, match="event_type"):

        class BadName(EventPayload):
            event_type: ClassVar[str] = "Alert.Raised"

    with pytest.raises(TypeError, match="schema_version"):

        class TooNew(EventPayload):
            event_type: ClassVar[str] = "test.too_new"
            schema_version: ClassVar[int] = 101


def test_a_payload_refuses_unknown_fields() -> None:
    class Probe(EventPayload):
        event_type: ClassVar[str] = "test.probe"
        alert_id: UUID

    with pytest.raises(ValidationError):
        Probe.model_validate({"alert_id": str(uuid4()), "name": "Someone"})


@pytest.mark.parametrize(
    "audience",
    [
        (),
        tuple(ToEveryone() for _ in range(17)),
    ],
)
def test_an_event_needs_one_to_sixteen_audience_entries(audience: tuple[Any, ...]) -> None:
    class Probe(EventPayload):
        event_type: ClassVar[str] = "test.probe"

    with pytest.raises(ValidationError):
        NewEvent(incident_id=uuid4(), payload=Probe(), audience=audience, correlation_id=uuid4())


def test_audience_entries_have_the_database_shapes() -> None:
    with pytest.raises(ValidationError):
        ToUsers(users=())
    with pytest.raises(ValidationError):
        ToUsers(users=tuple(uuid4() for _ in range(201)))
    with pytest.raises(ValidationError):
        ToPermission(permission="sos")
    assert ToPermission(permission="sos.respond").model_dump() == {"permission": "sos.respond"}


# --- the hub and the listener ---


async def test_the_hub_wakes_only_the_streams_of_that_incident() -> None:
    hub = EventHub()
    a, b = uuid4(), uuid4()
    with hub.subscribe(a) as wake_a, hub.subscribe(b) as wake_b:
        assert len(hub) == 2
        hub.wake(a)
        assert (wake_a.is_set(), wake_b.is_set()) == (True, False)
        hub.wake_all()
        assert wake_b.is_set()
        hub.wake(uuid4())  # nobody listens: nothing happens
    assert len(hub) == 0
    hub.close()
    assert hub.closed


async def test_closing_the_hub_wakes_every_stream() -> None:
    hub = EventHub()
    with hub.subscribe(uuid4()) as wake:
        hub.close()
        assert wake.is_set()


class FakeConnection:
    def __init__(self) -> None:
        self.listeners: dict[str, Any] = {}
        self.on_lost: Any = None
        self.closed = False

    def add_termination_listener(self, callback: Any) -> None:
        self.on_lost = callback

    async def add_listener(self, channel: str, callback: Any) -> None:
        self.listeners[channel] = callback

    def is_closed(self) -> bool:
        return self.closed

    async def close(self, **options: float) -> None:
        assert set(options) <= {"timeout"}
        self.closed = True

    def notify(self, payload: str) -> None:
        self.listeners[CHANNEL](self, 1, CHANNEL, payload)

    def lose(self) -> None:
        self.on_lost(self)


async def test_the_listener_wakes_streams_and_reconnects_after_a_loss(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(hub_module, "FIRST_RETRY_S", 0.0)
    hub = EventHub()
    connections: list[FakeConnection] = []
    attempts = 0
    reconnected = asyncio.Event()

    async def connect() -> FakeConnection:
        nonlocal attempts
        attempts += 1
        if attempts == 2:
            msg = "the database is restarting"
            raise OSError(msg)
        connection = FakeConnection()
        connections.append(connection)
        if len(connections) == 2:
            reconnected.set()
        return connection

    listener = EventListener(hub, connect)
    incident = uuid4()
    with hub.subscribe(incident) as wake:
        listener.start()
        await asyncio.wait_for(listener.connected.wait(), 2)
        assert wake.is_set()  # woken on connecting: notifications may have been missed
        wake.clear()
        connections[0].notify("not-a-uuid")
        assert not wake.is_set()
        connections[0].notify(str(incident))
        assert wake.is_set()
        wake.clear()
        connections[0].lose()
        await asyncio.wait_for(wake.wait(), 2)  # woken when the connection is lost
        await asyncio.wait_for(reconnected.wait(), 2)
        await asyncio.wait_for(listener.connected.wait(), 2)
        assert attempts == 3
        assert connections[0].closed
        await listener.stop()
        assert connections[1].closed
        assert not listener.connected.is_set()


async def test_connection_loss_wakes_streams_before_the_next_connection(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    hub = EventHub()
    connection = FakeConnection()
    monkeypatch.setattr(hub_module, "FIRST_RETRY_S", 60.0)

    async def connect() -> FakeConnection:
        return connection

    listener = EventListener(hub, connect)
    with hub.subscribe(uuid4()) as wake:
        listener.start()
        try:
            await asyncio.wait_for(listener.connected.wait(), 2)
            wake.clear()
            connection.lose()
            await asyncio.wait_for(wake.wait(), 2)
            assert not listener.connected.is_set()
        finally:
            await listener.stop()
