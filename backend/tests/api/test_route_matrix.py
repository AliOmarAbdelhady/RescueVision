"""Route authorization matrix (rule B4, ``make check-auth``).

Every route is either public on purpose (listed in ``PUBLIC``) or has allowed and
denied cases in ``MATRIX``. A new route that is in neither fails this test, so no
endpoint can ship without its authorization tests. Step 2.3 fills ``MATRIX`` and
runs each case; until then there are no protected routes.
"""

from __future__ import annotations

from dataclasses import dataclass

import pytest
from fastapi.routing import APIRoute
from starlette.routing import Mount, Route, WebSocketRoute

from tests.fixtures.app import build_app, make_settings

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


@dataclass(frozen=True)
class RouteCases:
    allowed: tuple[str, ...]
    denied: tuple[str, ...]


# Allowed and denied cases, named after the tests in tests/api/test_sign_in.py
# that prove them; step 2.3 runs every case from this table.
MATRIX: dict[tuple[str, str], RouteCases] = {
    ("POST", "/api/v1/auth/logout"): RouteCases(
        allowed=("own web session from the console", "own mobile session by bearer"),
        denied=("no session", "cookie write from another origin", "revoked or expired session"),
    ),
    ("GET", "/api/v1/me"): RouteCases(
        allowed=("any active staff user",),
        denied=("no session", "suspended user", "idle web session", "wrong credential kind"),
    ),
    ("PATCH", "/api/v1/me"): RouteCases(
        allowed=("own name, phone and password",),
        denied=("no session", "wrong current password", "role or other columns"),
    ),
}


def _operations(environment: str) -> set[tuple[str, str]]:
    app = build_app(make_settings(environment=environment))
    found: set[tuple[str, str]] = set()
    for route in app.routes:
        if isinstance(route, APIRoute | Route):
            found.update((method, route.path) for method in route.methods or ())
    return {(m, p) for m, p in found if m != "HEAD"}


@pytest.mark.parametrize("environment", ["development", "test", "production"])
def test_every_route_is_public_on_purpose_or_in_the_matrix(environment: str) -> None:
    unaccounted = _operations(environment) - PUBLIC - MATRIX.keys()
    assert not unaccounted, f"routes without authorization cases: {sorted(unaccounted)}"


def test_every_matrix_entry_has_allowed_and_denied_cases() -> None:
    incomplete = [op for op, cases in MATRIX.items() if not cases.allowed or not cases.denied]
    assert not incomplete


def test_no_mounts_or_websockets_hide_from_the_matrix() -> None:
    app = build_app(make_settings())
    hidden = [r for r in app.routes if isinstance(r, Mount | WebSocketRoute)]
    assert not hidden, "walk mounted apps and websockets in the matrix before adding them"


def test_production_hides_the_interactive_docs() -> None:
    operations = _operations("production")
    assert ("GET", "/api/v1/docs") not in operations
    assert ("GET", "/api/v1/openapi.json") not in operations
