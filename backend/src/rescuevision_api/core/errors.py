"""Typed errors and the one RFC 9457 problem-details format (X2, B13).

Every failure leaves the API as ``application/problem+json`` with a stable
``code``, a ``message_key`` the client translates, and the ``correlation_id``.
Stack traces, SQL and input values never reach the client.
"""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from http import HTTPStatus
from typing import Any, ClassVar

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse, Response
from starlette.exceptions import HTTPException as StarletteHTTPException

from rescuevision_api.core.logging import get_logger
from rescuevision_api.core.problem_docs import PROBLEM_JSON, FieldError, ProblemDetails
from rescuevision_api.core.problems import PROBLEMS

CORRELATION_STATE_KEY = "correlation_id"
UNCATALOGUED_PROBLEM = "uncatalogued_problem"
_log = get_logger(__name__)


class AppError(Exception):
    """Base for expected failures. Subclasses fix the status and the default code."""

    status: ClassVar[int] = HTTPStatus.INTERNAL_SERVER_ERROR
    code: ClassVar[str] = "internal_error"

    def __init__(
        self,
        code: str | None = None,
        *,
        headers: Mapping[str, str] | None = None,
    ) -> None:
        self.problem_code = code or self.code
        self.headers = dict(headers or {})
        super().__init__(self.problem_code)


class InvalidInputError(AppError):
    status = HTTPStatus.UNPROCESSABLE_ENTITY
    code = "invalid_input"


class UnauthenticatedError(AppError):
    status = HTTPStatus.UNAUTHORIZED
    code = "unauthenticated"


class ForbiddenError(AppError):
    status = HTTPStatus.FORBIDDEN
    code = "forbidden"


class NotFoundError(AppError):
    status = HTTPStatus.NOT_FOUND
    code = "not_found"


class ConflictError(AppError):
    status = HTTPStatus.CONFLICT
    code = "conflict"


class PayloadTooLargeError(AppError):
    status = HTTPStatus.REQUEST_ENTITY_TOO_LARGE
    code = "payload_too_large"


class NotAcceptableError(AppError):
    status = HTTPStatus.NOT_ACCEPTABLE
    code = "not_acceptable"


class RateLimitedError(AppError):
    status = HTTPStatus.TOO_MANY_REQUESTS
    code = "rate_limited"

    def __init__(self, retry_after_s: int, code: str | None = None) -> None:
        super().__init__(code, headers={"Retry-After": str(max(1, retry_after_s))})


class UnavailableError(AppError):
    status = HTTPStatus.SERVICE_UNAVAILABLE
    code = "unavailable"


# Codes for statuses that Starlette raises itself (unknown route, wrong method).
_HTTP_CODES: dict[int, str] = {
    HTTPStatus.BAD_REQUEST: "bad_request",
    HTTPStatus.UNAUTHORIZED: "unauthenticated",
    HTTPStatus.FORBIDDEN: "forbidden",
    HTTPStatus.NOT_FOUND: "not_found",
    HTTPStatus.METHOD_NOT_ALLOWED: "method_not_allowed",
    HTTPStatus.REQUEST_ENTITY_TOO_LARGE: "payload_too_large",
    HTTPStatus.UNSUPPORTED_MEDIA_TYPE: "unsupported_media_type",
}


def correlation_id_of(scope_state: Mapping[str, Any] | None) -> str | None:
    value = (scope_state or {}).get(CORRELATION_STATE_KEY)
    return value if isinstance(value, str) else None


def _phrase(status: int) -> str:
    try:
        return HTTPStatus(status).phrase
    except ValueError:  # a non-standard status such as 499
        return "Error"


# Headers of a Starlette HTTPException that carry meaning for the client.
_PASSED_HEADERS = frozenset({"allow", "www-authenticate", "retry-after"})


def problem_body(
    status: int,
    code: str,
    correlation_id: str | None,
    errors: Sequence[FieldError] | None = None,
) -> ProblemDetails:
    # The catalogue test finds codes in the source; this catches at run time
    # any code or status it could not see. The answer still goes out, and the
    # test suite fails on this log line (tests/conftest.py).
    problem = PROBLEMS.get(code)
    if problem is None or status not in problem.statuses:
        _log.error(UNCATALOGUED_PROBLEM, code=code, status=status)
    body: ProblemDetails = {
        "type": f"urn:rescuevision:problem:{code}",
        "title": _phrase(status),
        "status": status,
        "code": code,
        "message_key": f"errors.{code}",
        "correlation_id": correlation_id,
    }
    if errors:
        body["errors"] = list(errors)
    return body


def problem_response(
    status: int,
    code: str,
    correlation_id: str | None,
    *,
    errors: Sequence[FieldError] | None = None,
    headers: Mapping[str, str] | None = None,
) -> JSONResponse:
    return JSONResponse(
        dict(problem_body(status, code, correlation_id, errors)),
        status_code=status,
        media_type=PROBLEM_JSON,
        headers={"Cache-Control": "no-store", **(headers or {})},
    )


def _state(request: Request) -> Mapping[str, Any]:
    state = request.scope.get("state")
    return state if isinstance(state, Mapping) else {}


async def _app_error(request: Request, exc: Exception) -> Response:
    if not isinstance(exc, AppError):  # registered for AppError only
        raise exc
    return problem_response(
        exc.status, exc.problem_code, correlation_id_of(_state(request)), headers=exc.headers
    )


async def _http_error(request: Request, exc: Exception) -> Response:
    if not isinstance(exc, StarletteHTTPException):  # registered for HTTPException only
        raise exc
    code = _HTTP_CODES.get(exc.status_code, "http_error")
    headers = {k: v for k, v in (exc.headers or {}).items() if k.lower() in _PASSED_HEADERS}
    return problem_response(
        exc.status_code, code, correlation_id_of(_state(request)), headers=headers
    )


async def _validation_error(request: Request, exc: Exception) -> Response:
    if not isinstance(exc, RequestValidationError):  # registered for validation only
        raise exc
    # Field location and error type only: never echo the submitted value (X3).
    errors: list[FieldError] = [
        {"loc": [str(part) for part in e.get("loc", ())], "type": str(e.get("type", "invalid"))}
        for e in exc.errors()[:50]
    ]
    return problem_response(
        HTTPStatus.UNPROCESSABLE_ENTITY,
        InvalidInputError.code,
        correlation_id_of(_state(request)),
        errors=errors,
    )


def install_error_handlers(app: FastAPI) -> None:
    """Expected errors become problem details here; unexpected ones at the ASGI boundary."""
    app.add_exception_handler(AppError, _app_error)
    app.add_exception_handler(StarletteHTTPException, _http_error)
    app.add_exception_handler(RequestValidationError, _validation_error)
