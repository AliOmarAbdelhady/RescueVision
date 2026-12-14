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
"""

from __future__ import annotations

from dataclasses import dataclass
from collections.abc import Callable
from typing import Annotated, Literal
from uuid import UUID

import httpx
import pytest
from fastapi import APIRouter, Depends, FastAPI
from fastapi.routing import APIRoute, iter_route_contexts
from rescuevision_api.core.auth import Principal, require
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncEngine
from starlette.routing import Mount, Route, WebSocketRoute

from tests.fixtures.app import build_app, make_settings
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
    permission: str | None = None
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
        user = await signed_in(client, factory, agency_id=world.home_agency, role=cases.denied_role)
        return user.headers
    agency = await factory.agency() if denial == "other agency" else world.home_agency
    user = await signed_in(client, factory, agency_id=agency, role=cases.role)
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


@pytest.mark.parametrize(("operation", "denial"), _cases())
async def test_matrix_case(
    operation: tuple[str, str],
    denial: Denial | None,
    db_client: httpx.AsyncClient,
    factory: Factory,
    owner: AsyncEngine,
) -> None:
    cases = MATRIX[operation]
    home = await factory.agency()
    world = World(home_agency=home, incident=await factory.incident(lead_agency_id=home))
    call = cases.call(world)
    headers = await _headers_for(denial, cases, world, db_client, factory, owner)
    response = await db_client.request(operation[0], call.path, json=call.json, headers=headers)
    expected = cases.ok_status if denial is None else EXPECTED[denial]
    assert response.status_code == expected, response.text
