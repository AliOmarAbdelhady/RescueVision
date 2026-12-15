"""Server-Sent Events for tests: an ASGI driver that hands over each frame as
the app sends it (httpx's ASGI transport waits for the whole body), and a
parser that follows the WHATWG rules the browser uses."""

from __future__ import annotations

import asyncio
from collections.abc import Awaitable, Callable
from dataclasses import dataclass, field
from urllib.parse import urlencode

from starlette.types import ASGIApp, Message

FRAME_WAIT_S = 5.0


@dataclass(frozen=True, slots=True)
class Frame:
    """One block up to a blank line: its fields and its comment lines."""

    event: str | None = None
    data: str | None = None
    id: str | None = None
    retry: str | None = None
    comments: tuple[str, ...] = ()


def parse_frames(text: str) -> tuple[list[Frame], str]:
    """The complete frames in ``text`` and the incomplete rest."""
    *blocks, rest = text.split("\n\n")
    frames: list[Frame] = []
    for block in blocks:
        fields: dict[str, list[str]] = {}
        comments: list[str] = []
        for line in block.split("\n"):
            if line.startswith(":"):
                comments.append(line[1:].strip())
                continue
            name, _, value = line.partition(":")
            fields.setdefault(name, []).append(value.removeprefix(" "))
        frames.append(
            Frame(
                event=fields["event"][-1] if "event" in fields else None,
                data="\n".join(fields["data"]) if "data" in fields else None,
                id=fields["id"][-1] if "id" in fields else None,
                retry=fields["retry"][-1] if "retry" in fields else None,
                comments=tuple(comments),
            )
        )
    return frames, rest


@dataclass
class OpenStream:
    """A request in flight: the response start, then frames as they come."""

    status: int
    headers: dict[str, str]
    _messages: asyncio.Queue[Message]
    _disconnect: asyncio.Event
    task: asyncio.Task[None]
    _buffer: str = ""
    _pending: list[Frame] = field(default_factory=list)
    ended: bool = False

    async def next_frame(self, wait_s: float = FRAME_WAIT_S) -> Frame | None:
        """The next frame, or None when the response ended first."""
        while not self._pending:
            if self.ended:
                return None
            message = await asyncio.wait_for(self._messages.get(), wait_s)
            if message["type"] != "http.response.body":
                continue
            self._buffer += message.get("body", b"").decode()
            frames, self._buffer = parse_frames(self._buffer)
            self._pending.extend(frames)
            if not message.get("more_body", False):
                self.ended = True
        return self._pending.pop(0)

    async def frames_until(
        self, done: Callable[[Frame], bool], wait_s: float = FRAME_WAIT_S
    ) -> list[Frame]:
        seen: list[Frame] = []
        # Heartbeats must not extend the deadline indefinitely.
        async with asyncio.timeout(wait_s):
            while True:
                frame = await self.next_frame(wait_s)
                if frame is None:
                    msg = f"the stream ended before the expected frame; saw {seen}"
                    raise AssertionError(msg)
                seen.append(frame)
                if done(frame):
                    return seen

    async def ends(self, wait_s: float = FRAME_WAIT_S) -> list[Frame]:
        """Every frame until the app ends the response."""
        seen: list[Frame] = []
        # Heartbeats must not extend the deadline indefinitely.
        async with asyncio.timeout(wait_s):
            while (frame := await self.next_frame(wait_s)) is not None:
                seen.append(frame)
            await asyncio.wait_for(self.task, wait_s)
            return seen

    async def disconnect(self) -> None:
        self._disconnect.set()
        done, _ = await asyncio.wait({self.task}, timeout=FRAME_WAIT_S)
        assert done, "the app kept the stream after the client left"
        await self.task


Send = Callable[[Message], Awaitable[None]]


async def open_stream(
    app: ASGIApp,
    path: str,
    *,
    headers: dict[str, str],
    query: dict[str, str] | None = None,
    send_hook: Callable[[Message, Send], Awaitable[None]] | None = None,
) -> OpenStream:
    """Start a GET and wait for the response start (or a whole error answer)."""
    messages: asyncio.Queue[Message] = asyncio.Queue()
    disconnect = asyncio.Event()
    sent_request = False

    async def receive() -> Message:
        nonlocal sent_request
        if not sent_request:
            sent_request = True
            return {"type": "http.request", "body": b"", "more_body": False}
        await disconnect.wait()
        return {"type": "http.disconnect"}

    async def send(message: Message) -> None:
        await messages.put(message)

    async def hooked(message: Message) -> None:
        if send_hook is None:
            await send(message)
        else:
            await send_hook(message, send)

    scope = {
        "type": "http",
        "asgi": {"version": "3.0", "spec_version": "2.3"},
        "http_version": "1.1",
        "method": "GET",
        "scheme": "https",
        "path": path,
        "raw_path": path.encode(),
        "root_path": "",
        "query_string": urlencode(query or {}).encode(),
        "headers": [(k.lower().encode(), v.encode()) for k, v in headers.items()],
        "client": ("203.0.113.7", 50000),
        "server": ("test", 443),
    }

    async def run() -> None:
        await app(scope, receive, hooked)

    task = asyncio.create_task(run())
    start = await asyncio.wait_for(messages.get(), FRAME_WAIT_S)
    assert start["type"] == "http.response.start", start
    return OpenStream(
        status=start["status"],
        headers={k.decode(): v.decode() for k, v in start["headers"]},
        _messages=messages,
        _disconnect=disconnect,
        task=task,
    )
