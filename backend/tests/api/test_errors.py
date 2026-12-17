"""One RFC 9457 problem format for every failure, with the correlation ID (X1, X2, B13)."""

from __future__ import annotations

import asyncio
import io
import json
from collections.abc import AsyncIterator
from typing import Any

import httpx
import pytest
from asgi_lifespan import LifespanManager
from fastapi import FastAPI
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, ConfigDict, Field
from starlette.exceptions import HTTPException as StarletteHTTPException
from starlette.middleware.base import BaseHTTPMiddleware
from starlette.types import Message, Receive, Scope, Send

from rescuevision_api.core.errors import ConflictError, RateLimitedError
from rescuevision_api.core.middleware import BodySizeLimitMiddleware

UUID_LEN = 36


class EchoIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    note: str = Field(max_length=10)


@pytest.fixture
def app(app: FastAPI) -> FastAPI:
    """The real app plus test-only routes that fail in known ways."""

    @app.post("/test/echo")
    async def echo(body: EchoIn) -> EchoIn:
        return body

    @app.get("/test/conflict")
    async def conflict() -> None:
        raise ConflictError("mission_not_planned")

    @app.get("/test/limited")
    async def limited() -> None:
        raise RateLimitedError(retry_after_s=7)

    @app.get("/test/crash")
    async def crash() -> None:
        msg = "secret internals: SELECT * FROM users"
        raise RuntimeError(msg)

    return app


def _assert_problem(response: httpx.Response, status: int, code: str) -> dict[str, Any]:
    assert response.status_code == status
    assert response.headers["content-type"] == "application/problem+json"
    assert response.headers["cache-control"] == "no-store"
    body: dict[str, Any] = response.json()
    assert body["status"] == status
    assert body["code"] == code
    assert body["type"] == f"urn:rescuevision:problem:{code}"
    assert body["message_key"] == f"errors.{code}"
    assert body["correlation_id"] == response.headers["x-correlation-id"]
    return body


async def test_unknown_route_is_a_problem_with_correlation_id(client: httpx.AsyncClient) -> None:
    response = await client.get("/api/v1/nowhere")
    body = _assert_problem(response, 404, "not_found")
    assert isinstance(body["correlation_id"], str)
    assert len(body["correlation_id"]) == UUID_LEN


async def test_wrong_method_is_405_with_allow(client: httpx.AsyncClient) -> None:
    response = await client.post("/healthz")
    _assert_problem(response, 405, "method_not_allowed")
    assert response.headers["allow"] == "GET"


async def test_a_valid_incoming_correlation_id_is_kept(
    client: httpx.AsyncClient, log_stream: io.StringIO
) -> None:
    incoming = "0190B1C2-7D3E-7F00-8A1B-2C3D4E5F6A7B"
    response = await client.get("/nowhere", headers={"X-Correlation-ID": incoming})
    assert response.headers["x-correlation-id"] == incoming.lower()
    assert response.json()["correlation_id"] == incoming.lower()
    lines = [json.loads(line) for line in log_stream.getvalue().splitlines()]
    access = [line for line in lines if line["event"] == "request"]
    assert access[-1]["correlation_id"] == incoming.lower()


@pytest.mark.parametrize(
    "bad",
    [
        "short",
        "has space in it",
        "x" * 65,
        "<script>alert</script>",
        "01005550199",  # a phone number must never become every log line's ID
        "abc-12345-def",
    ],
)
async def test_an_invalid_incoming_correlation_id_is_replaced(
    client: httpx.AsyncClient, bad: str
) -> None:
    response = await client.get("/healthz", headers={"X-Correlation-ID": bad})
    assert response.headers["x-correlation-id"] != bad
    assert len(response.headers["x-correlation-id"]) == UUID_LEN


async def test_validation_error_never_echoes_the_input(client: httpx.AsyncClient) -> None:
    response = await client.post("/test/echo", json={"note": "N" * 11, "extra": "+201001234567"})
    body = _assert_problem(response, 422, "invalid_input")
    assert {(tuple(e["loc"]), e["type"]) for e in body["errors"]} == {
        (("body", "note"), "string_too_long"),
        (("body", "extra"), "extra_forbidden"),
    }
    assert "N" * 11 not in response.text
    assert "+201001234567" not in response.text


@pytest.mark.uncatalogued
async def test_typed_errors_keep_their_code_and_headers(client: httpx.AsyncClient) -> None:
    _assert_problem(await client.get("/test/conflict"), 409, "mission_not_planned")
    limited = await client.get("/test/limited")
    _assert_problem(limited, 429, "rate_limited")
    assert limited.headers["retry-after"] == "7"


async def test_unexpected_error_is_a_generic_500_logged_once(
    client: httpx.AsyncClient, log_stream: io.StringIO
) -> None:
    response = await client.get("/test/crash")
    body = _assert_problem(response, 500, "internal_error")
    assert "secret internals" not in response.text
    assert "Traceback" not in response.text

    lines = [json.loads(line) for line in log_stream.getvalue().splitlines()]
    errors = [line for line in lines if line["event"] == "unhandled_error"]
    assert len(errors) == 1
    assert errors[0]["correlation_id"] == body["correlation_id"]
    assert errors[0]["route"] == "/test/crash"
    assert "RuntimeError" in errors[0]["exception"]
    access = [line for line in lines if line["event"] == "request"]
    assert access[-1]["status"] == 500
    assert access[-1]["outcome"] == "error"


async def test_declared_body_over_the_limit_is_413_unread(client: httpx.AsyncClient) -> None:
    response = await client.post("/test/echo", content=b"x" * 4096)
    _assert_problem(response, 413, "payload_too_large")


async def test_streamed_body_over_the_limit_is_413(client: httpx.AsyncClient) -> None:
    async def chunks() -> AsyncIterator[bytes]:
        for _ in range(8):
            yield b"x" * 512

    response = await client.post(
        "/test/echo", content=chunks(), headers={"content-type": "application/json"}
    )
    _assert_problem(response, 413, "payload_too_large")


async def test_malformed_content_length_is_400(client: httpx.AsyncClient) -> None:
    response = await client.post("/test/echo", content=b"{}", headers={"content-length": "abc"})
    _assert_problem(response, 400, "bad_request")


async def test_unicode_digit_content_length_is_400_not_500(client: httpx.AsyncClient) -> None:
    response = await client.post(
        "/test/echo", content=b"{}", headers=[(b"content-length", "\u00b2".encode("latin-1"))]
    )
    _assert_problem(response, 400, "bad_request")


async def test_conflicting_content_lengths_are_400(client: httpx.AsyncClient) -> None:
    response = await client.get(
        "/healthz", headers=[(b"content-length", b"0"), (b"content-length", b"99999")]
    )
    _assert_problem(response, 400, "bad_request")


@pytest.mark.uncatalogued
async def test_non_standard_status_still_gives_a_problem(app: FastAPI) -> None:
    @app.get("/test/odd")
    async def odd() -> None:
        raise StarletteHTTPException(status_code=499)

    @app.get("/test/challenge")
    async def challenge() -> None:
        raise StarletteHTTPException(status_code=401, headers={"WWW-Authenticate": "Bearer"})

    async with (
        LifespanManager(app) as manager,
        httpx.AsyncClient(
            transport=httpx.ASGITransport(app=manager.app), base_url="https://test"
        ) as http,
    ):
        odd_response = await http.get("/test/odd")
        challenge_response = await http.get("/test/challenge")
    body = _assert_problem(odd_response, 499, "http_error")
    assert body["title"] == "Error"
    _assert_problem(challenge_response, 401, "unauthenticated")
    assert challenge_response.headers["www-authenticate"] == "Bearer"


async def test_error_after_the_response_started_is_logged_as_an_error(
    app: FastAPI, log_stream: io.StringIO
) -> None:
    async def body() -> AsyncIterator[bytes]:
        yield b"first"
        msg = "stream broke"
        raise RuntimeError(msg)

    @app.get("/test/broken-stream")
    async def broken_stream() -> StreamingResponse:
        return StreamingResponse(body())

    async with (
        LifespanManager(app) as manager,
        httpx.AsyncClient(
            transport=httpx.ASGITransport(app=manager.app), base_url="https://test"
        ) as http,
    ):
        with pytest.raises(RuntimeError, match="stream broke"):
            await http.get("/test/broken-stream")
    lines = [json.loads(line) for line in log_stream.getvalue().splitlines()]
    assert [line["event"] for line in lines].count("unhandled_error") == 1
    access = [line for line in lines if line["event"] == "request"][-1]
    assert access["status"] == 200
    assert access["outcome"] == "error"
    assert access["operation"] == "GET /test/broken-stream"


async def test_413_survives_an_inner_layer_that_reads_the_body() -> None:
    """Even if the HTTPException misses FastAPI's handler, the client gets 413, not 500."""
    sent: list[Message] = []

    async def inner(scope: Scope, receive: Receive, send: Send) -> None:
        while (await receive()).get("more_body"):
            pass

    chunks = iter([b"x" * 600, b"x" * 600, b""])

    async def receive() -> Message:
        chunk = next(chunks)
        return {"type": "http.request", "body": chunk, "more_body": bool(chunk)}

    async def send(message: Message) -> None:
        sent.append(message)

    scope: Scope = {"type": "http", "method": "POST", "path": "/", "headers": []}
    await BodySizeLimitMiddleware(inner, max_bytes=1000)(scope, receive, send)
    assert sent[0]["status"] == 413
    assert json.loads(sent[1]["body"])["code"] == "payload_too_large"


async def test_responses_stream_without_buffering(app: FastAPI) -> None:
    """Pure ASGI middleware only: the first chunk reaches the client before the second
    exists (BaseHTTPMiddleware would break this and SSE)."""
    assert not any(
        isinstance(m.cls, type) and issubclass(m.cls, BaseHTTPMiddleware)
        for m in app.user_middleware
    )
    release = asyncio.Event()

    async def body() -> AsyncIterator[bytes]:
        yield b"one"
        await release.wait()
        yield b"two"

    @app.get("/test/stream")
    async def stream() -> StreamingResponse:
        return StreamingResponse(body())

    async with LifespanManager(app) as manager:
        received: list[bytes] = []
        first_chunk = asyncio.Event()

        async def send(message: Message) -> None:
            if message["type"] == "http.response.body" and message.get("body"):
                received.append(message["body"])
                first_chunk.set()

        async def receive() -> Message:
            await asyncio.Event().wait()  # the client never disconnects
            return {"type": "http.disconnect"}

        scope: Scope = {
            "type": "http", "asgi": {"version": "3.0"}, "http_version": "1.1",
            "method": "GET", "scheme": "https", "path": "/test/stream", "raw_path": b"/test/stream",
            "query_string": b"", "root_path": "", "headers": [(b"host", b"test")],
            "client": ("127.0.0.1", 1), "server": ("test", 443), "state": {},
        }
        async def call_app() -> None:
            await manager.app(scope, receive, send)

        task = asyncio.create_task(call_app())
        await asyncio.wait_for(first_chunk.wait(), timeout=2)
        assert received == [b"one"]
        release.set()
        await asyncio.wait_for(task, timeout=2)
    assert received == [b"one", b"two"]
