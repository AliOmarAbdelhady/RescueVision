"""Schemathesis over the whole OpenAPI document against the real app (step 10.4, T6).

Every operation in ``contracts/openapi.json`` gets positive and negative
requests generated from its own schema, sent through the app with a real
PostGIS database and a signed-in user: a commander of a live incident for
routes under ``{incident_id}`` (the real incident's id is used, so those
requests reach the handlers' own checks) and a platform administrator for the
rest. Other path ids are random, so most of those requests end in 404.

The database client's response hook (``tests/fixtures/conformance.py``)
validates every answer against the contract: successes against their
declared body, failures as documented problem details. On top of that no
request may cause a server error, and a negative request may never succeed.

What this does not prove: deep state-dependent paths (a random building id
is never a real building), or anything about the deployed edge. Those are
covered by the per-domain API tests and tests/api/test_edge_privacy.py.
"""

from __future__ import annotations

import json
from typing import Any
from uuid import UUID

import httpx
import pytest
from hypothesis import HealthCheck, Phase, given, settings
from rescuevision_api.core.clock import FixedClock
from rescuevision_api.core.ratelimit import RateLimiter
from schemathesis import Case, GenerationMode
from schemathesis.core.parameters import ParameterLocation

from tests.fixtures.conformance import contract
from tests.fixtures.contract_tools import CONTRACT
from tests.fixtures.factories import Factory
from tests.fixtures.limits import UnlimitedLimiter
from tests.fixtures.staff import signed_in

PATHS: dict[str, Any] = json.loads(CONTRACT.read_text())["paths"]
OPERATIONS = [(path, method) for path in PATHS for method in PATHS[path]]
EXAMPLES = 3
# Generated header values httpx cannot put on the wire are not requests.
_ASCII_HEADER = frozenset(range(0x20, 0x7F))


@pytest.fixture
def limiter(clock: FixedClock) -> RateLimiter:
    """Many requests from one account; the real limits are tested in test_rate_limits.py."""
    return UnlimitedLimiter(clock.monotonic_ns)


def generated(path: str, method: str, mode: GenerationMode) -> list[Case[Any]]:
    """``EXAMPLES`` deterministic cases of one operation in one generation mode."""
    found: list[Case[Any]] = []

    @settings(
        max_examples=EXAMPLES,
        deadline=None,
        database=None,
        derandomize=True,
        phases=[Phase.explicit, Phase.generate],
        suppress_health_check=list(HealthCheck),
    )
    @given(case=contract()[path][method.upper()].as_strategy(generation_mode=mode))
    def collect(case: Case[Any]) -> None:
        found.append(case)

    collect()
    return found


def _sendable(kwargs: dict[str, Any]) -> bool:
    return all(
        all(ord(c) in _ASCII_HEADER for c in str(value)) for value in kwargs["headers"].values()
    )


def _has_inputs(path: str, method: str) -> bool:
    operation = PATHS[path][method]
    return bool(operation.get("parameters")) or "requestBody" in operation


def _negated(case: Case[Any]) -> set[ParameterLocation]:
    components = case.meta.components if case.meta else {}
    return {loc for loc, info in components.items() if info.mode is GenerationMode.NEGATIVE}


def _documented_query(path: str, method: str) -> set[str]:
    parameters = PATHS[path][method].get("parameters", [])
    return {p["name"] for p in parameters if p["in"] == "query"}


def _prepared(case: Case[Any], path: str, method: str, incident: UUID) -> tuple[Case[Any], bool]:
    """The case as sent, and whether it must be refused.

    A valid path keeps the live incident, so the request reaches the handler.
    Query keys the operation does not document are dropped: a route without a
    query model ignores them (reported to the lead as a B2 question), so a
    case whose only negative part was such a key is not classified.
    """
    negated = _negated(case)
    path_parameters = dict(case.path_parameters or {})
    if "incident_id" in path_parameters and ParameterLocation.PATH not in negated:
        case.path_parameters = {**path_parameters, "incident_id": str(incident)}
    query = dict(case.query or {})
    known = _documented_query(path, method)
    dropped = {key for key in query if key not in known}
    if dropped:
        case.query = {k: v for k, v in query.items() if k in known}
    must_refuse = bool(negated) and not (dropped and negated == {ParameterLocation.QUERY})
    return case, must_refuse


async def _send(
    client: httpx.AsyncClient, case: Case[Any], headers: dict[str, str]
) -> httpx.Response | None:
    kwargs = case.as_transport_kwargs(base_url="https://test")
    if not _sendable(kwargs):
        return None
    kwargs["headers"] = {**kwargs["headers"], **headers}
    kwargs.pop("cookies", None)
    if isinstance(kwargs.get("data"), bytes | str):
        kwargs["content"] = kwargs.pop("data")
    return await client.request(**kwargs)


@pytest.mark.parametrize(
    ("path", "method"), [pytest.param(p, m, id=f"{m.upper()} {p}") for p, m in OPERATIONS]
)
async def test_generated_requests_get_documented_answers(
    path: str, method: str, db_client: httpx.AsyncClient, factory: Factory
) -> None:
    agency = await factory.agency()
    incident = await factory.incident(lead_agency_id=agency)
    if "{incident_id}" in path:
        user = await signed_in(db_client, factory, agency_id=agency, role="COMMANDER")
    else:
        user = await signed_in(db_client, factory, agency_id=None, role="PLATFORM_ADMIN")
    sent = 0
    modes = [GenerationMode.POSITIVE]
    if _has_inputs(path, method):
        modes.append(GenerationMode.NEGATIVE)
    for mode in modes:
        for generated_case in generated(path, method, mode):
            case, must_refuse = _prepared(generated_case, path, method, incident)
            response = await _send(db_client, case, user.headers)
            if response is None:
                continue
            sent += 1
            # 503 is a documented refusal of an unavailable dependency (B6, B10),
            # such as the SMS sender the test app does not configure.
            assert response.status_code < 500 or response.status_code == 503, (
                case.as_curl_command(),
                response.text,
            )
            if must_refuse:
                assert not response.is_success, (case.as_curl_command(), response.status_code)
    assert sent > 0, f"no generated request for {method.upper()} {path} could be sent"
