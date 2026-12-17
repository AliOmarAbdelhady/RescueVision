"""Rule B2: every route refuses query keys it does not declare, after auth."""

from __future__ import annotations

import json

import httpx
import pytest
from fastapi.routing import APIRoute, iter_route_contexts
from rescuevision_api.core.clock import FixedClock
from rescuevision_api.core.query_keys import declared_query_keys
from rescuevision_api.core.ratelimit import RateLimiter
from rescuevision_api.main import build_routes

from tests.fixtures.contract_tools import CONTRACT
from tests.fixtures.factories import Factory
from tests.fixtures.limits import UnlimitedLimiter
from tests.fixtures.staff import signed_in


@pytest.fixture
def limiter(clock: FixedClock) -> RateLimiter:
    return UnlimitedLimiter(clock.monotonic_ns)


def _refused_key(response: httpx.Response, key: str) -> None:
    assert response.status_code == 422, response.text
    body = response.json()
    assert body["code"] == "invalid_input"
    assert {"loc": ["query", key], "type": "extra_forbidden"} in body["errors"]


async def test_a_route_without_query_parameters_refuses_an_unknown_key(
    db_client: httpx.AsyncClient, factory: Factory
) -> None:
    agency = await factory.agency()
    user = await signed_in(db_client, factory, agency_id=agency, role="FIELD_RESPONDER")
    allowed = await db_client.get("/api/v1/me", headers=user.headers)
    assert allowed.status_code == 200, allowed.text
    _refused_key(await db_client.get("/api/v1/me?cache=1", headers=user.headers), "cache")


async def test_a_route_with_a_query_model_refuses_an_unknown_key(
    db_client: httpx.AsyncClient, factory: Factory
) -> None:
    agency = await factory.agency()
    user = await signed_in(db_client, factory, agency_id=agency, role="COMMANDER")
    allowed = await db_client.get("/api/v1/incidents", params={"limit": 5}, headers=user.headers)
    assert allowed.status_code == 200, allowed.text
    refused = await db_client.get(
        "/api/v1/incidents", params={"limit": 5, "page": 2}, headers=user.headers
    )
    _refused_key(refused, "page")


async def test_a_route_with_plain_query_parameters_refuses_an_unknown_key(
    db_client: httpx.AsyncClient, factory: Factory
) -> None:
    agency = await factory.agency()
    incident = await factory.incident(lead_agency_id=agency)
    user = await signed_in(db_client, factory, agency_id=agency, role="COMMANDER")
    url = f"/api/v1/incidents/{incident}/damage-summary"
    allowed = await db_client.get(url, headers=user.headers)
    assert allowed.status_code == 200, allowed.text
    _refused_key(await db_client.get(url, params={"x": "1"}, headers=user.headers), "x")


async def test_the_key_check_runs_before_authentication(db_client: httpx.AsyncClient) -> None:
    # Documented order (core/query_keys.py): query names are public anyway.
    _refused_key(await db_client.get("/api/v1/me?cache=1"), "cache")
    assert (await db_client.get("/api/v1/me")).status_code == 401


async def test_the_event_catch_up_accepts_its_documented_cursor_keys(
    db_client: httpx.AsyncClient, factory: Factory
) -> None:
    agency = await factory.agency()
    incident = await factory.incident(lead_agency_id=agency)
    user = await signed_in(db_client, factory, agency_id=agency, role="COMMANDER")
    url = f"/api/v1/incidents/{incident}/events"
    caught_up = await db_client.get(url, params={"since": 0, "limit": 10}, headers=user.headers)
    assert caught_up.status_code == 200, caught_up.text
    _refused_key(
        await db_client.get(url, params={"since": 0, "cursor": "0"}, headers=user.headers),
        "cursor",
    )


def test_every_route_accepts_exactly_its_documented_query_keys() -> None:
    # The live stream's ``after`` cannot be opened here; this ties every
    # route's accepted keys, EV-01 included, to the published contract.
    paths = json.loads(CONTRACT.read_text())["paths"]
    checked = 0
    for context in iter_route_contexts(build_routes().routes):
        route = context.original_route
        if not isinstance(route, APIRoute) or context.path not in paths:
            continue
        for method in context.methods or ():
            parameters = paths[context.path][method.lower()].get("parameters", [])
            documented = {p["name"] for p in parameters if p["in"] == "query"}
            assert declared_query_keys(route.dependant) == documented, (method, context.path)
            checked += 1
    assert checked == sum(len(item) for item in paths.values())
    events = paths["/api/v1/incidents/{incident_id}/events"]["get"]["parameters"]
    assert {"since", "after", "limit"} <= {p["name"] for p in events if p["in"] == "query"}
