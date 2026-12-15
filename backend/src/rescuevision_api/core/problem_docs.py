"""One typed source for the problem-details body (X2) and its OpenAPI entry (C1, B13).

``core.errors.problem_body`` builds every error body as a ``ProblemDetails``,
so mypy holds the served shape to this type, and ``ProblemDocumentedAPI``
declares the same type as ``application/problem+json`` for every error
response of every operation, plus a ``default`` response for the statuses a
route does not list. Codes and their statuses are in ``contracts/problems.json``.
"""

from __future__ import annotations

from typing import Any, Final, NotRequired, TypedDict

from fastapi import FastAPI
from pydantic import ConfigDict, TypeAdapter, with_config

PROBLEM_JSON: Final = "application/problem+json"
PROBLEM_SCHEMA: Final = "ProblemDetails"
_REF: Final = {"$ref": f"#/components/schemas/{PROBLEM_SCHEMA}"}
_FASTAPI_VALIDATION: Final = ("HTTPValidationError", "ValidationError")
_DEFAULT_DESCRIPTION: Final = (
    "Problem details (RFC 9457) for any other failure. "
    "Each code and its statuses are listed in contracts/problems.json."
)


@with_config(ConfigDict(extra="forbid"))
class FieldError(TypedDict):
    """Where a request was invalid and why; the submitted value is never echoed (X3)."""

    loc: list[str]
    type: str


@with_config(ConfigDict(extra="forbid"))
class ProblemDetails(TypedDict):
    """The body of every error response."""

    type: str
    title: str
    status: int
    code: str
    message_key: str
    correlation_id: str | None
    errors: NotRequired[list[FieldError]]


def _problem_components() -> dict[str, Any]:
    schema = TypeAdapter(ProblemDetails).json_schema(
        ref_template="#/components/schemas/{model}", mode="serialization"
    )
    components: dict[str, Any] = schema.pop("$defs", {})
    components[PROBLEM_SCHEMA] = schema
    return components


def _problem_response(description: str, response: dict[str, Any] | None = None) -> dict[str, Any]:
    documented = dict(response or {})
    documented["description"] = description
    documented["content"] = {PROBLEM_JSON: {"schema": dict(_REF)}}
    return documented


def document_problems(doc: dict[str, Any]) -> dict[str, Any]:
    """Declare problem details on every error response of every operation in ``doc``."""
    for item in doc.get("paths", {}).values():
        for operation in item.values():
            responses: dict[str, Any] = operation.setdefault("responses", {})
            for status, response in list(responses.items()):
                if status != "default" and int(status) >= 400:
                    description = response.get("description", "")
                    if description in ("", "Successful Response", "Validation Error"):
                        description = "Problem details (RFC 9457)."
                    responses[status] = _problem_response(description, response)
            responses["default"] = _problem_response(_DEFAULT_DESCRIPTION)
    schemas: dict[str, Any] = doc.setdefault("components", {}).setdefault("schemas", {})
    for name in _FASTAPI_VALIDATION:
        schemas.pop(name, None)
    schemas.update(_problem_components())
    return doc


class ProblemDocumentedAPI(FastAPI):
    """FastAPI whose OpenAPI document declares the problem details it really sends."""

    def openapi(self) -> dict[str, Any]:
        if self.openapi_schema is None:
            self.openapi_schema = document_problems(super().openapi())
        return self.openapi_schema
