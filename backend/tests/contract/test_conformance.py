"""Generate positive examples for every published operation without network I/O."""

import json
from datetime import timedelta

import httpx
import pytest
import schemathesis
from hypothesis import given, settings
from hypothesis import strategies as st
from rescuevision_api.core.errors import problem_body
from starlette.routing import compile_path

from tests.fixtures.conformance import check_success, contract
from tests.fixtures.contract_tools import CONTRACT

PATHS = json.loads(CONTRACT.read_text())["paths"]


@pytest.mark.parametrize(("path", "method"), [(p, m) for p in PATHS for m in PATHS[p]])
@settings(max_examples=2, deadline=None, database=None, derandomize=True)
@given(data=st.data())
def test_positive_request_matches_route(path: str, method: str, data: st.DataObject) -> None:
    operation = contract()[path][method]
    case = data.draw(operation.as_strategy(generation_mode=schemathesis.GenerationMode.POSITIVE))
    kwargs = case.as_transport_kwargs(base_url="https://test")
    url = httpx.URL(kwargs["url"])
    assert url.host == "test"
    assert kwargs["method"].lower() == method
    assert compile_path(path)[0].fullmatch(url.path)


async def test_schema_rejects_an_incomplete_profile() -> None:
    request = httpx.Request("GET", "https://test/api/v1/me")
    response = httpx.Response(200, json={}, request=request)
    response.elapsed = timedelta()
    with pytest.raises(schemathesis.core.failures.Failure):
        await check_success(response)


async def test_empty_acceptance_rejects_an_unexpected_body() -> None:
    request = httpx.Request("POST", "https://test/api/v1/auth/password-reset/request")
    response = httpx.Response(202, json={"unexpected": True}, request=request)
    response.elapsed = timedelta()
    with pytest.raises(AssertionError):
        await check_success(response)


async def test_errors_must_be_documented_problem_details() -> None:
    request = httpx.Request("GET", "https://test/api/v1/me")
    plain = httpx.Response(404, json={"detail": "Not Found"}, request=request)
    with pytest.raises(AssertionError):
        await check_success(plain)
    wrong = httpx.Response(
        404,
        json={**problem_body(404, "not_found", None), "detail": "Not Found"},
        headers={"Content-Type": "application/problem+json"},
        request=request,
    )
    wrong.elapsed = timedelta()
    with pytest.raises(schemathesis.core.failures.Failure):
        await check_success(wrong)
