"""Pure ASGI middleware (never BaseHTTPMiddleware, which buffers SSE and breaks cancellation).

``RequestContextMiddleware`` is the outer HTTP boundary: it gives every request a
correlation ID, marks every response ``Cache-Control: no-store`` unless the
route chose otherwise, logs one access line, and turns an unexpected exception into a
generic 500 problem after logging it once with its stack (X1, X2, X3).
``BodySizeLimitMiddleware`` answers 413 without reading more than the limit (B2).
"""

from __future__ import annotations

import re
import time
import uuid
from typing import Final

import structlog
from starlette.datastructures import Headers, MutableHeaders
from starlette.exceptions import HTTPException as StarletteHTTPException
from starlette.types import ASGIApp, Message, Receive, Scope, Send

from rescuevision_api.core.errors import CORRELATION_STATE_KEY, problem_response
from rescuevision_api.core.logging import get_logger

CORRELATION_HEADER: Final = "X-Correlation-ID"
# Clients may send their own correlation ID, but only as a UUID: anything else could
# carry personal data into every log line.
_VALID_CORRELATION = re.compile(
    r"^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$"
)

log = get_logger(__name__)


def _correlation_id(scope: Scope) -> str:
    incoming = Headers(scope=scope).get(CORRELATION_HEADER)
    if incoming and _VALID_CORRELATION.fullmatch(incoming):
        return incoming.lower()
    return str(uuid.uuid4())


def _route_template(scope: Scope) -> str:
    """The matched route's template (``/incidents/{incident_id}``), never the raw path."""
    route = scope.get("route")
    path = getattr(route, "path", None)
    return path if isinstance(path, str) else "unmatched"


class RequestContextMiddleware:
    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return

        correlation_id = _correlation_id(scope)
        scope.setdefault("state", {})[CORRELATION_STATE_KEY] = correlation_id
        tokens = structlog.contextvars.bind_contextvars(correlation_id=correlation_id)
        started = time.perf_counter()
        status = 500
        response_started = False
        failed = False

        async def send_with_id(message: Message) -> None:
            nonlocal status, response_started
            if message["type"] == "http.response.start":
                response_started = True
                status = int(message["status"])
                headers = MutableHeaders(scope=message)
                headers[CORRELATION_HEADER] = correlation_id
                # Every answer is personal or live (tokens, profiles, incidents):
                # no browser or proxy may keep a copy unless a route says so.
                headers.setdefault("Cache-Control", "no-store")
            await send(message)

        try:
            await self.app(scope, receive, send_with_id)
        except Exception:
            # The one place an unexpected error is logged; the client gets no details.
            failed = True
            log.exception("unhandled_error", route=_route_template(scope))
            if response_started:
                raise
            await problem_response(500, "internal_error", correlation_id)(
                scope, receive, send_with_id
            )
        finally:
            route = _route_template(scope)
            log.info(
                "request",
                operation=f"{scope.get('method')} {route}",
                method=scope.get("method"),
                route=route,
                status=status,
                duration_ms=round((time.perf_counter() - started) * 1000, 1),
                outcome="error" if failed or status >= 500 else "ok",
            )
            structlog.contextvars.reset_contextvars(**tokens)


class BodyTooLargeError(StarletteHTTPException):
    """Raised from ``receive()``. FastAPI's body parsing re-raises HTTPExceptions, so the
    route's error handler answers 413; if anything else swallows the route path, the
    middleware below answers 413 itself."""

    def __init__(self) -> None:
        super().__init__(status_code=413)


def _declared_length_problem(scope: Scope, max_bytes: int) -> tuple[int, str] | None:
    """Status and code to refuse the request with, judged by Content-Length alone."""
    values = Headers(scope=scope).getlist("content-length")
    if not values:
        return None
    if len(set(values)) != 1 or not all(v.isascii() and v.isdigit() for v in values):
        return 400, "bad_request"
    if int(values[0]) > max_bytes:
        return 413, "payload_too_large"
    return None


class BodySizeLimitMiddleware:
    def __init__(self, app: ASGIApp, max_bytes: int) -> None:
        self.app = app
        self.max_bytes = max_bytes

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return

        correlation_id = (scope.get("state") or {}).get(CORRELATION_STATE_KEY)
        refusal = _declared_length_problem(scope, self.max_bytes)
        if refusal is not None:
            await problem_response(*refusal, correlation_id)(scope, receive, send)
            return

        received = 0
        response_started = False

        async def counting_receive() -> Message:
            nonlocal received
            message = await receive()
            if message["type"] == "http.request":
                received += len(message.get("body", b""))
                if received > self.max_bytes:
                    raise BodyTooLargeError
            return message

        async def tracking_send(message: Message) -> None:
            nonlocal response_started
            if message["type"] == "http.response.start":
                response_started = True
            await send(message)

        try:
            await self.app(scope, counting_receive, tracking_send)
        except BodyTooLargeError:
            if response_started:
                raise
            await problem_response(413, "payload_too_large", correlation_id)(scope, receive, send)
