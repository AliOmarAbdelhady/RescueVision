"""Validate real database-backed replies against the released API surface."""

from functools import cache
from re import Pattern

import httpx
import schemathesis
from schemathesis.specs.openapi.schemas import OpenApiSchema
from starlette.routing import compile_path

from tests.fixtures.contract_tools import CONTRACT


@cache
def contract() -> OpenApiSchema:
    return schemathesis.openapi.from_path(str(CONTRACT))


@cache
def _paths() -> list[tuple[Pattern[str], str]]:
    # Literal routes take precedence over templates such as /{id}.
    paths = sorted(contract(), key=lambda path: path.count("{"))
    return [(compile_path(path)[0], path) for path in paths]


async def check_success(response: httpx.Response) -> None:
    request = response.request
    if not response.is_success or not request.url.path.startswith("/api/v1/"):
        return
    for pattern, path in _paths():
        if pattern.fullmatch(request.url.path) and request.method.lower() in contract()[path]:
            operation = contract()[path][request.method]
            responses = operation.definition.raw["responses"]
            assert str(response.status_code) in responses
            await response.aread()
            if not responses[str(response.status_code)].get("content"):
                assert not response.content
            else:
                operation.validate_response(response)
            return
    msg = f"Undocumented success for {request.method} {request.url.path}"
    raise AssertionError(msg)
