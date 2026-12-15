"""Rules C1, X2 and B13: every error the API can send is documented as the
problem details it really is.

The served bodies come from ``problem_body``; the documented schema comes from
the same ``ProblemDetails`` type, so a field added to one shows up in the other.
"""

from __future__ import annotations

import json
from datetime import timedelta
from typing import Any

import httpx
import pytest
import schemathesis
from rescuevision_api.core.errors import problem_body
from rescuevision_api.core.problem_docs import PROBLEM_JSON

from tests.fixtures.conformance import contract
from tests.fixtures.contract_tools import CONTRACT

DOC: dict[str, Any] = json.loads(CONTRACT.read_text())
PROBLEM_REF = {"$ref": "#/components/schemas/ProblemDetails"}
OPERATIONS = [
    (path, method, operation)
    for path, item in DOC["paths"].items()
    for method, operation in item.items()
]


def _validate(body: dict[str, Any]) -> None:
    """Validate ``body`` as a 404 answer of a real operation, as Schemathesis does."""
    request = httpx.Request("GET", "https://test/api/v1/me")
    response = httpx.Response(
        body["status"], json=body, headers={"Content-Type": PROBLEM_JSON}, request=request
    )
    response.elapsed = timedelta()
    contract()["/api/v1/me"]["GET"].validate_response(response)


@pytest.mark.parametrize(
    ("path", "method", "operation"),
    [pytest.param(*op, id=f"{op[1].upper()} {op[0]}") for op in OPERATIONS],
)
def test_every_operation_documents_its_problems(
    path: str, method: str, operation: dict[str, Any]
) -> None:
    responses = operation["responses"]
    assert "default" in responses, f"{method.upper()} {path} has no default problem response"
    for status, response in responses.items():
        if status == "default" or int(status) >= 400:
            assert response["content"] == {PROBLEM_JSON: {"schema": PROBLEM_REF}}, (
                f"{method.upper()} {path} {status} is not documented as problem details"
            )


def test_fastapi_validation_shapes_are_gone() -> None:
    # The server never sends FastAPI's {"detail": [...]} body (core/errors.py).
    assert "HTTPValidationError" not in DOC["components"]["schemas"]
    assert "ValidationError" not in DOC["components"]["schemas"]


@pytest.mark.parametrize(
    "body",
    [
        problem_body(404, "not_found", "c0ffee00-0000-4000-8000-000000000000"),
        problem_body(500, "internal_error", None),
        problem_body(422, "invalid_input", "id", [{"loc": ["body", "email"], "type": "missing"}]),
    ],
    ids=["plain", "no-correlation", "field-errors"],
)
def test_served_problem_bodies_match_the_documented_schema(body: dict[str, Any]) -> None:
    _validate(body)


@pytest.mark.parametrize(
    "body",
    [
        {**problem_body(404, "not_found", None), "detail": "extra"},
        {k: v for k, v in problem_body(404, "not_found", None).items() if k != "code"},
        {
            **problem_body(422, "invalid_input", None),
            "errors": [{"loc": ["body"], "type": "x", "msg": "y"}],
        },
    ],
    ids=["unknown-field", "missing-code", "field-error-extra"],
)
def test_the_documented_schema_rejects_other_shapes(body: dict[str, Any]) -> None:
    with pytest.raises(schemathesis.core.failures.Failure):
        _validate(body)
