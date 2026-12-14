"""Route authorization matrix (rule B4, ``make check-auth``).

Every route is either public on purpose (listed in ``PUBLIC``) or has allowed and
denied cases in ``MATRIX``. A new route that is in neither fails this test, so no
endpoint can ship without its authorization tests (step 2.3).

Each ``MATRIX`` entry is executable: ``call`` builds one request that the
allowed user makes successfully, and the same request is then replayed with
every denied identity the route must refuse. The standard denials run for every
protected route; a route that needs a permission also refuses a role without
it, and an incident-scoped route also refuses another agency. Route-specific
denials (a wrong current password, a cross-site cookie write) are proven by the
tests the entry names.

The entries are checked against the routes themselves: the permission an entry
names must be the one the route's ``require()`` checks, and a route under
``{incident_id}`` must be incident-scoped, so an entry cannot skip a denial by
leaving a field out. A self-test runs every denial against guarded test routes
and proves the runner fails when a guard is missing.
"""

from __future__ import annotations

from dataclasses import dataclass
from collections.abc import AsyncIterator, Callable
from functools import partial
from typing import Annotated, Literal
from uuid import UUID

import re

import httpx
import pytest
from asgi_lifespan import LifespanManager
from fastapi import APIRouter, Depends, FastAPI, Request, Response
from fastapi.routing import APIRoute, iter_route_contexts
from rescuevision_api.core import access
from rescuevision_api.core.auth import Permission, Principal, RequirePermission, auth_services, current_principal, require
from rescuevision_api.core.db import Engines, ping_all
from rescuevision_api.main import Replacements
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncEngine
from starlette.routing import Mount, Route, WebSocketRoute

from tests.fixtures.app import build_app, make_settings, ok_probe
from tests.fixtures.database import IsolatedDatabase
from tests.fixtures.factories import Factory, RoleCode
from tests.fixtures.staff import signed_in

pytestmark = pytest.mark.authz

# Reachable without a session, by design.
PUBLIC: frozenset[tuple[str, str]] = frozenset(
    {
        ("GET", "/healthz"),
        ("GET", "/readyz"),
        ("GET", "/api/v1/openapi.json"),
        ("GET", "/api/v1/docs"),
        # Sign-in and the e-mailed single-use tokens (step 2.2): the credential is the body.
        ("POST", "/api/v1/auth/login"),
        ("POST", "/api/v1/auth/refresh"),
        ("POST", "/api/v1/auth/invitations/accept"),
        ("POST", "/api/v1/auth/password-reset/request"),
        ("POST", "/api/v1/auth/password-reset/confirm"),
    }
)


@dataclass(frozen=True, slots=True)
class World:
    """What a case needs to build its request: the incident and the home agency."""

    home_agency: UUID
    incident: UUID


@dataclass(frozen=True, slots=True)
class Call:
    path: str
    json: dict[str, object] | None = None
    # The query string, kept out of ``path`` so the path check stays exact.
    params: dict[str, str] | None = None


Denial = Literal[
    "no session", "forged token", "expired session", "suspended user", "wrong role", "other agency"
]
# Every protected route refuses these.
STANDARD_DENIALS: tuple[Denial, ...] = (
    "no session",
    "forged token",
    "expired session",
    "suspended user",
)


@dataclass(frozen=True)
class RouteCases:
    allowed: tuple[str, ...]
    denied: tuple[str, ...]
    call: Callable[[World], Call]
    ok_status: int
    # The role that is allowed; None means any active staff user.
    role: RoleCode = "FIELD_RESPONDER"
    permission: Permission | None = None
    incident_scoped: bool = False
    # A role that lacks ``permission``; required when ``permission`` is set.
    denied_role: RoleCode | None = None

    def denials(self) -> tuple[Denial, ...]:
        found: list[Denial] = list(STANDARD_DENIALS)
        if self.permission is not None:
            found.append("wrong role")
        if self.incident_scoped:
            found.append("other agency")
        return tuple(found)


# Allowed and denied cases. Route-specific denials are named after the tests in
# tests/api/test_sign_in.py that prove them.
MATRIX: dict[tuple[str, str], RouteCases] = {
    ("POST", "/api/v1/auth/logout"): RouteCases(
        allowed=("own web session from the console", "own mobile session by bearer"),
        denied=("cookie write from another origin", "revoked session"),
        call=lambda _w: Call("/api/v1/auth/logout", {}),
        ok_status=204,
    ),
    ("GET", "/api/v1/me"): RouteCases(
        allowed=("any active staff user",),
        denied=("idle web session", "wrong credential kind"),
        call=lambda _w: Call("/api/v1/me"),
        ok_status=200,
    ),
    ("PATCH", "/api/v1/me"): RouteCases(
        allowed=("own name, phone and password",),
        denied=("wrong current password", "role or other columns"),
        call=lambda _w: Call("/api/v1/me", {"full_name": "Renamed User"}),
        ok_status=200,
    ),
    ("GET", "/api/v1/incidents/{incident_id}/events"): RouteCases(
        allowed=("a member of the incident", "a historical incident's reader", "platform admin"),
        denied=("not a member, invited or withdrawn", "an audience the user is not in"),
        call=lambda w: Call(f"/api/v1/incidents/{w.incident}/events", params={"since": "0"}),
        ok_status=200,
        incident_scoped=True,
    ),
}


EXPECTED: dict[Denial, int] = {
    "no session": 401,
    "forged token": 401,
    "expired session": 401,
    "suspended user": 401,
    "wrong role": 403,
    "other agency": 404,
}
# Well formed, but no session has this id or secret.
FORGED = f"{UUID(int=1)}.{'A' * 43}"


def _operations_of(app: FastAPI) -> set[tuple[str, str]]:
    """Every (method, full path) the app serves, including routes of included routers.

    FastAPI keeps an included router as one lazy entry in ``app.routes``, so the
    routes are walked through ``iter_route_contexts``, which resolves prefixes.
    """
    found: set[tuple[str, str]] = set()
    for context in iter_route_contexts(app.routes):
        if isinstance(context.original_route, APIRoute | Route) and context.path:
            found.update((method, context.path) for method in context.methods or ())
    return {(m, p) for m, p in found if m != "HEAD"}


def _openapi_operations(app: FastAPI) -> set[tuple[str, str]]:
    paths: dict[str, dict[str, object]] = app.openapi()["paths"]
    return {(method.upper(), path) for path, item in paths.items() for method in item}


def _operations(environment: str) -> set[tuple[str, str]]:
    return _operations_of(build_app(make_settings(environment=environment)))


def _unaccounted(app: FastAPI) -> set[tuple[str, str]]:
    return _operations_of(app) - PUBLIC - MATRIX.keys()


def _required_permissions(app: FastAPI) -> dict[tuple[str, str], set[str]]:
    """The permissions each route's ``require()`` checks, read from its dependency tree."""
    found: dict[tuple[str, str], set[str]] = {}
    for context in iter_route_contexts(app.routes):
        route = context.route
        if not isinstance(route, APIRoute) or not context.path:
            continue
        permissions: set[str] = set()
        stack = [route.dependant]
        while stack:
            dependant = stack.pop()
            if isinstance(dependant.call, RequirePermission):
                permissions.add(dependant.call.permission)
            stack.extend(dependant.dependencies)
        for method in context.methods or ():
            found[(method, context.path)] = permissions
    return found


def _matrix_mismatches(
    app: FastAPI, matrix: dict[tuple[str, str], RouteCases]
) -> list[str]:
    problems: list[str] = []
    required = _required_permissions(app)
    for op, cases in matrix.items():
        declared = {cases.permission} if cases.permission is not None else set()
        if required.get(op, set()) != declared:
            problems.append(f"{op}: route requires {required.get(op)}, matrix says {declared}")
        if "{incident_id}" in op[1] and not cases.incident_scoped:
            problems.append(f"{op}: an incident route must be incident_scoped")
        if cases.permission is not None and cases.denied_role is None:
            problems.append(f"{op}: name a role without {cases.permission}")
    return problems


@pytest.mark.parametrize("environment", ["development", "test", "production"])
def test_every_route_is_public_on_purpose_or_in_the_matrix(environment: str) -> None:
    unaccounted = _unaccounted(build_app(make_settings(environment=environment)))
    assert not unaccounted, f"routes without authorization cases: {sorted(unaccounted)}"


def test_a_route_added_without_cases_fails_the_matrix() -> None:
    app = build_app(make_settings())
    dummy = APIRouter()

    @dummy.post("/api/v1/incidents/{incident_id}/dummy")
    async def resolve(user: Annotated[Principal, Depends(require("alert.resolve"))]) -> None:
        del user

    app.include_router(dummy)
    assert _unaccounted(app) == {("POST", "/api/v1/incidents/{incident_id}/dummy")}


def test_the_walk_sees_every_documented_operation() -> None:
    # Guards the walk itself: a FastAPI change that hid routes from it would
    # otherwise make the matrix pass while checking nothing.
    app = build_app(make_settings())
    documented = _openapi_operations(app)
    assert documented
    assert documented <= _operations_of(app)


def test_the_matrix_names_no_route_that_does_not_exist() -> None:
    assert not MATRIX.keys() - _operations("test")
    assert not MATRIX.keys() & PUBLIC


def test_every_matrix_entry_has_allowed_and_denied_cases() -> None:
    incomplete = [op for op, cases in MATRIX.items() if not cases.allowed or not cases.denied]
    assert not incomplete


def test_each_entry_matches_its_route_permission_and_scope() -> None:
    assert _matrix_mismatches(build_app(make_settings()), MATRIX) == []


def test_a_missing_permission_or_scope_in_an_entry_is_caught() -> None:
    app = build_app(make_settings())
    app.include_router(GUARDED)
    loose = {
        op: RouteCases(
            allowed=c.allowed, denied=c.denied, call=c.call, ok_status=c.ok_status, role=c.role
        )
        for op, c in GUARDED_MATRIX.items()
    }
    problems = _matrix_mismatches(app, loose)
    assert any("requires {'mission.create'}" in p for p in problems)
    assert any("incident_scoped" in p for p in problems)
    assert any("requires {'agency.manage'}" in p for p in problems)


def test_a_route_that_needs_a_permission_names_a_role_without_it() -> None:
    missing = [
        op for op, cases in MATRIX.items() if cases.permission and cases.denied_role is None
    ]
    assert not missing


def test_no_mounts_or_websockets_hide_from_the_matrix() -> None:
    app = build_app(make_settings())
    hidden = [
        c.original_route
        for c in iter_route_contexts(app.routes)
        if isinstance(c.original_route, Mount | WebSocketRoute)
    ]
    assert not hidden, "walk mounted apps and websockets in the matrix before adding them"


def test_production_hides_the_interactive_docs() -> None:
    operations = _operations("production")
    assert ("GET", "/api/v1/docs") not in operations
    assert ("GET", "/api/v1/openapi.json") not in operations


# --- Running every case against the real database --------------------------------


def _cases() -> list[object]:
    params: list[object] = []
    for op, cases in sorted(MATRIX.items()):
        params.append(pytest.param(op, None, id=f"{op[0]} {op[1]} allowed"))
        params.extend(
            pytest.param(op, denial, id=f"{op[0]} {op[1]} {denial}") for denial in cases.denials()
        )
    return params


async def _headers_for(
    denial: Denial | None,
    cases: RouteCases,
    world: World,
    client: httpx.AsyncClient,
    factory: Factory,
    owner: AsyncEngine,
) -> dict[str, str]:
    if denial == "no session":
        return {}
    if denial == "forged token":
        return {"Authorization": f"Bearer {FORGED}"}
    if denial == "wrong role":
        if cases.denied_role is None:
            msg = "a permission route must name a role without the permission"
            raise AssertionError(msg)
        user = await signed_in(
            client, factory, agency_id=_agency_for(cases.denied_role, world), role=cases.denied_role
        )
        return user.headers
    agency = await factory.agency() if denial == "other agency" else world.home_agency
    user = await signed_in(client, factory, agency_id=_agency_for(cases.role, world, agency), role=cases.role)
    async with owner.begin() as conn:
        if denial == "expired session":
            await conn.execute(
                text(
                    "UPDATE platform.staff_sessions"
                    " SET access_expires_at = now() - interval '1 second' WHERE user_id = :u"
                ),
                {"u": user.user_id},
            )
        elif denial == "suspended user":
            await conn.execute(
                text("UPDATE users SET status = 'SUSPENDED' WHERE id = :u"), {"u": user.user_id}
            )
    return user.headers


def _agency_for(role: RoleCode, world: World, agency: UUID | None = None) -> UUID | None:
    # The platform admin belongs to no agency (users_platform_admin_has_no_agency).
    if role == "PLATFORM_ADMIN":
        return None
    return agency if agency is not None else world.home_agency


class WrongRouteError(AssertionError):
    """A case's request does not go to the route the case is filed under."""


def _check_call(operation: tuple[str, str], call: Call, world: World) -> None:
    """The request must hit exactly the operation's path template, with the
    world's incident in ``{incident_id}``: otherwise a case could pass by
    calling another (guarded) route (N1 of the retest)."""
    pattern = re.sub(r"\\\{(\w+)\\\}", r"(?P<\1>[^/]+)", re.escape(operation[1]))
    match = re.fullmatch(pattern, call.path)
    if match is None:
        msg = f"{operation}: the case calls {call.path}"
        raise WrongRouteError(msg)
    incident = match.groupdict().get("incident_id")
    if incident is not None and incident != str(world.incident):
        msg = f"{operation}: the case calls incident {incident}, not the test's own"
        raise WrongRouteError(msg)


async def _run(
    operation: tuple[str, str],
    cases: RouteCases,
    denial: Denial | None,
    client: httpx.AsyncClient,
    factory: Factory,
    owner: AsyncEngine,
) -> httpx.Response:
    home = await factory.agency()
    world = World(home_agency=home, incident=await factory.incident(lead_agency_id=home))
    call = cases.call(world)
    _check_call(operation, call, world)
    headers = await _headers_for(denial, cases, world, client, factory, owner)
    return await client.request(
        operation[0], call.path, json=call.json, params=call.params, headers=headers
    )


@pytest.mark.parametrize(("operation", "denial"), _cases())
async def test_matrix_case(
    operation: tuple[str, str],
    denial: Denial | None,
    db_client: httpx.AsyncClient,
    factory: Factory,
    owner: AsyncEngine,
) -> None:
    cases = MATRIX[operation]
    response = await _run(operation, cases, denial, db_client, factory, owner)
    expected = cases.ok_status if denial is None else EXPECTED[denial]
    assert response.status_code == expected, response.text


# --- The runner itself: every denial branch, against guarded and unguarded routes ----

GUARDED = APIRouter(prefix="/api/v1/_matrix")
UNGUARDED = APIRouter(prefix="/api/v1/_matrix_unguarded")


@GUARDED.post("/incidents/{incident_id}/act", status_code=204)
async def guarded_act(
    incident_id: UUID,
    request: Request,
    user: Annotated[Principal, Depends(require("mission.create"))],
) -> Response:
    async with auth_services(request).db.as_user(user.user_id) as session:
        await access.participating_agency(session, user, incident_id)
    return Response(status_code=204)


@GUARDED.post("/agencies", status_code=204)
async def guarded_admin(
    user: Annotated[Principal, Depends(require("agency.manage"))],
) -> Response:
    del user
    return Response(status_code=204)


@UNGUARDED.post("/incidents/{incident_id}/act", status_code=204)
async def unguarded_act(
    incident_id: UUID, user: Annotated[Principal, Depends(current_principal)]
) -> Response:
    del incident_id, user
    return Response(status_code=204)


@UNGUARDED.post("/agencies", status_code=204)
async def unguarded_admin(user: Annotated[Principal, Depends(current_principal)]) -> Response:
    del user
    return Response(status_code=204)


def _act(prefix: str) -> Callable[[World], Call]:
    return lambda w: Call(f"{prefix}/incidents/{w.incident}/act")


GUARDED_MATRIX: dict[tuple[str, str], RouteCases] = {
    ("POST", "/api/v1/_matrix/incidents/{incident_id}/act"): RouteCases(
        allowed=("commander of the lead agency",),
        denied=(),
        call=_act("/api/v1/_matrix"),
        ok_status=204,
        role="COMMANDER",
        permission="mission.create",
        incident_scoped=True,
        denied_role="FIELD_RESPONDER",
    ),
    ("POST", "/api/v1/_matrix/agencies"): RouteCases(
        allowed=("platform admin",),
        denied=(),
        call=lambda _w: Call("/api/v1/_matrix/agencies"),
        ok_status=204,
        role="PLATFORM_ADMIN",
        permission="agency.manage",
        denied_role="COMMANDER",
    ),
}
# The platform admin holds every permission but takes part in no incident (OD-27).
ADMIN_ACTS = RouteCases(
    allowed=(),
    denied=(),
    call=_act("/api/v1/_matrix"),
    ok_status=204,
    role="COMMANDER",
    permission="mission.create",
    incident_scoped=True,
    denied_role="PLATFORM_ADMIN",
)


@pytest.fixture
async def matrix_client(
    database: IsolatedDatabase, engines: Engines, fakes: Replacements
) -> AsyncIterator[httpx.AsyncClient]:
    app = build_app(
        database.settings(),
        {"database": partial(ping_all, (engines.app, engines.citizen), 10), "storage": ok_probe},
        fakes=fakes,
    )
    app.include_router(GUARDED)
    app.include_router(UNGUARDED)
    async with (
        LifespanManager(app) as manager,
        httpx.AsyncClient(
            transport=httpx.ASGITransport(app=manager.app), base_url="https://test"
        ) as http,
    ):
        yield http


# Written out by hand, not derived from denials(), so that a change which drops
# a denial from denials() fails here instead of silently testing less (N3).
GUARDED_DENIALS: dict[tuple[str, str], tuple[Denial, ...]] = {
    ("POST", "/api/v1/_matrix/incidents/{incident_id}/act"): (
        "no session",
        "forged token",
        "expired session",
        "suspended user",
        "wrong role",
        "other agency",
    ),
    ("POST", "/api/v1/_matrix/agencies"): (
        "no session",
        "forged token",
        "expired session",
        "suspended user",
        "wrong role",
    ),
}


def test_the_guarded_routes_get_exactly_the_denials_written_out() -> None:
    assert GUARDED_DENIALS.keys() == GUARDED_MATRIX.keys()
    for op, cases in GUARDED_MATRIX.items():
        assert cases.denials() == GUARDED_DENIALS[op]


def _self_test_cases() -> list[object]:
    params: list[object] = []
    for op, cases in GUARDED_MATRIX.items():
        params.append(pytest.param(op, cases, None, id=f"{op[1]} allowed"))
        params.extend(
            pytest.param(op, cases, d, id=f"{op[1]} {d}") for d in GUARDED_DENIALS[op]
        )
    params.append(pytest.param(next(iter(GUARDED_MATRIX)), ADMIN_ACTS, "wrong role", id="admin acts"))
    return params


@pytest.mark.parametrize(("operation", "cases", "denial"), _self_test_cases())
async def test_the_runner_runs_every_denial_against_a_guarded_route(
    operation: tuple[str, str],
    cases: RouteCases,
    denial: Denial | None,
    matrix_client: httpx.AsyncClient,
    factory: Factory,
    owner: AsyncEngine,
) -> None:
    response = await _run(operation, cases, denial, matrix_client, factory, owner)
    expected = cases.ok_status if denial is None else EXPECTED[denial]
    assert response.status_code == expected, response.text


UNGUARDED_TWINS: tuple[tuple[tuple[str, str], Denial], ...] = (
    (("POST", "/api/v1/_matrix_unguarded/incidents/{incident_id}/act"), "wrong role"),
    (("POST", "/api/v1/_matrix_unguarded/incidents/{incident_id}/act"), "other agency"),
    (("POST", "/api/v1/_matrix_unguarded/agencies"), "wrong role"),
)


def _unguarded_cases(operation: tuple[str, str]) -> RouteCases:
    """The guarded twin's cases, pointed at the same route without its guard."""
    guarded = GUARDED_MATRIX[(operation[0], operation[1].replace("_matrix_unguarded", "_matrix"))]
    path = operation[1]
    return RouteCases(
        allowed=guarded.allowed,
        denied=guarded.denied,
        call=lambda w: Call(path.replace("{incident_id}", str(w.incident))),
        ok_status=204,
        role=guarded.role,
        permission=guarded.permission,
        incident_scoped=guarded.incident_scoped,
        denied_role=guarded.denied_role,
    )


@pytest.mark.parametrize(("operation", "denial"), UNGUARDED_TWINS)
async def test_the_runner_fails_a_route_without_its_guard(
    operation: tuple[str, str],
    denial: Denial,
    matrix_client: httpx.AsyncClient,
    factory: Factory,
    owner: AsyncEngine,
) -> None:
    cases = _unguarded_cases(operation)
    response = await _run(operation, cases, denial, matrix_client, factory, owner)
    # Without its guard the route lets the denied identity through, so the
    # matrix case (which expects EXPECTED[denial]) would fail: the missing
    # guard is visible.
    assert response.status_code == 204, response.text


async def test_the_runner_refuses_a_case_that_calls_another_route(
    matrix_client: httpx.AsyncClient, factory: Factory, owner: AsyncEngine
) -> None:
    # N1: the unguarded route filed with its guarded twin's call would
    # otherwise pass every denial by testing the twin.
    operation = ("POST", "/api/v1/_matrix_unguarded/incidents/{incident_id}/act")
    swapped = GUARDED_MATRIX[("POST", "/api/v1/_matrix/incidents/{incident_id}/act")]
    with pytest.raises(WrongRouteError, match="the case calls"):
        await _run(operation, swapped, "other agency", matrix_client, factory, owner)


def test_a_case_must_call_the_tests_own_incident() -> None:
    world = World(home_agency=UUID(int=1), incident=UUID(int=2))
    operation = ("POST", "/api/v1/_matrix/incidents/{incident_id}/act")
    _check_call(operation, Call(f"/api/v1/_matrix/incidents/{world.incident}/act"), world)
    with pytest.raises(WrongRouteError, match="not the test's own"):
        _check_call(operation, Call(f"/api/v1/_matrix/incidents/{UUID(int=3)}/act"), world)
    with pytest.raises(WrongRouteError, match="the case calls"):
        _check_call(("GET", "/api/v1/me"), Call("/api/v1/me/extra"), world)
