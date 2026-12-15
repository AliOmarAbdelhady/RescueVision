"""EV-01: the event log through the API (step 2.7, B12, C2, docs/BACKEND.md, "Events and live updates").

JSON catch-up runs through httpx. The stream runs through an ASGI driver that
hands over each frame as it is sent (tests/fixtures/sse.py), with short
heartbeats, so closing on a withdrawal or a revoked session is measured in
fractions of a second. Events are arranged through the owner's
``append_event_system`` unless the test is about ``events.append`` itself.
"""

from __future__ import annotations

import asyncio
import json
import socket
from collections.abc import AsyncIterator, Awaitable, Callable
from contextlib import AbstractAsyncContextManager, asynccontextmanager
from dataclasses import dataclass
from functools import partial
from typing import ClassVar
from uuid import UUID, uuid4

import httpx
import pytest
import uvicorn
from asgi_lifespan import LifespanManager
from fastapi import FastAPI
from rescuevision_api.core.db import Engines, ping_all
from rescuevision_api.core.uow import Database
from rescuevision_api.events import repository as event_repository
from rescuevision_api.events.hub import EventListener
from rescuevision_api.events.schemas import EventPayload, NewEvent, ToAgency, ToEveryone
from rescuevision_api.events.service import append
from rescuevision_api.events.stream import EVENTS_STATE_KEY, LiveServices
from rescuevision_api.main import Replacements
from sqlalchemy import text
from sqlalchemy.exc import DBAPIError
from sqlalchemy.ext.asyncio import AsyncEngine, AsyncSession
from starlette.types import ASGIApp, Message

from tests.fixtures.app import build_app, ok_probe
from tests.fixtures.database import IsolatedDatabase
from tests.fixtures.factories import Factory
from tests.fixtures.sse import Frame, OpenStream, Send, open_stream
from tests.fixtures.staff import SignedIn, signed_in

EVERYONE = [{"all": True}]
MakeLive = Callable[..., AbstractAsyncContextManager["Live"]]
STREAM = {"Accept": "text/event-stream"}


class Ping(EventPayload):
    event_type: ClassVar[str] = "test.ping"
    n: int


@dataclass
class Live:
    app: ASGIApp
    fastapi: FastAPI
    http: httpx.AsyncClient

    @property
    def services(self) -> LiveServices:
        services: LiveServices = getattr(self.fastapi.state, EVENTS_STATE_KEY)
        return services

    @property
    def listener(self) -> EventListener:
        listener: EventListener = self.fastapi.state.event_listener
        return listener


@dataclass(frozen=True)
class World:
    incident: UUID
    member_agency: UUID
    member: SignedIn

    def path(self) -> str:
        return f"/api/v1/incidents/{self.incident}/events"


@pytest.fixture
def make_live(database: IsolatedDatabase, engines: Engines, fakes: Replacements) -> MakeLive:
    @asynccontextmanager
    async def build(**overrides: object) -> AsyncIterator[Live]:
        values: dict[str, object] = {
            "sse_heartbeat_s": 0.3,
            "sse_send_timeout_s": 0.5,
            "sse_min_read_interval_s": 0.0,
        }
        values.update(overrides)
        settings = database.settings().model_copy(update=values)
        app = build_app(
            settings,
            {
                "database": partial(ping_all, (engines.app, engines.citizen), 10),
                "storage": ok_probe,
            },
            fakes=fakes,
        )
        async with (
            LifespanManager(app) as manager,
            httpx.AsyncClient(
                transport=httpx.ASGITransport(app=manager.app), base_url="https://test"
            ) as http,
        ):
            live = Live(manager.app, app, http)
            await asyncio.wait_for(live.listener.connected.wait(), 10)
            yield live

    return build


@pytest.fixture
async def live(make_live: MakeLive) -> AsyncIterator[Live]:
    async with make_live() as built:
        yield built


async def _world(live: Live, factory: Factory) -> World:
    lead = await factory.agency()
    member_agency = await factory.agency()
    incident = await factory.incident(lead_agency_id=lead)
    await factory.join(incident, member_agency, status="ACTIVE")
    member = await signed_in(live.http, factory, agency_id=member_agency, role="FIELD_RESPONDER")
    return World(incident, member_agency, member)


async def _put(
    owner: AsyncEngine,
    incident: UUID,
    *,
    audience: list[dict[str, object]] | None = None,
    n: int = 0,
    expired: bool = False,
) -> int:
    async with owner.begin() as conn:
        seq = (
            await conn.execute(
                text(
                    "SELECT platform.append_event_system(:i, 'test.ping', 1, CAST(:a AS jsonb),"
                    " CAST(:p AS jsonb), :c, NULL,"
                    " CASE WHEN :expired THEN now() + interval '1 millisecond' END)"
                ),
                {
                    "i": incident,
                    "a": json.dumps(audience or EVERYONE),
                    "p": json.dumps({"n": n}),
                    "c": uuid4(),
                    "expired": expired,
                },
            )
        ).scalar_one()
    return int(seq)


async def _catch_up(
    live: Live, world: World, since: int, *, limit: int = 25, headers: dict[str, str] | None = None
) -> httpx.Response:
    return await live.http.get(
        world.path(),
        params={"since": since, "limit": limit},
        headers={**world.member.headers, **(headers or {})},
    )


def _ids(body: dict[str, object]) -> list[int]:
    events = body["events"]
    assert isinstance(events, list)
    return [event["id"] for event in events]


# --- JSON catch-up ----------------------------------------------------------------


async def test_catch_up_returns_the_events_after_the_cursor_in_order(
    live: Live, factory: Factory, owner: AsyncEngine
) -> None:
    world = await _world(live, factory)
    for n in range(3):
        await _put(owner, world.incident, n=n)
    first = await _catch_up(live, world, 0)
    assert first.status_code == 200
    body = first.json()
    assert _ids(body) == [1, 2, 3]
    assert [e["payload"] for e in body["events"]] == [{"n": 0}, {"n": 1}, {"n": 2}]
    assert body["events"][0]["incident_id"] == str(world.incident)
    assert body["events"][0]["type"] == "test.ping"
    assert (body["next_since"], body["resync_required"]) == (3, False)
    again = (await _catch_up(live, world, 3)).json()
    assert (_ids(again), again["next_since"]) == ([], 3)


async def test_paging_loses_nothing_and_repeats_nothing(
    live: Live, factory: Factory, owner: AsyncEngine
) -> None:
    world = await _world(live, factory)
    for n in range(5):
        await _put(owner, world.incident, n=n)
    seen: list[int] = []
    cursor = 0
    cursors: list[int] = []
    for _ in range(4):
        body = (await _catch_up(live, world, cursor, limit=2)).json()
        seen += _ids(body)
        cursor = body["next_since"]
        cursors.append(cursor)
    assert seen == [1, 2, 3, 4, 5]
    assert cursors == [2, 4, 5, 5]


async def test_an_event_for_another_audience_never_arrives_but_the_cursor_passes_it(
    live: Live, factory: Factory, owner: AsyncEngine
) -> None:
    world = await _world(live, factory)
    other = await factory.agency()
    stranger = await factory.user(agency_id=world.member_agency)
    await _put(owner, world.incident, audience=[{"agency": str(other)}], n=1)
    await _put(owner, world.incident, audience=[{"users": [str(stranger)]}], n=2)
    await _put(owner, world.incident, audience=[{"permission": "agency.manage"}], n=3)
    mine = await _put(owner, world.incident, audience=[{"users": [str(world.member.user_id)]}], n=4)
    agency = await _put(owner, world.incident, audience=[{"agency": str(world.member_agency)}], n=5)
    body = (await _catch_up(live, world, 0)).json()
    assert _ids(body) == [mine, agency]
    assert body["next_since"] == agency
    hidden = await _put(owner, world.incident, audience=[{"agency": str(other)}], n=6)
    body = (await _catch_up(live, world, agency)).json()
    assert (_ids(body), body["next_since"]) == ([], hidden)


async def test_an_event_committed_between_the_head_and_the_page_comes_once_on_the_next_read(
    live: Live, factory: Factory, owner: AsyncEngine, monkeypatch: pytest.MonkeyPatch
) -> None:
    # The page stops at the head it read first: an event that commits in
    # between belongs to the next read, or the cursor (the head) would make it
    # arrive twice.
    world = await _world(live, factory)
    first = await _put(owner, world.incident, n=1)
    real_head = event_repository.head
    late: list[int] = []

    async def head_then_commit(session: AsyncSession, incident_id: UUID) -> event_repository.Head:
        found = await real_head(session, incident_id)
        if not late:
            late.append(await _put(owner, world.incident, n=2))
        return found

    monkeypatch.setattr(event_repository, "head", head_then_commit)
    body = (await _catch_up(live, world, 0)).json()
    assert (_ids(body), body["next_since"]) == ([first], first)
    again = (await _catch_up(live, world, body["next_since"])).json()
    assert (_ids(again), again["next_since"]) == (late, late[0])


async def test_a_short_page_moves_the_cursor_past_hidden_events_after_its_last_one(
    live: Live, factory: Factory, owner: AsyncEngine
) -> None:
    world = await _world(live, factory)
    other = await factory.agency()
    shown = await _put(owner, world.incident, n=1)
    hidden = await _put(owner, world.incident, audience=[{"agency": str(other)}], n=2)
    body = (await _catch_up(live, world, 0)).json()
    assert _ids(body) == [shown]
    assert body["next_since"] == hidden


async def test_a_cursor_older_than_the_retained_events_asks_for_a_resync(
    live: Live, factory: Factory, owner: AsyncEngine
) -> None:
    world = await _world(live, factory)
    for n in range(5):
        await _put(owner, world.incident, n=n)
    async with owner.begin() as conn:
        await conn.execute(
            text("DELETE FROM platform.incident_events WHERE incident_id = :i AND seq <= 3"),
            {"i": world.incident},
        )
        await conn.execute(
            text(
                "UPDATE platform.incident_event_counters SET min_retained_seq = 4"
                " WHERE incident_id = :i"
            ),
            {"i": world.incident},
        )
    old = (await _catch_up(live, world, 2)).json()
    assert old == {"events": [], "next_since": 5, "resync_required": True}
    edge = (await _catch_up(live, world, 3)).json()
    assert (_ids(edge), edge["resync_required"]) == ([4, 5], False)
    future = (await _catch_up(live, world, 6)).json()
    assert (future["resync_required"], future["next_since"]) == (True, 5)


async def test_an_expired_event_is_not_delivered(
    live: Live, factory: Factory, owner: AsyncEngine
) -> None:
    world = await _world(live, factory)
    await _put(owner, world.incident, n=1, expired=True)
    kept = await _put(owner, world.incident, n=2)
    await asyncio.sleep(0.01)
    body = (await _catch_up(live, world, 0)).json()
    assert _ids(body) == [kept]


async def test_since_wins_over_accept_and_bad_requests_are_refused(
    live: Live, factory: Factory
) -> None:
    world = await _world(live, factory)
    as_json = await _catch_up(live, world, 0, headers=STREAM)
    assert as_json.status_code == 200
    assert as_json.headers["content-type"] == "application/json"
    async with asyncio.timeout(5):
        neither = await live.http.get(
            world.path(), headers={**world.member.headers, "Accept": "application/json"}
        )
    assert (neither.status_code, neither.json()["code"]) == (406, "not_acceptable")
    both = await live.http.get(
        world.path(), params={"since": 0, "after": 0}, headers=world.member.headers
    )
    assert both.status_code == 422
    for params in (
        {"since": -1},
        {"since": 0, "limit": 0},
        {"since": 0, "limit": 101},
        {"since": 2**63},
        {"since": 0, "extra": 1},
    ):
        refused = await live.http.get(world.path(), params=params, headers=world.member.headers)
        assert refused.status_code == 422, params
    for value in ("1a", "-1", "9" * 20, "", " 1"):
        bad = await live.http.get(
            world.path(), headers={**world.member.headers, **STREAM, "Last-Event-ID": value}
        )
        assert (bad.status_code, bad.json()["code"]) == (422, "invalid_cursor"), value


async def test_an_invited_or_withdrawn_agency_gets_404_like_an_unknown_incident(
    live: Live, factory: Factory
) -> None:
    lead = await factory.agency()
    incident = await factory.incident(lead_agency_id=lead)
    for status in ("INVITED", "WITHDRAWN"):
        agency = await factory.agency()
        await factory.join(incident, agency, status=status)
        user = await signed_in(live.http, factory, agency_id=agency, role="FIELD_RESPONDER")
        for headers in (user.headers, {**user.headers, **STREAM}):
            params = {"since": "0"} if "Accept" not in headers else {}
            got = await live.http.get(
                f"/api/v1/incidents/{incident}/events", params=params, headers=headers
            )
            assert (got.status_code, got.json()["code"]) == (404, "incident_not_found")


async def test_events_append_writes_for_the_signed_in_member_in_commit_order(
    live: Live, factory: Factory, engines: Engines
) -> None:
    world = await _world(live, factory)
    db = Database(engines)
    correlation = uuid4()

    def ping(n: int) -> NewEvent:
        return NewEvent(
            incident_id=world.incident,
            payload=Ping(n=n),
            audience=(ToEveryone(), ToAgency(agency=world.member_agency)),
            correlation_id=correlation,
        )

    # Two units at once: the second waits for the first's counter row and
    # takes the next cursor once it commits (gap-free in commit order).
    first_has_cursor = asyncio.Event()
    release_first = asyncio.Event()

    async def first() -> int:
        async with db.as_user(world.member.user_id) as session:
            seq = await append(session, ping(1))
            first_has_cursor.set()
            await release_first.wait()
            return seq

    async def second() -> int:
        await first_has_cursor.wait()
        async with db.as_user(world.member.user_id) as session:
            return await append(session, ping(2))

    one = asyncio.create_task(first())
    two = asyncio.create_task(second())
    await first_has_cursor.wait()
    await asyncio.sleep(0.2)
    assert not two.done()
    release_first.set()
    assert (await one, await two) == (1, 2)
    body = (await _catch_up(live, world, 0)).json()
    assert [e["payload"]["n"] for e in body["events"]] == [1, 2]
    assert {e["correlation_id"] for e in body["events"]} == {str(correlation)}


async def test_events_append_is_refused_for_a_non_member(
    live: Live, factory: Factory, engines: Engines
) -> None:
    world = await _world(live, factory)
    outsider = await factory.user(agency_id=await factory.agency())
    db = Database(engines)
    event = NewEvent(
        incident_id=world.incident,
        payload=Ping(n=1),
        audience=(ToEveryone(),),
        correlation_id=uuid4(),
    )
    with pytest.raises(DBAPIError, match="does not take part"):
        async with db.as_user(outsider) as session:
            await append(session, event)


# --- the live stream ----------------------------------------------------------------


async def _open(
    live: Live,
    world: World,
    extra: dict[str, str] | None = None,
    *,
    query: dict[str, str] | None = None,
    send_hook: Callable[[Message, Send], Awaitable[None]] | None = None,
) -> OpenStream:
    return await open_stream(
        live.app,
        world.path(),
        headers={**world.member.headers, **STREAM, **(extra or {})},
        query=query,
        send_hook=send_hook,
    )


def _event_ids(frames: list[Frame]) -> list[int]:
    return [int(f.id) for f in frames if f.event == "test.ping" and f.id is not None]


async def test_the_lead_withdraws_a_partner_and_their_open_stream_ends(
    live: Live, factory: Factory
) -> None:
    lead = await factory.agency()
    support = await factory.agency()
    incident = await factory.incident(lead_agency_id=lead)
    await factory.join(incident, support)
    chief = await signed_in(live.http, factory, agency_id=lead, role="COMMANDER")
    partner = await signed_in(live.http, factory, agency_id=support, role="FIELD_RESPONDER")
    world = World(incident, support, partner)
    stream = await _open(live, world)
    assert await stream.next_frame() is not None
    result = await live.http.post(
        f"/api/v1/incidents/{incident}/agencies/{support}/withdraw", headers=chief.headers
    )
    assert result.status_code == 200, result.text
    assert not [frame for frame in await stream.ends(wait_s=3) if frame.event]
    assert live.services.slots.open == 0
    assert (await _catch_up(live, world, 0)).status_code == 404


async def test_a_stream_opens_at_the_head_and_a_notify_wakes_it(
    make_live: MakeLive, factory: Factory, owner: AsyncEngine
) -> None:
    # A long heartbeat: only the NOTIFY can deliver the event in time.
    async with make_live(sse_heartbeat_s=30.0) as live:
        world = await _world(live, factory)
        await _put(owner, world.incident, n=1)
        stream = await _open(live, world)
        assert stream.status == 200
        assert stream.headers["content-type"].startswith("text/event-stream")
        assert stream.headers["cache-control"] == "no-store"
        assert stream.headers["x-accel-buffering"] == "no"
        opened = await stream.next_frame()
        assert opened is not None
        assert (opened.comments, opened.id, opened.retry) == (("open",), "1", "3000")
        await _put(owner, world.incident, n=2)
        frame = await stream.next_frame(wait_s=3)
        assert frame is not None
        assert (frame.event, frame.id) == ("test.ping", "2")
        assert frame.data is not None
        envelope = json.loads(frame.data)
        assert (envelope["id"], envelope["payload"]) == (2, {"n": 2})
        await stream.disconnect()
        assert live.services.slots.open == 0
        assert len(live.services.hub) == 0


async def test_resuming_from_last_event_id_or_after_loses_and_repeats_nothing(
    live: Live, factory: Factory, owner: AsyncEngine
) -> None:
    world = await _world(live, factory)
    for n in range(3):
        await _put(owner, world.incident, n=n)
    stream = await _open(live, world, {"Last-Event-ID": "1"}, query={"after": "0"})
    frames = await stream.frames_until(lambda f: f.id == "3")
    assert _event_ids(frames) == [2, 3]
    await _put(owner, world.incident, n=3)
    frames = await stream.frames_until(lambda f: f.event == "test.ping")
    assert _event_ids(frames) == [4]
    await stream.disconnect()
    after = await _open(live, world, query={"after": "2"})
    frames = await after.frames_until(lambda f: f.event == "test.ping")
    assert _event_ids(frames) == [3]
    await after.disconnect()


async def test_a_heartbeat_moves_the_cursor_past_filtered_events(
    live: Live, factory: Factory, owner: AsyncEngine
) -> None:
    world = await _world(live, factory)
    stream = await _open(live, world)
    other = await factory.agency()
    hidden = await _put(owner, world.incident, audience=[{"agency": str(other)}])
    frames = await stream.frames_until(lambda f: f.id == str(hidden))
    beat = frames[-1]
    assert (beat.comments, beat.event, beat.data) == (("heartbeat",), None, None)
    assert _event_ids(frames) == []
    await stream.disconnect()


async def test_a_missed_notify_still_delivers_at_the_next_heartbeat(
    live: Live, factory: Factory, owner: AsyncEngine
) -> None:
    world = await _world(live, factory)
    await live.listener.stop()
    stream = await _open(live, world)
    await _put(owner, world.incident, n=7)
    frames = await stream.frames_until(lambda f: f.event == "test.ping", wait_s=2)
    assert _event_ids(frames) == [1]
    await stream.disconnect()


@pytest.mark.parametrize("change", ["withdraw", "revoke", "suspend"])
async def test_a_stream_ends_within_one_heartbeat_when_access_ends(
    live: Live, factory: Factory, owner: AsyncEngine, change: str
) -> None:
    world = await _world(live, factory)
    stream = await _open(live, world)
    assert await stream.next_frame() is not None
    sql = {
        "withdraw": "UPDATE incident_agencies SET status = 'WITHDRAWN'"
        " WHERE incident_id = :i AND agency_id = :a",
        "revoke": "UPDATE platform.staff_sessions SET revoked_at = now() WHERE user_id = :u",
        "suspend": "UPDATE users SET status = 'SUSPENDED' WHERE id = :u",
    }[change]
    async with owner.begin() as conn:
        await conn.execute(
            text(sql), {"i": world.incident, "a": world.member_agency, "u": world.member.user_id}
        )
    # Nothing is appended: the heartbeat round alone must notice.
    frames = await stream.ends(wait_s=2)
    assert _event_ids(frames) == []
    assert live.services.slots.open == 0


async def test_an_old_cursor_gets_resync_with_the_head_as_its_id(
    live: Live, factory: Factory, owner: AsyncEngine
) -> None:
    world = await _world(live, factory)
    for n in range(3):
        await _put(owner, world.incident, n=n)
    async with owner.begin() as conn:
        await conn.execute(
            text(
                "UPDATE platform.incident_event_counters SET min_retained_seq = 3"
                " WHERE incident_id = :i"
            ),
            {"i": world.incident},
        )
    stream = await _open(live, world, {"Last-Event-ID": "0"})
    frames = await stream.ends()
    resync = frames[-1]
    assert (resync.event, resync.id) == ("resync.required", "3")
    assert resync.data is not None
    assert json.loads(resync.data) == {
        "type": "resync.required",
        "incident_id": str(world.incident),
        "next_since": 3,
    }


async def test_streams_are_capped_per_user_and_per_process(
    make_live: MakeLive, factory: Factory
) -> None:
    async with make_live(sse_max_streams_per_user=2, sse_max_streams=3) as live:
        world = await _world(live, factory)
        first = await _open(live, world)
        second = await _open(live, world)
        refused = await _open(live, world)
        assert refused.status == 429
        await refused.ends()
        colleague = await signed_in(
            live.http, factory, agency_id=world.member_agency, role="FIELD_RESPONDER"
        )
        third = await open_stream(live.app, world.path(), headers={**colleague.headers, **STREAM})
        full = await open_stream(live.app, world.path(), headers={**colleague.headers, **STREAM})
        assert full.status == 503
        await full.ends()
        await first.disconnect()
        again = await _open(live, world)
        assert again.status == 200
        for stream in (second, third, again):
            await stream.disconnect()
        assert live.services.slots.open == 0


async def test_a_client_that_stops_reading_is_dropped_and_its_slot_freed(
    live: Live, factory: Factory, owner: AsyncEngine
) -> None:
    world = await _world(live, factory)
    stuck = asyncio.Event()

    async def stop_after_open(message: Message, send: Send) -> None:
        if message["type"] == "http.response.body" and b"test.ping" in message.get("body", b""):
            await stuck.wait()  # the client's buffer is full: never returns
        await send(message)

    stream = await _open(live, world, send_hook=stop_after_open)
    await _put(owner, world.incident)
    await asyncio.wait_for(stream.task, 3)
    assert live.services.slots.open == 0
    assert len(live.services.hub) == 0


async def test_shutdown_ends_open_streams(make_live: MakeLive, factory: Factory) -> None:
    async with make_live(sse_heartbeat_s=30.0) as live:
        world = await _world(live, factory)
        stream = await _open(live, world)
        assert await stream.next_frame() is not None
        live.services.hub.close()
        await stream.ends(wait_s=2)


async def _eventually(check: Callable[[], bool]) -> None:
    for _ in range(250):
        if check():
            return
        await asyncio.sleep(0.02)
    msg = "the condition never became true"
    raise AssertionError(msg)


def _free_port() -> int:
    with socket.socket() as probe:
        probe.bind(("127.0.0.1", 0))
        port: int = probe.getsockname()[1]
        return port


async def test_a_real_server_streams_unbuffered_and_frees_the_slot_on_hang_up(
    database: IsolatedDatabase,
    engines: Engines,
    fakes: Replacements,
    factory: Factory,
    owner: AsyncEngine,
) -> None:
    settings = database.settings().model_copy(update={"sse_heartbeat_s": 30.0})
    app = build_app(
        settings,
        {"database": partial(ping_all, (engines.app, engines.citizen), 10), "storage": ok_probe},
        fakes=fakes,
    )
    port = _free_port()
    server = uvicorn.Server(
        uvicorn.Config(app, host="127.0.0.1", port=port, log_config=None, access_log=False)
    )
    serving = asyncio.create_task(server.serve())
    try:
        await _eventually(lambda: server.started)
        live: LiveServices = getattr(app.state, EVENTS_STATE_KEY)
        listener: EventListener = app.state.event_listener
        await asyncio.wait_for(listener.connected.wait(), 10)
        async with httpx.AsyncClient(base_url=f"http://127.0.0.1:{port}") as http:
            world = await _world(Live(app, app, http), factory)
            async with http.stream(
                "GET", world.path(), headers={**world.member.headers, **STREAM}
            ) as response:
                assert response.status_code == 200
                lines = response.aiter_lines()
                assert await asyncio.wait_for(anext(lines), 5) == ": open"
                await _put(owner, world.incident, n=9)
                seen: list[str] = []
                async with asyncio.timeout(5):
                    async for line in lines:
                        seen.append(line)
                        if line == "id: 1":
                            break
                assert "event: test.ping" in seen
                assert live.slots.open == 1
            await _eventually(lambda: live.slots.open == 0)
            await _eventually(lambda: len(live.hub) == 0)
    finally:
        server.should_exit = True
        await asyncio.wait_for(serving, 15)


async def test_lifespan_closes_the_stream_hub(make_live: MakeLive) -> None:
    async with make_live() as live:
        hub = live.services.hub
        assert not hub.closed
    assert hub.closed


async def test_a_notification_is_consumed_before_the_next_read(
    make_live: MakeLive, factory: Factory, owner: AsyncEngine, monkeypatch: pytest.MonkeyPatch
) -> None:
    async with make_live(sse_heartbeat_s=30.0) as live:
        world = await _world(live, factory)
        original = event_repository.head
        reads = 0

        async def counted(session: AsyncSession, incident_id: UUID) -> event_repository.Head:
            nonlocal reads
            reads += 1
            return await original(session, incident_id)

        monkeypatch.setattr(event_repository, "head", counted)
        stream = await _open(live, world)
        try:
            await _eventually(lambda: reads >= 2)
            await _put(owner, world.incident)
            await stream.frames_until(lambda frame: frame.event == "test.ping")
            before = reads
            await asyncio.sleep(0.2)
            assert reads == before
        finally:
            await stream.disconnect()
