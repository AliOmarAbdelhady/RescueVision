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

import re
from collections.abc import AsyncIterator, Callable
from dataclasses import dataclass, replace
from functools import partial
from typing import Annotated, Literal
from uuid import UUID, uuid4

import httpx
import pytest
from asgi_lifespan import LifespanManager
from fastapi import APIRouter, Depends, FastAPI, Request, Response
from fastapi.routing import APIRoute, iter_route_contexts
from rescuevision_api.core import access
from rescuevision_api.core.auth import (
    Permission,
    Principal,
    RequirePermission,
    auth_services,
    current_principal,
    require,
)
from rescuevision_api.core.db import Engines, ping_all
from rescuevision_api.main import Replacements
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncEngine
from starlette.routing import Mount, Route, WebSocketRoute

from tests.fixtures import buildings
from tests.fixtures.analysis import raster
from tests.fixtures.app import build_app, make_settings, ok_probe
from tests.fixtures.citizens import CITIZEN_MATRIX, CITIZEN_REQUEST_MATRIX
from tests.fixtures.database import IsolatedDatabase
from tests.fixtures.detections import sample
from tests.fixtures.factories import Factory, RoleCode
from tests.fixtures.incidents import CREATE, ZONE
from tests.fixtures.intake import reports
from tests.fixtures.rules import RULE
from tests.fixtures.staff import enrollment_code, signed_in

pytestmark = pytest.mark.authz

# Reachable without a session, by design.
PUBLIC: frozenset[tuple[str, str]] = frozenset(
    {
        # Authenticated by RV-Signature HMAC header instead of a user session (OD-37).
        ("POST", "/api/v1/integrations/utility/power-states"),
        ("POST", "/api/v1/citizen/auth/otp/request"),
        ("POST", "/api/v1/citizen/auth/otp/verify"),
        ("GET", "/healthz"),
        ("GET", "/readyz"),
        ("GET", "/api/v1/openapi.json"),
        ("GET", "/api/v1/docs"),
        # Sign-in and the e-mailed single-use tokens (step 2.2): the credential is the body.
        ("POST", "/api/v1/auth/login"),
        ("POST", "/api/v1/auth/mfa/verify"),
        ("POST", "/api/v1/auth/refresh"),
        ("POST", "/api/v1/auth/invitations/accept"),
        ("POST", "/api/v1/auth/password-reset/request"),
        ("POST", "/api/v1/auth/password-reset/confirm"),
    }
)


@dataclass(frozen=True, slots=True)
class World:
    """What a case needs to build its request: the incident, the home agency,
    and three field responders of the home agency (active, suspended, invited)
    for the user-administration routes to act on."""

    home_agency: UUID
    incident: UUID
    colleague: UUID
    suspended_colleague: UUID
    invited_colleague: UUID
    team: UUID
    vehicle: UUID
    member: UUID
    guest: UUID
    zone: UUID
    mission: UUID
    assignment: UUID
    sos: UUID
    device: UUID
    capture: UUID
    track: UUID
    detection: int
    request: UUID
    original: UUID
    citizen: UUID
    case: UUID
    facility: UUID
    image: UUID
    model: UUID
    job: UUID
    building: UUID
    assessment: UUID
    report: UUID
    profile: UUID
    rule: UUID
    route: UUID
    alert: UUID
    hazard: UUID
    asset: UUID
    segment: int
    intent: UUID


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
    alternate: Permission | None = None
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
    ("POST", "/api/v1/me/mfa/enroll"): RouteCases(
        allowed=("unenrolled staff",),
        denied=("invalid session",),
        call=lambda _w: Call("/api/v1/me/mfa/enroll"),
        ok_status=200,
    ),
    ("POST", "/api/v1/me/mfa/confirm"): RouteCases(
        allowed=("pending enrollment",),
        denied=("invalid session",),
        call=lambda _w: Call("/api/v1/me/mfa/confirm", {"code": "000000"}),
        ok_status=200,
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
    # Agencies, users, roles and the audit log (step 3.1). Route-specific denials
    # are proven by the tests of tests/api/test_admin.py they name.
    ("GET", "/api/v1/teams"): RouteCases(
        allowed=("staff in scope",),
        denied=("unavailable without a session",),
        call=lambda w: Call("/api/v1/teams"),
        ok_status=200,
    ),
    ("POST", "/api/v1/teams"): RouteCases(
        allowed=("own agency administrator",),
        denied=("caller without team.manage",),
        call=lambda w: Call("/api/v1/teams", {"name": "Unit A", "team_type": "POLICE_PATROL"}),
        ok_status=201,
        role="AGENCY_ADMIN",
        permission="team.manage",
        denied_role="COMMANDER",
    ),
    ("PATCH", "/api/v1/teams/{team_id}"): RouteCases(
        allowed=("own agency administrator",),
        denied=("caller without team.manage",),
        call=lambda w: Call(f"/api/v1/teams/{w.team}", {"status": "OFF_DUTY"}),
        ok_status=200,
        role="AGENCY_ADMIN",
        permission="team.manage",
        denied_role="COMMANDER",
    ),
    ("GET", "/api/v1/teams/{team_id}/members"): RouteCases(
        allowed=("staff in scope",),
        denied=("unavailable without a session",),
        call=lambda w: Call(f"/api/v1/teams/{w.team}/members"),
        ok_status=200,
    ),
    ("POST", "/api/v1/teams/{team_id}/members"): RouteCases(
        allowed=("own agency administrator",),
        denied=("caller without team.manage",),
        call=lambda w: Call(f"/api/v1/teams/{w.team}/members", {"user_id": str(w.colleague)}),
        ok_status=201,
        role="AGENCY_ADMIN",
        permission="team.manage",
        denied_role="COMMANDER",
    ),
    ("PATCH", "/api/v1/teams/{team_id}/members/{user_id}"): RouteCases(
        allowed=("own agency administrator",),
        denied=("caller without team.manage",),
        call=lambda w: Call(f"/api/v1/teams/{w.team}/members/{w.member}", {"is_leader": True}),
        ok_status=200,
        role="AGENCY_ADMIN",
        permission="team.manage",
        denied_role="COMMANDER",
    ),
    ("POST", "/api/v1/teams/{team_id}/members/{user_id}/remove"): RouteCases(
        allowed=("own agency administrator",),
        denied=("caller without team.manage",),
        call=lambda w: Call(f"/api/v1/teams/{w.team}/members/{w.member}/remove"),
        ok_status=200,
        role="AGENCY_ADMIN",
        permission="team.manage",
        denied_role="COMMANDER",
    ),
    ("GET", "/api/v1/vehicles"): RouteCases(
        allowed=("staff in scope",),
        denied=("unavailable without a session",),
        call=lambda w: Call("/api/v1/vehicles"),
        ok_status=200,
    ),
    ("POST", "/api/v1/vehicles"): RouteCases(
        allowed=("own agency administrator",),
        denied=("caller without team.manage",),
        call=lambda w: Call("/api/v1/vehicles", {"call_sign": "Alpha", "vehicle_type": "BOAT"}),
        ok_status=201,
        role="AGENCY_ADMIN",
        permission="team.manage",
        denied_role="COMMANDER",
    ),
    ("PATCH", "/api/v1/vehicles/{vehicle_id}"): RouteCases(
        allowed=("own agency administrator",),
        denied=("caller without team.manage",),
        call=lambda w: Call(f"/api/v1/vehicles/{w.vehicle}", {"team_id": str(w.team)}),
        ok_status=200,
        role="AGENCY_ADMIN",
        permission="team.manage",
        denied_role="COMMANDER",
    ),
    ("GET", "/api/v1/incidents/{incident_id}/assignments"): RouteCases(
        allowed=("incident manager in scope",),
        denied=("caller without incident.assign",),
        call=lambda w: Call(f"/api/v1/incidents/{w.incident}/assignments"),
        ok_status=200,
        role="COMMANDER",
        permission="incident.assign",
        denied_role="FIELD_RESPONDER",
        incident_scoped=True,
    ),
    ("GET", "/api/v1/incidents/{incident_id}/assignment-candidates"): RouteCases(
        allowed=("incident manager in scope",),
        denied=("caller without incident.assign",),
        call=lambda w: Call(f"/api/v1/incidents/{w.incident}/assignment-candidates"),
        ok_status=200,
        role="COMMANDER",
        permission="incident.assign",
        denied_role="FIELD_RESPONDER",
        incident_scoped=True,
    ),
    ("POST", "/api/v1/incidents/{incident_id}/assignments"): RouteCases(
        allowed=("incident manager assigns own agency staff",),
        denied=("caller without incident.assign",),
        call=lambda w: Call(
            f"/api/v1/incidents/{w.incident}/assignments",
            {"user_id": str(w.colleague), "mode": "DIRECT"},
        ),
        ok_status=201,
        role="COMMANDER",
        permission="incident.assign",
        denied_role="FIELD_RESPONDER",
        incident_scoped=True,
    ),
    ("POST", "/api/v1/incidents/{incident_id}/assignments/{assignment_id}/revoke"): RouteCases(
        allowed=("incident manager revokes own agency staff",),
        denied=("caller without incident.assign",),
        call=lambda w: Call(
            f"/api/v1/incidents/{w.incident}/assignments/{w.assignment}/revoke",
            {"version": 1, "reason": "Shift ended"},
        ),
        ok_status=200,
        role="COMMANDER",
        permission="incident.assign",
        denied_role="FIELD_RESPONDER",
        incident_scoped=True,
    ),
    ("GET", "/api/v1/me/invitations"): RouteCases(
        allowed=("signed-in staff with incident.view",),
        denied=("caller without incident.view",),
        call=lambda w: Call("/api/v1/me/invitations"),
        ok_status=200,
        role="FIELD_RESPONDER",
        permission="incident.view",
        denied_role="AGENCY_ADMIN",
        incident_scoped=False,
    ),
    ("POST", "/api/v1/me/invitations/{invitation_id}/response"): RouteCases(
        allowed=("invited staff answers own offer",),
        denied=("caller without incident.view",),
        call=lambda w: Call(
            f"/api/v1/me/invitations/{w.assignment}/response",
            {"accept": True, "version": 1},
        ),
        ok_status=200,
        role="FIELD_RESPONDER",
        permission="incident.view",
        denied_role="AGENCY_ADMIN",
        incident_scoped=False,
    ),
    ("GET", "/api/v1/incidents"): RouteCases(
        allowed=("commander in scope",),
        denied=("caller without the required permission",),
        call=lambda w: Call("/api/v1/incidents"),
        ok_status=200,
        role="COMMANDER",
        permission="incident.view",
        denied_role="FIELD_RESPONDER",
        incident_scoped=False,
    ),
    ("POST", "/api/v1/incidents"): RouteCases(
        allowed=("commander in scope",),
        denied=("caller without the required permission",),
        call=lambda w: Call("/api/v1/incidents", {**CREATE, "confirm_overlap": True}),
        ok_status=201,
        role="COMMANDER",
        permission="incident.create",
        denied_role="FIELD_RESPONDER",
        incident_scoped=False,
    ),
    ("GET", "/api/v1/incidents/{incident_id}"): RouteCases(
        allowed=("commander in scope",),
        denied=("caller without the required permission",),
        call=lambda w: Call(f"/api/v1/incidents/{w.incident}"),
        ok_status=200,
        role="COMMANDER",
        permission="incident.view",
        denied_role="FIELD_RESPONDER",
        incident_scoped=True,
    ),
    ("PATCH", "/api/v1/incidents/{incident_id}"): RouteCases(
        allowed=("commander in scope",),
        denied=("caller without the required permission",),
        call=lambda w: Call(f"/api/v1/incidents/{w.incident}", {"severity": 3}),
        ok_status=200,
        role="COMMANDER",
        permission="incident.create",
        denied_role="FIELD_RESPONDER",
        incident_scoped=True,
    ),
    ("POST", "/api/v1/incidents/{incident_id}/status"): RouteCases(
        allowed=("commander in scope",),
        denied=("caller without the required permission",),
        call=lambda w: Call(f"/api/v1/incidents/{w.incident}/status", {"status": "CONTAINED"}),
        ok_status=200,
        role="COMMANDER",
        permission="incident.create",
        denied_role="FIELD_RESPONDER",
        incident_scoped=True,
    ),
    ("POST", "/api/v1/incidents/{incident_id}/agencies"): RouteCases(
        allowed=("commander in scope",),
        denied=("caller without the required permission",),
        call=lambda w: Call(
            f"/api/v1/incidents/{w.incident}/agencies", {"agency_id": str(w.guest)}
        ),
        ok_status=201,
        role="COMMANDER",
        permission="incident.invite",
        denied_role="FIELD_RESPONDER",
        incident_scoped=True,
    ),
    ("POST", "/api/v1/incidents/{incident_id}/invitations/respond"): RouteCases(
        allowed=("commander in scope",),
        denied=("caller without the required permission",),
        call=lambda w: Call(
            f"/api/v1/incidents/{w.incident}/invitations/respond", {"accept": True}
        ),
        ok_status=200,
        role="COMMANDER",
        permission="incident.invite",
        denied_role="FIELD_RESPONDER",
        incident_scoped=True,
    ),
    ("POST", "/api/v1/incidents/{incident_id}/agencies/{agency_id}/withdraw"): RouteCases(
        allowed=("commander in scope",),
        denied=("caller without the required permission",),
        call=lambda w: Call(f"/api/v1/incidents/{w.incident}/agencies/{w.guest}/withdraw"),
        ok_status=200,
        role="COMMANDER",
        permission="incident.invite",
        denied_role="FIELD_RESPONDER",
        incident_scoped=True,
    ),
    ("GET", "/api/v1/incidents/{incident_id}/zones"): RouteCases(
        allowed=("commander in scope",),
        denied=("caller without the required permission",),
        call=lambda w: Call(f"/api/v1/incidents/{w.incident}/zones"),
        ok_status=200,
        role="COMMANDER",
        permission="incident.view",
        denied_role="FIELD_RESPONDER",
        incident_scoped=True,
    ),
    ("POST", "/api/v1/incidents/{incident_id}/zones"): RouteCases(
        allowed=("commander in scope",),
        denied=("caller without the required permission",),
        call=lambda w: Call(f"/api/v1/incidents/{w.incident}/zones", ZONE),
        ok_status=201,
        role="COMMANDER",
        permission="mission.create",
        denied_role="FIELD_RESPONDER",
        incident_scoped=True,
    ),
    ("PATCH", "/api/v1/incidents/{incident_id}/zones/{zone_id}"): RouteCases(
        allowed=("commander in scope",),
        denied=("caller without the required permission",),
        call=lambda w: Call(f"/api/v1/incidents/{w.incident}/zones/{w.zone}", {"name": "Assembly"}),
        ok_status=200,
        role="COMMANDER",
        permission="mission.create",
        denied_role="FIELD_RESPONDER",
        incident_scoped=True,
    ),
    ("DELETE", "/api/v1/incidents/{incident_id}/zones/{zone_id}"): RouteCases(
        allowed=("commander in scope",),
        denied=("caller without the required permission",),
        call=lambda w: Call(f"/api/v1/incidents/{w.incident}/zones/{w.zone}"),
        ok_status=200,
        role="COMMANDER",
        permission="mission.create",
        denied_role="FIELD_RESPONDER",
        incident_scoped=True,
    ),
    ("GET", "/api/v1/incidents/{incident_id}/missions"): RouteCases(
        allowed=("authorized caller in scope",),
        denied=("caller without permission",),
        call=lambda w: Call(f"/api/v1/incidents/{w.incident}/missions"),
        ok_status=200,
        role="COMMANDER",
        permission="incident.view",
        denied_role="ANALYST",
        incident_scoped=True,
    ),
    ("GET", "/api/v1/me/missions"): RouteCases(
        allowed=("authorized caller in scope",),
        denied=("caller without permission",),
        call=lambda w: Call("/api/v1/me/missions"),
        ok_status=200,
        role="COMMANDER",
        permission="incident.view",
        denied_role="ANALYST",
        incident_scoped=False,
    ),
    ("POST", "/api/v1/incidents/{incident_id}/missions"): RouteCases(
        allowed=("authorized caller in scope",),
        denied=("caller without permission",),
        call=lambda w: Call(
            f"/api/v1/incidents/{w.incident}/missions",
            {"title": "Survey", "mission_type": "DAMAGE_SURVEY"},
        ),
        ok_status=201,
        role="COMMANDER",
        permission="mission.create",
        denied_role="ANALYST",
        incident_scoped=True,
    ),
    ("GET", "/api/v1/incidents/{incident_id}/missions/{mission_id}"): RouteCases(
        allowed=("authorized caller in scope",),
        denied=("caller without permission",),
        call=lambda w: Call(f"/api/v1/incidents/{w.incident}/missions/{w.mission}"),
        ok_status=200,
        role="COMMANDER",
        permission="incident.view",
        denied_role="ANALYST",
        incident_scoped=True,
    ),
    ("PATCH", "/api/v1/incidents/{incident_id}/missions/{mission_id}"): RouteCases(
        allowed=("authorized caller in scope",),
        denied=("caller without permission",),
        call=lambda w: Call(
            f"/api/v1/incidents/{w.incident}/missions/{w.mission}", {"priority": 2}
        ),
        ok_status=200,
        role="COMMANDER",
        permission="mission.create",
        denied_role="ANALYST",
        incident_scoped=True,
    ),
    ("POST", "/api/v1/incidents/{incident_id}/missions/{mission_id}/status"): RouteCases(
        allowed=("authorized caller in scope",),
        denied=("caller without permission",),
        call=lambda w: Call(
            f"/api/v1/incidents/{w.incident}/missions/{w.mission}/status", {"status": "CANCELLED"}
        ),
        ok_status=200,
        role="COMMANDER",
        permission="mission.update_status",
        denied_role="ANALYST",
        incident_scoped=True,
    ),
    ("GET", "/api/v1/incidents/{incident_id}/missions/{mission_id}/history"): RouteCases(
        allowed=("authorized caller in scope",),
        denied=("caller without permission",),
        call=lambda w: Call(f"/api/v1/incidents/{w.incident}/missions/{w.mission}/history"),
        ok_status=200,
        role="COMMANDER",
        permission="incident.view",
        denied_role="ANALYST",
        incident_scoped=True,
    ),
    ("POST", "/api/v1/incidents/{incident_id}/missions/{mission_id}/assignments"): RouteCases(
        allowed=("authorized caller in scope",),
        denied=("caller without permission",),
        call=lambda w: Call(
            f"/api/v1/incidents/{w.incident}/missions/{w.mission}/assignments",
            {"user_id": str(w.colleague)},
        ),
        ok_status=201,
        role="COMMANDER",
        permission="mission.assign",
        denied_role="ANALYST",
        incident_scoped=True,
    ),
    (
        "POST",
        "/api/v1/incidents/{incident_id}/missions/{mission_id}/assignments/{assignment_id}/respond",
    ): RouteCases(
        allowed=("authorized caller in scope",),
        denied=("caller without permission",),
        call=lambda w: Call(
            f"/api/v1/incidents/{w.incident}/missions/{w.mission}/assignments/{w.assignment}/respond",
            {"response": "ACCEPTED"},
        ),
        ok_status=200,
        role="FIELD_RESPONDER",
        permission="mission.update_status",
        denied_role="ANALYST",
        incident_scoped=True,
    ),
    (
        "POST",
        "/api/v1/incidents/{incident_id}/missions/{mission_id}/assignments/{assignment_id}/release",
    ): RouteCases(
        allowed=("authorized caller in scope",),
        denied=("caller without permission",),
        call=lambda w: Call(
            f"/api/v1/incidents/{w.incident}/missions/{w.mission}/assignments/{w.assignment}/release"
        ),
        ok_status=200,
        role="COMMANDER",
        permission="mission.assign",
        denied_role="ANALYST",
        incident_scoped=True,
    ),
    ("POST", "/api/v1/incidents/{incident_id}/positions"): RouteCases(
        allowed=("authorized caller in scope",),
        denied=("caller without permission",),
        call=lambda w: Call(
            f"/api/v1/incidents/{w.incident}/positions",
            {
                "positions": [
                    {
                        "geom": {"lat": 30, "lon": 31},
                        "accuracy_m": 4,
                        "recorded_at": "2026-12-01T00:00:00Z",
                    }
                ]
            },
        ),
        ok_status=201,
        role="FIELD_RESPONDER",
        permission="position.share",
        denied_role="ANALYST",
        incident_scoped=True,
    ),
    ("GET", "/api/v1/incidents/{incident_id}/positions/latest"): RouteCases(
        allowed=("authorized caller in scope",),
        denied=("caller without permission",),
        call=lambda w: Call(f"/api/v1/incidents/{w.incident}/positions/latest"),
        ok_status=200,
        role="COMMANDER",
        permission="incident.view",
        denied_role="ANALYST",
        incident_scoped=True,
    ),
    ("GET", "/api/v1/incidents/{incident_id}/positions/history"): RouteCases(
        allowed=("authorized caller in scope",),
        denied=("caller without permission",),
        call=lambda w: Call(
            f"/api/v1/incidents/{w.incident}/positions/history",
            params={"from": "2026-12-01T00:00:00Z", "to": "2026-12-01T01:00:00Z"},
        ),
        ok_status=200,
        role="COMMANDER",
        permission="incident.view",
        denied_role="ANALYST",
        incident_scoped=True,
    ),
    ("POST", "/api/v1/incidents/{incident_id}/sos"): RouteCases(
        allowed=("authorized caller in scope",),
        denied=("caller without permission",),
        call=lambda w: Call(
            f"/api/v1/incidents/{w.incident}/sos",
            {"location": {"lat": 30, "lon": 31}, "location_error_m": 4},
        ),
        ok_status=201,
        role="FIELD_RESPONDER",
        permission="sos.raise",
        denied_role="ANALYST",
        incident_scoped=True,
    ),
    ("GET", "/api/v1/incidents/{incident_id}/sos"): RouteCases(
        allowed=("authorized caller in scope",),
        denied=("caller without permission",),
        call=lambda w: Call(f"/api/v1/incidents/{w.incident}/sos"),
        ok_status=200,
        role="COMMANDER",
        permission="incident.view",
        denied_role="ANALYST",
        incident_scoped=True,
    ),
    ("POST", "/api/v1/incidents/{incident_id}/sos/{sos_id}/acknowledge"): RouteCases(
        allowed=("authorized caller in scope",),
        denied=("caller without permission",),
        call=lambda w: Call(f"/api/v1/incidents/{w.incident}/sos/{w.sos}/acknowledge"),
        ok_status=200,
        role="COMMANDER",
        permission="sos.respond",
        denied_role="ANALYST",
        incident_scoped=True,
    ),
    ("POST", "/api/v1/incidents/{incident_id}/sos/{sos_id}/resolve"): RouteCases(
        allowed=("authorized caller in scope",),
        denied=("caller without permission",),
        call=lambda w: Call(
            f"/api/v1/incidents/{w.incident}/sos/{w.sos}/resolve", {"note": "Safe"}
        ),
        ok_status=200,
        role="COMMANDER",
        permission="sos.respond",
        denied_role="ANALYST",
        incident_scoped=True,
    ),
    ("GET", "/api/v1/view-presets/current"): RouteCases(
        allowed=("any active staff user",),
        denied=("covered by the standard denials",),
        call=lambda _w: Call("/api/v1/view-presets/current"),
        ok_status=200,
    ),
    ("POST", "/api/v1/me/devices"): RouteCases(
        allowed=("own account",),
        denied=("standard session denials",),
        call=lambda w: Call("/api/v1/me/devices", {"platform": "IOS", "push_token": "fake"}),
        ok_status=201,
    ),
    ("DELETE", "/api/v1/me/devices/{device_id}"): RouteCases(
        allowed=("own account",),
        denied=("standard session denials",),
        call=lambda w: Call(f"/api/v1/me/devices/{w.device}"),
        ok_status=200,
    ),
    ("GET", "/api/v1/me/notifications"): RouteCases(
        allowed=("own account",),
        denied=("standard session denials",),
        call=lambda w: Call("/api/v1/me/notifications"),
        ok_status=200,
    ),
    ("POST", "/api/v1/me/notifications/read"): RouteCases(
        allowed=("own account",),
        denied=("standard session denials",),
        call=lambda w: Call("/api/v1/me/notifications/read", {"notification_ids": [str(w.member)]}),
        ok_status=200,
    ),
    ("POST", "/api/v1/media/upload-intents"): RouteCases(
        allowed=("own upload",),
        denied=("invalid session or ownership",),
        call=lambda w: Call(
            "/api/v1/media/upload-intents",
            {
                "incident_id": str(w.incident),
                "purpose": "SOS_PHOTO",
                "declared_mime": "image/jpeg",
                "size_bytes": 4,
            },
        ),
        ok_status=201,
    ),
    ("GET", "/api/v1/media/upload-intents/{intent_id}"): RouteCases(
        allowed=("own upload",),
        denied=("invalid session or ownership",),
        call=lambda w: Call(f"/api/v1/media/upload-intents/{w.intent}"),
        ok_status=200,
    ),
    ("POST", "/api/v1/media/upload-intents/{intent_id}/complete"): RouteCases(
        allowed=("own upload",),
        denied=("invalid session or ownership",),
        call=lambda w: Call(f"/api/v1/media/upload-intents/{w.intent}/complete", {}),
        ok_status=202,
    ),
    (
        "POST",
        "/api/v1/incidents/{incident_id}/capture-sessions/{session_id}/upload-intents",
    ): RouteCases(
        allowed=("own upload",),
        denied=("invalid session or ownership",),
        call=lambda w: Call(
            f"/api/v1/incidents/{w.incident}/capture-sessions/{w.capture}/upload-intents",
            {
                "media_kind": "PHOTO",
                "spectral_band": "RGB",
                "declared_mime": "image/jpeg",
                "size_bytes": 4,
            },
        ),
        ok_status=201,
        role="ANALYST",
        permission="imagery.upload",
        denied_role="FIELD_RESPONDER",
        incident_scoped=True,
    ),
    (
        "GET",
        "/api/v1/incidents/{incident_id}/capture-sessions/{session_id}/upload-intents/{intent_id}",
    ): RouteCases(
        allowed=("own upload",),
        denied=("invalid session or ownership",),
        call=lambda w: Call(
            f"/api/v1/incidents/{w.incident}/capture-sessions/{w.capture}/upload-intents/{w.intent}"
        ),
        ok_status=200,
        role="ANALYST",
        permission="imagery.upload",
        denied_role="FIELD_RESPONDER",
        incident_scoped=True,
    ),
    (
        "POST",
        "/api/v1/incidents/{incident_id}/capture-sessions/{session_id}/upload-intents/{intent_id}/complete",
    ): RouteCases(
        allowed=("own upload",),
        denied=("invalid session or ownership",),
        call=lambda w: Call(
            f"/api/v1/incidents/{w.incident}/capture-sessions/{w.capture}/upload-intents/{w.intent}/complete",
            {},
        ),
        ok_status=202,
        role="ANALYST",
        permission="imagery.upload",
        denied_role="FIELD_RESPONDER",
        incident_scoped=True,
    ),
    ("POST", "/api/v1/incidents/{incident_id}/import-upload-intents"): RouteCases(
        allowed=("own upload",),
        denied=("invalid session or ownership",),
        call=lambda w: Call(
            f"/api/v1/incidents/{w.incident}/import-upload-intents",
            {"purpose": "RASTER_PRODUCT", "declared_mime": "image/tiff", "size_bytes": 4},
        ),
        ok_status=201,
        role="ANALYST",
        permission="analysis.run",
        denied_role="FIELD_RESPONDER",
        incident_scoped=True,
    ),
    ("GET", "/api/v1/incidents/{incident_id}/import-upload-intents/{intent_id}"): RouteCases(
        allowed=("own upload",),
        denied=("invalid session or ownership",),
        call=lambda w: Call(f"/api/v1/incidents/{w.incident}/import-upload-intents/{w.intent}"),
        ok_status=200,
        role="ANALYST",
        permission="analysis.run",
        denied_role="FIELD_RESPONDER",
        incident_scoped=True,
    ),
    (
        "POST",
        "/api/v1/incidents/{incident_id}/import-upload-intents/{intent_id}/complete",
    ): RouteCases(
        allowed=("own upload",),
        denied=("invalid session or ownership",),
        call=lambda w: Call(
            f"/api/v1/incidents/{w.incident}/import-upload-intents/{w.intent}/complete", {}
        ),
        ok_status=202,
        role="ANALYST",
        permission="analysis.run",
        denied_role="FIELD_RESPONDER",
        incident_scoped=True,
    ),
    ("GET", "/api/v1/incidents/{incident_id}/roads"): RouteCases(
        allowed=("incident analyst",),
        denied=("outside incident or missing permission",),
        call=lambda w: Call(f"/api/v1/incidents/{w.incident}/roads"),
        ok_status=200,
        role="ANALYST",
        permission="incident.view",
        denied_role="AGENCY_ADMIN",
        incident_scoped=True,
    ),
    ("GET", "/api/v1/incidents/{incident_id}/roads/{segment_id}"): RouteCases(
        allowed=("incident analyst",),
        denied=("outside incident or missing permission",),
        call=lambda w: Call(f"/api/v1/incidents/{w.incident}/roads/{w.segment}"),
        ok_status=200,
        role="ANALYST",
        permission="incident.view",
        denied_role="AGENCY_ADMIN",
        incident_scoped=True,
    ),
    ("GET", "/api/v1/incidents/{incident_id}/roads/{segment_id}/observations"): RouteCases(
        allowed=("incident analyst",),
        denied=("outside incident or missing permission",),
        call=lambda w: Call(f"/api/v1/incidents/{w.incident}/roads/{w.segment}/observations"),
        ok_status=200,
        role="ANALYST",
        permission="incident.view",
        denied_role="AGENCY_ADMIN",
        incident_scoped=True,
    ),
    ("POST", "/api/v1/incidents/{incident_id}/roads/{segment_id}/observations"): RouteCases(
        allowed=("incident analyst",),
        denied=("outside incident or missing permission",),
        call=lambda w: Call(
            f"/api/v1/incidents/{w.incident}/roads/{w.segment}/observations", {"condition": "CLEAR"}
        ),
        ok_status=201,
        role="ANALYST",
        permission="hazard.report",
        denied_role="COMMANDER",
        incident_scoped=True,
    ),
    ("POST", "/api/v1/incidents/{incident_id}/roads/import"): RouteCases(
        allowed=("incident analyst",),
        denied=("outside incident or missing permission",),
        call=lambda w: Call(
            f"/api/v1/incidents/{w.incident}/roads/import",
            {"source": "OSM", "intent_id": str(w.intent)},
        ),
        ok_status=202,
        role="ANALYST",
        permission="analysis.run",
        denied_role="FIELD_RESPONDER",
        incident_scoped=True,
    ),
    ("GET", "/api/v1/incidents/{incident_id}/hazards"): RouteCases(
        allowed=("incident analyst",),
        denied=("outside incident or missing permission",),
        call=lambda w: Call(f"/api/v1/incidents/{w.incident}/hazards"),
        ok_status=200,
        role="ANALYST",
        permission="incident.view",
        denied_role="FIELD_RESPONDER",
        incident_scoped=True,
    ),
    ("POST", "/api/v1/incidents/{incident_id}/hazards"): RouteCases(
        allowed=("incident analyst",),
        denied=("outside incident or missing permission",),
        call=lambda w: Call(
            f"/api/v1/incidents/{w.incident}/hazards",
            {
                "geom": {"type": "Point", "coordinates": [31.235, 30.045]},
                "hazard_type": "FIRE",
                "severity": 3,
                "location_error_m": 2,
            },
        ),
        ok_status=201,
        role="ANALYST",
        permission="hazard.report",
        denied_role="COMMANDER",
        incident_scoped=True,
    ),
    ("GET", "/api/v1/incidents/{incident_id}/hazards/{hazard_id}"): RouteCases(
        allowed=("incident analyst",),
        denied=("outside incident or missing permission",),
        call=lambda w: Call(f"/api/v1/incidents/{w.incident}/hazards/{w.hazard}"),
        ok_status=200,
        role="ANALYST",
        permission="incident.view",
        denied_role="FIELD_RESPONDER",
        incident_scoped=True,
    ),
    ("POST", "/api/v1/incidents/{incident_id}/hazards/{hazard_id}/status"): RouteCases(
        allowed=("incident analyst",),
        denied=("outside incident or missing permission",),
        call=lambda w: Call(
            f"/api/v1/incidents/{w.incident}/hazards/{w.hazard}/status", {"status": "CONFIRMED"}
        ),
        ok_status=200,
        role="ANALYST",
        permission="case.verify",
        alternate="alert.resolve",
        denied_role="FIELD_RESPONDER",
        incident_scoped=True,
    ),
    ("GET", "/api/v1/incidents/{incident_id}/infrastructure-assets"): RouteCases(
        allowed=("incident analyst",),
        denied=("outside incident or missing permission",),
        call=lambda w: Call(f"/api/v1/incidents/{w.incident}/infrastructure-assets"),
        ok_status=200,
        role="ANALYST",
        permission="incident.view",
        denied_role="FIELD_RESPONDER",
        incident_scoped=True,
    ),
    ("POST", "/api/v1/incidents/{incident_id}/infrastructure-assets"): RouteCases(
        allowed=("incident analyst",),
        denied=("outside incident or missing permission",),
        call=lambda w: Call(
            f"/api/v1/incidents/{w.incident}/infrastructure-assets",
            {
                "geom": {"type": "Point", "coordinates": [31.235, 30.045]},
                "asset_type": "POWER_LINE",
            },
        ),
        ok_status=201,
        role="ANALYST",
        permission="analysis.run",
        alternate="alert.resolve",
        denied_role="FIELD_RESPONDER",
        incident_scoped=True,
    ),
    ("PATCH", "/api/v1/incidents/{incident_id}/infrastructure-assets/{asset_id}"): RouteCases(
        allowed=("incident analyst",),
        denied=("outside incident or missing permission",),
        call=lambda w: Call(
            f"/api/v1/incidents/{w.incident}/infrastructure-assets/{w.asset}", {"voltage_kv": 120}
        ),
        ok_status=200,
        role="ANALYST",
        permission="analysis.run",
        alternate="alert.resolve",
        denied_role="FIELD_RESPONDER",
        incident_scoped=True,
    ),
    (
        "POST",
        "/api/v1/incidents/{incident_id}/infrastructure-assets/{asset_id}/power-state",
    ): RouteCases(
        allowed=("incident analyst",),
        denied=("outside incident or missing permission",),
        call=lambda w: Call(
            f"/api/v1/incidents/{w.incident}/infrastructure-assets/{w.asset}/power-state",
            {"power_state": "ENERGIZED"},
        ),
        ok_status=200,
        role="ANALYST",
        permission="analysis.run",
        alternate="alert.resolve",
        denied_role="FIELD_RESPONDER",
        incident_scoped=True,
    ),
    ("GET", "/api/v1/alerts/active"): RouteCases(
        allowed=("commander in scope",),
        denied=("caller without incident.view",),
        call=lambda w: Call("/api/v1/alerts/active"),
        ok_status=200,
        role="COMMANDER",
        permission="incident.view",
        denied_role="FIELD_RESPONDER",
        incident_scoped=False,
    ),
    ("GET", "/api/v1/incidents/{incident_id}/alerts"): RouteCases(
        allowed=("participating commander",),
        denied=("wrong agency or role",),
        call=lambda w: Call(f"/api/v1/incidents/{w.incident}/alerts"),
        ok_status=200,
        role="COMMANDER",
        permission="incident.view",
        denied_role="FIELD_RESPONDER",
        incident_scoped=True,
    ),
    ("GET", "/api/v1/incidents/{incident_id}/alerts/{alert_id}"): RouteCases(
        allowed=("participating commander",),
        denied=("wrong agency or role",),
        call=lambda w: Call(f"/api/v1/incidents/{w.incident}/alerts/{w.alert}"),
        ok_status=200,
        role="COMMANDER",
        permission="incident.view",
        denied_role="FIELD_RESPONDER",
        incident_scoped=True,
    ),
    ("POST", "/api/v1/incidents/{incident_id}/alerts/{alert_id}/acknowledge"): RouteCases(
        allowed=("participating commander",),
        denied=("wrong agency or role",),
        call=lambda w: Call(f"/api/v1/incidents/{w.incident}/alerts/{w.alert}/acknowledge"),
        ok_status=200,
        role="COMMANDER",
        permission="alert.resolve",
        denied_role="FIELD_RESPONDER",
        incident_scoped=True,
    ),
    ("POST", "/api/v1/incidents/{incident_id}/alerts/{alert_id}/resolve"): RouteCases(
        allowed=("participating commander",),
        denied=("wrong agency or role",),
        call=lambda w: Call(
            f"/api/v1/incidents/{w.incident}/alerts/{w.alert}/resolve",
            {"resolution_note": "Area inspected"},
        ),
        ok_status=200,
        role="COMMANDER",
        permission="alert.resolve",
        denied_role="FIELD_RESPONDER",
        incident_scoped=True,
    ),
    ("POST", "/api/v1/incidents/{incident_id}/routes/plan"): RouteCases(
        allowed=("own agency",),
        denied=("wrong agency or role",),
        call=lambda w: Call(
            f"/api/v1/incidents/{w.incident}/routes/plan",
            {
                "origin": {"lon": 31.231, "lat": 30.045},
                "destination": {"lon": 31.232, "lat": 30.045},
                "vehicle_id": str(w.vehicle),
            },
        ),
        ok_status=200,
        role="COMMANDER",
        permission="route.plan",
        denied_role="FIELD_RESPONDER",
        incident_scoped=True,
    ),
    ("POST", "/api/v1/incidents/{incident_id}/routes"): RouteCases(
        allowed=("own agency",),
        denied=("wrong agency or role",),
        call=lambda w: Call(
            f"/api/v1/incidents/{w.incident}/routes",
            {
                "origin": {"lon": 31.231, "lat": 30.045},
                "destination": {"lon": 31.232, "lat": 30.045},
                "vehicle_id": str(w.vehicle),
                "rank": 1,
                "segment_ids": [w.segment],
                "mission_id": str(w.mission),
            },
        ),
        ok_status=201,
        role="COMMANDER",
        permission="route.plan",
        denied_role="FIELD_RESPONDER",
        incident_scoped=True,
    ),
    ("GET", "/api/v1/incidents/{incident_id}/routes"): RouteCases(
        allowed=("own agency",),
        denied=("wrong agency or role",),
        call=lambda w: Call(f"/api/v1/incidents/{w.incident}/routes"),
        ok_status=200,
        role="COMMANDER",
        permission="incident.view",
        denied_role="FIELD_RESPONDER",
        incident_scoped=True,
    ),
    ("GET", "/api/v1/incidents/{incident_id}/routes/{route_id}"): RouteCases(
        allowed=("own agency",),
        denied=("wrong agency or role",),
        call=lambda w: Call(f"/api/v1/incidents/{w.incident}/routes/{w.route}"),
        ok_status=200,
        role="COMMANDER",
        permission="incident.view",
        denied_role="FIELD_RESPONDER",
        incident_scoped=True,
    ),
    ("GET", "/api/v1/me/missions/{mission_id}/route"): RouteCases(
        allowed=("own agency",),
        denied=("wrong agency or role",),
        call=lambda w: Call(f"/api/v1/me/missions/{w.mission}/route"),
        ok_status=200,
        role="FIELD_RESPONDER",
        permission="incident.view",
        denied_role="FIELD_RESPONDER",
        incident_scoped=True,
    ),
    ("GET", "/api/v1/hazard-rules"): RouteCases(
        allowed=("signed in",),
        denied=("invalid session",),
        call=lambda _w: Call("/api/v1/hazard-rules"),
        ok_status=200,
    ),
    ("POST", "/api/v1/admin/hazard-rules"): RouteCases(
        allowed=("platform",),
        denied=("agency",),
        call=lambda _w: Call("/api/v1/admin/hazard-rules", dict(RULE)),
        ok_status=201,
        role="PLATFORM_ADMIN",
        permission="rule.manage",
        denied_role="COMMANDER",
    ),
    ("PATCH", "/api/v1/admin/hazard-rules/{rule_id}"): RouteCases(
        allowed=("platform",),
        denied=("agency",),
        call=lambda w: Call(f"/api/v1/admin/hazard-rules/{w.rule}", {"is_active": False}),
        ok_status=200,
        role="PLATFORM_ADMIN",
        permission="rule.manage",
        denied_role="COMMANDER",
    ),
    ("GET", "/api/v1/incidents/{incident_id}/detections"): RouteCases(
        allowed=("visible incident",),
        denied=("wrong agency or role",),
        call=lambda w: Call(f"/api/v1/incidents/{w.incident}/detections"),
        ok_status=200,
        role="ANALYST",
        permission="incident.view",
        denied_role="FIELD_RESPONDER",
        incident_scoped=True,
    ),
    ("GET", "/api/v1/incidents/{incident_id}/detections/{detection_id}"): RouteCases(
        allowed=("visible incident",),
        denied=("wrong agency or role",),
        call=lambda w: Call(f"/api/v1/incidents/{w.incident}/detections/{w.detection}"),
        ok_status=200,
        role="ANALYST",
        permission="incident.view",
        denied_role="FIELD_RESPONDER",
        incident_scoped=True,
    ),
    ("POST", "/api/v1/incidents/{incident_id}/detections/{detection_id}/review"): RouteCases(
        allowed=("eligible verifier confirms or rejects detection",),
        denied=("wrong agency or role",),
        call=lambda w: Call(
            f"/api/v1/incidents/{w.incident}/detections/{w.detection}/review",
            {"decision": "CONFIRMED"},
        ),
        ok_status=200,
        role="ANALYST",
        permission="case.verify",
        denied_role="FIELD_RESPONDER",
        incident_scoped=True,
    ),
    ("GET", "/api/v1/incidents/{incident_id}/tracks"): RouteCases(
        allowed=("visible incident",),
        denied=("wrong agency or role",),
        call=lambda w: Call(f"/api/v1/incidents/{w.incident}/tracks"),
        ok_status=200,
        role="ANALYST",
        permission="incident.view",
        denied_role="FIELD_RESPONDER",
        incident_scoped=True,
    ),
    ("GET", "/api/v1/incidents/{incident_id}/tracks/{track_id}"): RouteCases(
        allowed=("visible incident",),
        denied=("wrong agency or role",),
        call=lambda w: Call(f"/api/v1/incidents/{w.incident}/tracks/{w.track}"),
        ok_status=200,
        role="ANALYST",
        permission="incident.view",
        denied_role="FIELD_RESPONDER",
        incident_scoped=True,
    ),
    ("GET", "/api/v1/incidents/{incident_id}/citizen-requests"): RouteCases(
        allowed=("incident verifier",),
        denied=("wrong agency or role",),
        call=lambda w: Call(f"/api/v1/incidents/{w.incident}/citizen-requests"),
        ok_status=200,
        role="COMMANDER",
        permission="case.verify",
        denied_role="FIELD_RESPONDER",
        incident_scoped=True,
    ),
    ("GET", "/api/v1/incidents/{incident_id}/citizen-requests/{request_id}"): RouteCases(
        allowed=("incident verifier",),
        denied=("wrong agency or role",),
        call=lambda w: Call(f"/api/v1/incidents/{w.incident}/citizen-requests/{w.request}"),
        ok_status=200,
        role="COMMANDER",
        permission="case.verify",
        denied_role="FIELD_RESPONDER",
        incident_scoped=True,
    ),
    ("POST", "/api/v1/incidents/{incident_id}/citizen-requests/{request_id}/verify"): RouteCases(
        allowed=("incident verifier",),
        denied=("wrong agency or role",),
        call=lambda w: Call(
            f"/api/v1/incidents/{w.incident}/citizen-requests/{w.request}/verify",
            {"outcome": "NEW_CASE"},
        ),
        ok_status=200,
        role="COMMANDER",
        permission="case.verify",
        denied_role="FIELD_RESPONDER",
        incident_scoped=True,
    ),
    ("POST", "/api/v1/incidents/{incident_id}/citizen-requests/{request_id}/reject"): RouteCases(
        allowed=("incident verifier",),
        denied=("wrong agency or role",),
        call=lambda w: Call(
            f"/api/v1/incidents/{w.incident}/citizen-requests/{w.request}/reject",
            {"reason": "invalid"},
        ),
        ok_status=200,
        role="COMMANDER",
        permission="case.verify",
        denied_role="FIELD_RESPONDER",
        incident_scoped=True,
    ),
    ("POST", "/api/v1/incidents/{incident_id}/citizen-requests/{request_id}/duplicate"): RouteCases(
        allowed=("incident verifier",),
        denied=("wrong agency or role",),
        call=lambda w: Call(
            f"/api/v1/incidents/{w.incident}/citizen-requests/{w.request}/duplicate",
            {"duplicate_of_id": str(w.original)},
        ),
        ok_status=200,
        role="COMMANDER",
        permission="case.verify",
        denied_role="FIELD_RESPONDER",
        incident_scoped=True,
    ),
    ("GET", "/api/v1/admin/citizen-requests/unmatched"): RouteCases(
        allowed=("platform admin reads unmatched requests",),
        denied=("wrong agency or role",),
        call=lambda w: Call("/api/v1/admin/citizen-requests/unmatched"),
        ok_status=200,
        role="PLATFORM_ADMIN",
        permission="case.verify",
        denied_role="FIELD_RESPONDER",
        incident_scoped=False,
    ),
    ("POST", "/api/v1/admin/citizen-requests/{request_id}/triage"): RouteCases(
        allowed=("platform admin triages unmatched request",),
        denied=("wrong agency or role",),
        call=lambda w: Call(
            f"/api/v1/admin/citizen-requests/{w.request}/triage",
            {"action": "REJECT", "reason": "invalid"},
        ),
        ok_status=200,
        role="PLATFORM_ADMIN",
        permission="case.verify",
        denied_role="FIELD_RESPONDER",
        incident_scoped=False,
    ),
    ("GET", "/api/v1/media/{media_id}/download-url"): RouteCases(
        allowed=("own media",),
        denied=("hidden media",),
        call=lambda w: Call(f"/api/v1/media/{w.intent}/download-url"),
        ok_status=200,
    ),
    ("GET", "/api/v1/admin/citizens/{citizen_id}/requests"): RouteCases(
        allowed=("platform admin reads citizen history",),
        denied=("agency admin cannot moderate citizens",),
        call=lambda w: Call(f"/api/v1/admin/citizens/{w.citizen}/requests"),
        ok_status=200,
        role="PLATFORM_ADMIN",
        permission="citizen.block",
        denied_role="AGENCY_ADMIN",
    ),
    ("POST", "/api/v1/admin/citizens/{citizen_id}/block"): RouteCases(
        allowed=("platform admin blocks citizen",),
        denied=("agency admin cannot moderate citizens",),
        call=lambda w: Call(f"/api/v1/admin/citizens/{w.citizen}/block", {"reason": "Abuse"}),
        ok_status=200,
        role="PLATFORM_ADMIN",
        permission="citizen.block",
        denied_role="AGENCY_ADMIN",
    ),
    ("POST", "/api/v1/admin/citizens/{citizen_id}/unblock"): RouteCases(
        allowed=("platform admin unblocks citizen",),
        denied=("agency admin cannot moderate citizens",),
        call=lambda w: Call(f"/api/v1/admin/citizens/{w.citizen}/unblock", {"reason": "Abuse"}),
        ok_status=200,
        role="PLATFORM_ADMIN",
        permission="citizen.block",
        denied_role="AGENCY_ADMIN",
    ),
    ("POST", "/api/v1/incidents/{incident_id}/tracks/{track_id}/convert-to-case"): RouteCases(
        allowed=("authorized staff",),
        denied=("wrong role or identity",),
        call=lambda w: Call(f"/api/v1/incidents/{w.incident}/tracks/{w.track}/convert-to-case", {}),
        ok_status=201,
        role="COMMANDER",
        permission="case.verify",
        denied_role="AGENCY_ADMIN",
        incident_scoped=True,
    ),
    ("GET", "/api/v1/incidents/{incident_id}/cases"): RouteCases(
        allowed=("authorized staff",),
        denied=("wrong role or identity",),
        call=lambda w: Call(f"/api/v1/incidents/{w.incident}/cases"),
        ok_status=200,
        role="COMMANDER",
        permission="incident.view",
        denied_role="AGENCY_ADMIN",
        incident_scoped=True,
    ),
    ("GET", "/api/v1/me/cases"): RouteCases(
        allowed=("authorized staff",),
        denied=("wrong role or identity",),
        call=lambda w: Call("/api/v1/me/cases"),
        ok_status=200,
        role="FIELD_RESPONDER",
        permission="incident.view",
        denied_role="AGENCY_ADMIN",
        incident_scoped=False,
    ),
    ("POST", "/api/v1/incidents/{incident_id}/cases"): RouteCases(
        allowed=("authorized staff",),
        denied=("wrong role or identity",),
        call=lambda w: Call(
            f"/api/v1/incidents/{w.incident}/cases",
            {"people_count": 2, "location": {"lon": 31.235, "lat": 30.045}, "location_error_m": 4},
        ),
        ok_status=201,
        role="FIELD_RESPONDER",
        permission="hazard.report",
        denied_role="AGENCY_ADMIN",
        incident_scoped=True,
    ),
    ("GET", "/api/v1/incidents/{incident_id}/cases/{case_id}"): RouteCases(
        allowed=("authorized staff",),
        denied=("wrong role or identity",),
        call=lambda w: Call(f"/api/v1/incidents/{w.incident}/cases/{w.case}"),
        ok_status=200,
        role="COMMANDER",
        permission="incident.view",
        denied_role="AGENCY_ADMIN",
        incident_scoped=True,
    ),
    ("PATCH", "/api/v1/incidents/{incident_id}/cases/{case_id}"): RouteCases(
        allowed=("authorized staff",),
        denied=("wrong role or identity",),
        call=lambda w: Call(f"/api/v1/incidents/{w.incident}/cases/{w.case}", {"people_count": 2}),
        ok_status=200,
        role="COMMANDER",
        permission="case.verify",
        alternate="case.update",
        denied_role="AGENCY_ADMIN",
        incident_scoped=True,
    ),
    ("POST", "/api/v1/incidents/{incident_id}/cases/{case_id}/verify"): RouteCases(
        allowed=("authorized staff",),
        denied=("wrong role or identity",),
        call=lambda w: Call(f"/api/v1/incidents/{w.incident}/cases/{w.case}/verify", {}),
        ok_status=200,
        role="COMMANDER",
        permission="case.verify",
        denied_role="AGENCY_ADMIN",
        incident_scoped=True,
    ),
    ("POST", "/api/v1/incidents/{incident_id}/cases/{case_id}/assign"): RouteCases(
        allowed=("authorized staff",),
        denied=("wrong role or identity",),
        call=lambda w: Call(
            f"/api/v1/incidents/{w.incident}/cases/{w.case}/assign", {"mission_id": str(w.mission)}
        ),
        ok_status=200,
        role="COMMANDER",
        permission="case.verify",
        denied_role="AGENCY_ADMIN",
        incident_scoped=True,
    ),
    ("POST", "/api/v1/incidents/{incident_id}/cases/{case_id}/triage"): RouteCases(
        allowed=("authorized staff",),
        denied=("wrong role or identity",),
        call=lambda w: Call(
            f"/api/v1/incidents/{w.incident}/cases/{w.case}/triage", {"triage": "IMMEDIATE"}
        ),
        ok_status=200,
        role="COMMANDER",
        permission="case.triage",
        denied_role="AGENCY_ADMIN",
        incident_scoped=True,
    ),
    ("POST", "/api/v1/incidents/{incident_id}/cases/{case_id}/status"): RouteCases(
        allowed=("authorized staff",),
        denied=("wrong role or identity",),
        call=lambda w: Call(
            f"/api/v1/incidents/{w.incident}/cases/{w.case}/status", {"status": "ON_SCENE"}
        ),
        ok_status=200,
        role="COMMANDER",
        permission="case.verify",
        alternate="case.update",
        denied_role="AGENCY_ADMIN",
        incident_scoped=True,
    ),
    ("GET", "/api/v1/incidents/{incident_id}/cases/{case_id}/events"): RouteCases(
        allowed=("authorized staff",),
        denied=("wrong role or identity",),
        call=lambda w: Call(f"/api/v1/incidents/{w.incident}/cases/{w.case}/events"),
        ok_status=200,
        role="COMMANDER",
        permission="incident.view",
        denied_role="AGENCY_ADMIN",
        incident_scoped=True,
    ),
    ("POST", "/api/v1/incidents/{incident_id}/cases/{case_id}/events"): RouteCases(
        allowed=("authorized staff",),
        denied=("wrong role or identity",),
        call=lambda w: Call(
            f"/api/v1/incidents/{w.incident}/cases/{w.case}/events",
            {"event_type": "NOTE", "note": "Example"},
        ),
        ok_status=201,
        role="COMMANDER",
        permission="incident.view",
        denied_role="AGENCY_ADMIN",
        incident_scoped=True,
    ),
    ("GET", "/api/v1/facilities"): RouteCases(
        allowed=("authorized staff",),
        denied=("wrong role or identity",),
        call=lambda w: Call("/api/v1/facilities"),
        ok_status=200,
        role="FIELD_RESPONDER",
        permission=None,
        denied_role=None,
        incident_scoped=False,
    ),
    ("POST", "/api/v1/facilities"): RouteCases(
        allowed=("authorized staff",),
        denied=("wrong role or identity",),
        call=lambda w: Call(
            "/api/v1/facilities",
            {"name": "Test", "facility_type": "HOSPITAL", "geom": {"lon": 31.235, "lat": 30.045}},
        ),
        ok_status=201,
        role="AGENCY_ADMIN",
        permission="team.manage",
        denied_role="FIELD_RESPONDER",
        incident_scoped=False,
    ),
    ("PATCH", "/api/v1/facilities/{facility_id}"): RouteCases(
        allowed=("authorized staff",),
        denied=("wrong role or identity",),
        call=lambda w: Call(f"/api/v1/facilities/{w.facility}", {"name": "Edited"}),
        ok_status=200,
        role="AGENCY_ADMIN",
        permission="team.manage",
        denied_role="FIELD_RESPONDER",
        incident_scoped=False,
    ),
    ("GET", "/api/v1/incidents/{incident_id}/capture-sessions"): RouteCases(
        allowed=("participating analyst",),
        denied=("wrong role or agency",),
        call=lambda w: Call(f"/api/v1/incidents/{w.incident}/capture-sessions"),
        ok_status=200,
        role="ANALYST",
        permission="incident.view",
        denied_role="FIELD_RESPONDER",
        incident_scoped=True,
    ),
    ("POST", "/api/v1/incidents/{incident_id}/capture-sessions"): RouteCases(
        allowed=("participating analyst",),
        denied=("wrong role or agency",),
        call=lambda w: Call(
            f"/api/v1/incidents/{w.incident}/capture-sessions",
            {"source_type": "DRONE", "phase": "POST_EVENT"},
        ),
        ok_status=201,
        role="ANALYST",
        permission="imagery.upload",
        denied_role="FIELD_RESPONDER",
        incident_scoped=True,
    ),
    ("GET", "/api/v1/incidents/{incident_id}/capture-sessions/{session_id}"): RouteCases(
        allowed=("participating analyst",),
        denied=("wrong role or agency",),
        call=lambda w: Call(f"/api/v1/incidents/{w.incident}/capture-sessions/{w.capture}"),
        ok_status=200,
        role="ANALYST",
        permission="incident.view",
        denied_role="FIELD_RESPONDER",
        incident_scoped=True,
    ),
    ("GET", "/api/v1/incidents/{incident_id}/capture-sessions/{session_id}/images"): RouteCases(
        allowed=("participating analyst",),
        denied=("wrong role or agency",),
        call=lambda w: Call(f"/api/v1/incidents/{w.incident}/capture-sessions/{w.capture}/images"),
        ok_status=200,
        role="ANALYST",
        permission="incident.view",
        denied_role="FIELD_RESPONDER",
        incident_scoped=True,
    ),
    ("GET", "/api/v1/incidents/{incident_id}/images/{image_id}"): RouteCases(
        allowed=("participating analyst",),
        denied=("wrong role or agency",),
        call=lambda w: Call(f"/api/v1/incidents/{w.incident}/images/{w.image}"),
        ok_status=200,
        role="ANALYST",
        permission="incident.view",
        denied_role="FIELD_RESPONDER",
        incident_scoped=True,
    ),
    ("PATCH", "/api/v1/incidents/{incident_id}/images/{image_id}/location"): RouteCases(
        allowed=("analyst fills missing image position",),
        denied=("wrong role or agency",),
        call=lambda w: Call(
            f"/api/v1/incidents/{w.incident}/images/{w.image}/location",
            {"camera_position": {"lon": 31, "lat": 30, "altitude": 5}, "gps_accuracy_m": 2},
        ),
        ok_status=200,
        role="ANALYST",
        permission="imagery.upload",
        denied_role="FIELD_RESPONDER",
        incident_scoped=True,
    ),
    ("DELETE", "/api/v1/incidents/{incident_id}/images/{image_id}"): RouteCases(
        allowed=("analyst excludes image before analysis",),
        denied=("wrong role or agency",),
        call=lambda w: Call(f"/api/v1/incidents/{w.incident}/images/{w.image}"),
        ok_status=200,
        role="ANALYST",
        permission="imagery.upload",
        denied_role="FIELD_RESPONDER",
        incident_scoped=True,
    ),
    ("GET", "/api/v1/incidents/{incident_id}/ingest-batches"): RouteCases(
        allowed=("incident member reads ingest batches",),
        denied=("wrong role or agency",),
        call=lambda w: Call(f"/api/v1/incidents/{w.incident}/ingest-batches"),
        ok_status=200,
        role="ANALYST",
        permission="incident.view",
        denied_role="FIELD_RESPONDER",
        incident_scoped=True,
    ),
    ("POST", "/api/v1/incidents/{incident_id}/ingest-batches"): RouteCases(
        allowed=("uploader creates ingest batch",),
        denied=("wrong role or agency",),
        call=lambda w: Call(f"/api/v1/incidents/{w.incident}/ingest-batches", {"name": "Flight 1"}),
        ok_status=201,
        role="ANALYST",
        permission="imagery.upload",
        denied_role="FIELD_RESPONDER",
        incident_scoped=True,
    ),
    ("GET", "/api/v1/incidents/{incident_id}/ingest-batches/{batch_id}"): RouteCases(
        allowed=("incident member reads ingest batch",),
        denied=("wrong role or agency",),
        call=lambda w: Call(f"/api/v1/incidents/{w.incident}/ingest-batches/{w.capture}"),
        ok_status=200,
        role="ANALYST",
        permission="incident.view",
        denied_role="FIELD_RESPONDER",
        incident_scoped=True,
    ),
    ("PATCH", "/api/v1/incidents/{incident_id}/ingest-batches/{batch_id}"): RouteCases(
        allowed=("uploader renames ingest batch",),
        denied=("wrong role or agency",),
        call=lambda w: Call(
            f"/api/v1/incidents/{w.incident}/ingest-batches/{w.capture}",
            {"name": "Flight 1B", "revision": 1},
        ),
        ok_status=200,
        role="ANALYST",
        permission="imagery.upload",
        denied_role="FIELD_RESPONDER",
        incident_scoped=True,
    ),
    ("POST", "/api/v1/incidents/{incident_id}/ingest-batches/{batch_id}/files"): RouteCases(
        allowed=("uploader declares batch files",),
        denied=("wrong role or agency",),
        call=lambda w: Call(
            f"/api/v1/incidents/{w.incident}/ingest-batches/{w.capture}/files",
            {
                "revision": 1,
                "entries": [
                    {
                        "client_id": "f1",
                        "relative_path": "flight/img_001.jpg",
                        "size_bytes": 1024,
                        "sha256": "a" * 64,
                        "mime_type": "image/jpeg",
                    }
                ],
            },
        ),
        ok_status=201,
        role="ANALYST",
        permission="imagery.upload",
        denied_role="FIELD_RESPONDER",
        incident_scoped=True,
    ),
    ("GET", "/api/v1/incidents/{incident_id}/ingest-batches/{batch_id}/files"): RouteCases(
        allowed=("incident member lists batch files",),
        denied=("wrong role or agency",),
        call=lambda w: Call(f"/api/v1/incidents/{w.incident}/ingest-batches/{w.capture}/files"),
        ok_status=200,
        role="ANALYST",
        permission="incident.view",
        denied_role="FIELD_RESPONDER",
        incident_scoped=True,
    ),
    (
        "PATCH",
        "/api/v1/incidents/{incident_id}/ingest-batches/{batch_id}/files/{file_id}",
    ): RouteCases(
        allowed=("uploader corrects batch file",),
        denied=("wrong role or agency",),
        call=lambda w: Call(
            f"/api/v1/incidents/{w.incident}/ingest-batches/{w.capture}/files/{w.image}",
            {"revision": 1, "exclude": True, "reason": "Blurry frame"},
        ),
        ok_status=200,
        role="ANALYST",
        permission="imagery.upload",
        denied_role="FIELD_RESPONDER",
        incident_scoped=True,
    ),
    (
        "GET",
        "/api/v1/incidents/{incident_id}/ingest-batches/{batch_id}/files/{file_id}/download",
    ): RouteCases(
        allowed=("incident member downloads verified proposal source file",),
        denied=("non-member or missing permission",),
        call=lambda w: Call(
            f"/api/v1/incidents/{w.incident}/ingest-batches/{w.capture}/files/{w.image}/download"
        ),
        ok_status=200,
        role="ANALYST",
        permission="incident.view",
        denied_role="FIELD_RESPONDER",
        incident_scoped=True,
    ),
    (
        "GET",
        "/api/v1/incidents/{incident_id}/ingest-batches/{batch_id}/files/{file_id}/parts",
    ): RouteCases(
        allowed=("uploader checks confirmed parts",),
        denied=("wrong role or agency",),
        call=lambda w: Call(
            f"/api/v1/incidents/{w.incident}/ingest-batches/{w.capture}/files/{w.image}/parts"
        ),
        ok_status=200,
        role="ANALYST",
        permission="imagery.upload",
        denied_role="FIELD_RESPONDER",
        incident_scoped=True,
    ),
    (
        "POST",
        "/api/v1/incidents/{incident_id}/ingest-batches/{batch_id}/files/{file_id}/sign",
    ): RouteCases(
        allowed=("uploader signs missing parts",),
        denied=("wrong role or agency",),
        call=lambda w: Call(
            f"/api/v1/incidents/{w.incident}/ingest-batches/{w.capture}/files/{w.image}/sign",
            {"upload_generation": 1, "part_numbers": [1]},
        ),
        ok_status=200,
        role="ANALYST",
        permission="imagery.upload",
        denied_role="FIELD_RESPONDER",
        incident_scoped=True,
    ),
    (
        "POST",
        "/api/v1/incidents/{incident_id}/ingest-batches/{batch_id}/files/{file_id}/complete",
    ): RouteCases(
        allowed=("uploader completes file upload",),
        denied=("wrong role or agency",),
        call=lambda w: Call(
            f"/api/v1/incidents/{w.incident}/ingest-batches/{w.capture}/files/{w.image}/complete",
            {"upload_generation": 1, "manifest_sha256": "a" * 64},
        ),
        ok_status=202,
        role="ANALYST",
        permission="imagery.upload",
        denied_role="FIELD_RESPONDER",
        incident_scoped=True,
    ),
    ("POST", "/api/v1/incidents/{incident_id}/ingest-batches/{batch_id}/preflight"): RouteCases(
        allowed=("uploader runs preflight",),
        denied=("wrong role or agency",),
        call=lambda w: Call(
            f"/api/v1/incidents/{w.incident}/ingest-batches/{w.capture}/preflight",
            {"revision": 1},
        ),
        ok_status=202,
        role="ANALYST",
        permission="imagery.upload",
        denied_role="FIELD_RESPONDER",
        incident_scoped=True,
    ),
    ("POST", "/api/v1/incidents/{incident_id}/ingest-batches/{batch_id}/analyze"): RouteCases(
        allowed=("analyst starts batch analysis",),
        denied=("wrong role or agency",),
        call=lambda w: Call(
            f"/api/v1/incidents/{w.incident}/ingest-batches/{w.capture}/analyze",
            {"revision": 1, "plan_digest": "a" * 64},
        ),
        ok_status=202,
        role="ANALYST",
        permission="analysis.run",
        denied_role="FIELD_RESPONDER",
        incident_scoped=True,
    ),
    ("GET", "/api/v1/incidents/{incident_id}/ingest-batches/{batch_id}/steps"): RouteCases(
        allowed=("incident member lists batch steps",),
        denied=("wrong role or agency",),
        call=lambda w: Call(f"/api/v1/incidents/{w.incident}/ingest-batches/{w.capture}/steps"),
        ok_status=200,
        role="ANALYST",
        permission="incident.view",
        denied_role="FIELD_RESPONDER",
        incident_scoped=True,
    ),
    ("GET", "/api/v1/incidents/{incident_id}/ingest-batches/{batch_id}/artifacts"): RouteCases(
        allowed=("incident member lists batch artifacts",),
        denied=("wrong role or agency",),
        call=lambda w: Call(f"/api/v1/incidents/{w.incident}/ingest-batches/{w.capture}/artifacts"),
        ok_status=200,
        role="ANALYST",
        permission="incident.view",
        denied_role="FIELD_RESPONDER",
        incident_scoped=True,
    ),
    (
        "POST",
        "/api/v1/incidents/{incident_id}/ingest-batches/{batch_id}/steps/{step_id}/retry",
    ): RouteCases(
        allowed=("analyst retries failed step",),
        denied=("wrong role or agency",),
        call=lambda w: Call(
            f"/api/v1/incidents/{w.incident}/ingest-batches/{w.capture}/steps/{w.job}/retry",
            {"attempt": 1},
        ),
        ok_status=202,
        role="ANALYST",
        permission="analysis.run",
        denied_role="FIELD_RESPONDER",
        incident_scoped=True,
    ),
    ("POST", "/api/v1/incidents/{incident_id}/ingest-batches/{batch_id}/resume"): RouteCases(
        allowed=("analyst resumes waiting batch",),
        denied=("wrong role or agency",),
        call=lambda w: Call(
            f"/api/v1/incidents/{w.incident}/ingest-batches/{w.capture}/resume",
            {"revision": 1},
        ),
        ok_status=202,
        role="ANALYST",
        permission="analysis.run",
        denied_role="FIELD_RESPONDER",
        incident_scoped=True,
    ),
    ("POST", "/api/v1/incidents/{incident_id}/ingest-batches/{batch_id}/cancel"): RouteCases(
        allowed=("uploader cancels batch",),
        denied=("wrong role or agency",),
        call=lambda w: Call(
            f"/api/v1/incidents/{w.incident}/ingest-batches/{w.capture}/cancel",
            {"generation": 1},
        ),
        ok_status=202,
        role="ANALYST",
        permission="imagery.upload",
        denied_role="FIELD_RESPONDER",
        incident_scoped=True,
    ),
    ("GET", "/api/v1/incidents/{incident_id}/ingest-batches/{batch_id}/proposals"): RouteCases(
        allowed=("incident member lists batch proposals",),
        denied=("wrong role or agency",),
        call=lambda w: Call(f"/api/v1/incidents/{w.incident}/ingest-batches/{w.capture}/proposals"),
        ok_status=200,
        role="ANALYST",
        permission="incident.view",
        denied_role="FIELD_RESPONDER",
        incident_scoped=True,
    ),
    (
        "POST",
        "/api/v1/incidents/{incident_id}/ingest-batches/{batch_id}/proposals/{proposal_id}/review",
    ): RouteCases(
        allowed=("reviewer decides batch proposal",),
        denied=("wrong role or agency",),
        call=lambda w: Call(
            f"/api/v1/incidents/{w.incident}/ingest-batches/{w.capture}"
            f"/proposals/{w.assessment}/review",
            {"version": 1, "decision": "CONFIRMED"},
        ),
        ok_status=200,
        role="ANALYST",
        permission="assessment.review",
        denied_role="FIELD_RESPONDER",
        incident_scoped=True,
    ),
    ("GET", "/api/v1/ai-models"): RouteCases(
        allowed=("authorized staff",),
        denied=("wrong role or identity",),
        call=lambda w: Call("/api/v1/ai-models"),
        ok_status=200,
    ),
    ("POST", "/api/v1/admin/ai-models"): RouteCases(
        allowed=("authorized staff",),
        denied=("wrong role or identity",),
        call=lambda w: Call(
            "/api/v1/admin/ai-models",
            {"name": "Test", "version": "1", "task": "PERSON_DETECTION", "architecture": "Test"},
        ),
        ok_status=201,
        role="PLATFORM_ADMIN",
        permission="model.manage",
        denied_role="ANALYST",
    ),
    ("PATCH", "/api/v1/admin/ai-models/{model_id}"): RouteCases(
        allowed=("authorized staff",),
        denied=("wrong role or identity",),
        call=lambda w: Call(
            f"/api/v1/admin/ai-models/{w.model}", {"training_datasets": ["example"]}
        ),
        ok_status=200,
        role="PLATFORM_ADMIN",
        permission="model.manage",
        denied_role="ANALYST",
    ),
    ("POST", "/api/v1/admin/ai-models/{model_id}/activate"): RouteCases(
        allowed=("authorized staff",),
        denied=("wrong role or identity",),
        call=lambda w: Call(f"/api/v1/admin/ai-models/{w.model}/activate"),
        ok_status=200,
        role="PLATFORM_ADMIN",
        permission="model.manage",
        denied_role="ANALYST",
    ),
    ("GET", "/api/v1/incidents/{incident_id}/jobs"): RouteCases(
        allowed=("participating analyst",),
        denied=("wrong role or identity",),
        call=lambda w: Call(f"/api/v1/incidents/{w.incident}/jobs"),
        ok_status=200,
        role="ANALYST",
        permission="incident.view",
        denied_role="FIELD_RESPONDER",
        incident_scoped=True,
    ),
    ("POST", "/api/v1/incidents/{incident_id}/jobs"): RouteCases(
        allowed=("participating analyst",),
        denied=("wrong role or identity",),
        call=lambda w: Call(
            f"/api/v1/incidents/{w.incident}/jobs",
            {
                "job_type": "ANALYZE",
                "session_id": str(w.capture),
                "tasks": ["DAMAGE_CLASSIFICATION"],
            },
        ),
        ok_status=202,
        role="ANALYST",
        permission="analysis.run",
        denied_role="FIELD_RESPONDER",
        incident_scoped=True,
    ),
    ("GET", "/api/v1/incidents/{incident_id}/jobs/{job_id}"): RouteCases(
        allowed=("participating analyst",),
        denied=("wrong role or identity",),
        call=lambda w: Call(f"/api/v1/incidents/{w.incident}/jobs/{w.job}"),
        ok_status=200,
        role="ANALYST",
        permission="incident.view",
        denied_role="FIELD_RESPONDER",
        incident_scoped=True,
    ),
    ("POST", "/api/v1/incidents/{incident_id}/jobs/{job_id}/retry"): RouteCases(
        allowed=("participating analyst",),
        denied=("wrong role or identity",),
        call=lambda w: Call(f"/api/v1/incidents/{w.incident}/jobs/{w.job}/retry"),
        ok_status=202,
        role="ANALYST",
        permission="analysis.run",
        denied_role="FIELD_RESPONDER",
        incident_scoped=True,
    ),
    ("GET", "/api/v1/incidents/{incident_id}/buildings"): RouteCases(
        allowed=("authorized staff",),
        denied=("wrong role or identity",),
        call=lambda w: Call(f"/api/v1/incidents/{w.incident}/buildings"),
        ok_status=200,
        role="ANALYST",
        permission="incident.view",
        denied_role="AGENCY_ADMIN",
        incident_scoped=True,
    ),
    ("POST", "/api/v1/incidents/{incident_id}/buildings"): RouteCases(
        allowed=("authorized staff",),
        denied=("wrong role or identity",),
        call=lambda w: Call(
            f"/api/v1/incidents/{w.incident}/buildings",
            {
                "footprint": {
                    "type": "Polygon",
                    "coordinates": [
                        [[31.233, 30.043], [31.2331, 30.043], [31.2331, 30.0431], [31.233, 30.043]]
                    ],
                }
            },
        ),
        ok_status=201,
        role="ANALYST",
        permission="analysis.run",
        denied_role="AGENCY_ADMIN",
        incident_scoped=True,
    ),
    ("POST", "/api/v1/incidents/{incident_id}/buildings/import"): RouteCases(
        allowed=("authorized staff",),
        denied=("wrong role or identity",),
        call=lambda w: Call(
            f"/api/v1/incidents/{w.incident}/buildings/import",
            {"source": "OSM", "intent_id": str(w.intent)},
        ),
        ok_status=202,
        role="ANALYST",
        permission="analysis.run",
        denied_role="AGENCY_ADMIN",
        incident_scoped=True,
    ),
    ("GET", "/api/v1/incidents/{incident_id}/buildings/{building_id}"): RouteCases(
        allowed=("authorized staff",),
        denied=("wrong role or identity",),
        call=lambda w: Call(f"/api/v1/incidents/{w.incident}/buildings/{w.building}"),
        ok_status=200,
        role="ANALYST",
        permission="incident.view",
        denied_role="AGENCY_ADMIN",
        incident_scoped=True,
    ),
    ("PATCH", "/api/v1/incidents/{incident_id}/buildings/{building_id}"): RouteCases(
        allowed=("authorized staff",),
        denied=("wrong role or identity",),
        call=lambda w: Call(
            f"/api/v1/incidents/{w.incident}/buildings/{w.building}", {"floors": 3}
        ),
        ok_status=200,
        role="ANALYST",
        permission="analysis.run",
        denied_role="AGENCY_ADMIN",
        incident_scoped=True,
    ),
    ("GET", "/api/v1/incidents/{incident_id}/buildings/{building_id}/imagery"): RouteCases(
        allowed=("authorized staff",),
        denied=("wrong role or identity",),
        call=lambda w: Call(f"/api/v1/incidents/{w.incident}/buildings/{w.building}/imagery"),
        ok_status=200,
        role="ANALYST",
        permission="incident.view",
        denied_role="AGENCY_ADMIN",
        incident_scoped=True,
    ),
    ("GET", "/api/v1/incidents/{incident_id}/buildings/{building_id}/assessments"): RouteCases(
        allowed=("authorized staff",),
        denied=("wrong role or identity",),
        call=lambda w: Call(f"/api/v1/incidents/{w.incident}/buildings/{w.building}/assessments"),
        ok_status=200,
        role="ANALYST",
        permission="incident.view",
        denied_role="AGENCY_ADMIN",
        incident_scoped=True,
    ),
    (
        "POST",
        "/api/v1/incidents/{incident_id}/buildings/{building_id}/assessments/{assessment_id}/review",
    ): RouteCases(
        allowed=("authorized staff",),
        denied=("wrong role or identity",),
        call=lambda w: Call(
            f"/api/v1/incidents/{w.incident}/buildings/{w.building}/assessments/{w.assessment}/review",
            {"decision": "CONFIRMED"},
        ),
        ok_status=200,
        role="ANALYST",
        permission="assessment.review",
        denied_role="AGENCY_ADMIN",
        incident_scoped=True,
    ),
    (
        "POST",
        "/api/v1/incidents/{incident_id}/buildings/{building_id}/assessments/propose",
    ): RouteCases(
        allowed=("responder proposes pending damage grade",),
        denied=("wrong role or identity",),
        call=lambda w: Call(
            f"/api/v1/incidents/{w.incident}/buildings/{w.building}/assessments/propose",
            {"damage_grade": "MINOR", "reason": "Field observation"},
        ),
        ok_status=201,
        role="FIELD_RESPONDER",
        permission="assessment.propose",
        denied_role="AGENCY_ADMIN",
        incident_scoped=True,
    ),
    ("GET", "/api/v1/incidents/{incident_id}/buildings/{building_id}/cost-estimates"): RouteCases(
        allowed=("authorized staff",),
        denied=("wrong role or identity",),
        call=lambda w: Call(
            f"/api/v1/incidents/{w.incident}/buildings/{w.building}/cost-estimates"
        ),
        ok_status=200,
        role="ANALYST",
        permission="incident.view",
        denied_role="AGENCY_ADMIN",
        incident_scoped=True,
    ),
    ("POST", "/api/v1/incidents/{incident_id}/buildings/{building_id}/cost-estimates"): RouteCases(
        allowed=("authorized staff",),
        denied=("wrong role or identity",),
        call=lambda w: Call(
            f"/api/v1/incidents/{w.incident}/buildings/{w.building}/cost-estimates",
            {"cost_profile_id": str(w.profile)},
        ),
        ok_status=201,
        role="ANALYST",
        permission="assessment.review",
        denied_role="AGENCY_ADMIN",
        incident_scoped=True,
    ),
    ("GET", "/api/v1/incidents/{incident_id}/damage-summary"): RouteCases(
        allowed=("authorized staff",),
        denied=("wrong role or identity",),
        call=lambda w: Call(f"/api/v1/incidents/{w.incident}/damage-summary"),
        ok_status=200,
        role="ANALYST",
        permission="incident.view",
        denied_role="AGENCY_ADMIN",
        incident_scoped=True,
    ),
    ("GET", "/api/v1/cost-profiles"): RouteCases(
        allowed=("authorized staff",),
        denied=("wrong role or identity",),
        call=lambda w: Call("/api/v1/cost-profiles"),
        ok_status=200,
        role="ANALYST",
        permission=None,
        denied_role=None,
        incident_scoped=False,
    ),
    ("GET", "/api/v1/cost-profiles/{profile_id}"): RouteCases(
        allowed=("authorized staff",),
        denied=("wrong role or identity",),
        call=lambda w: Call(f"/api/v1/cost-profiles/{w.profile}"),
        ok_status=200,
        role="ANALYST",
        permission=None,
        denied_role=None,
        incident_scoped=False,
    ),
    ("POST", "/api/v1/cost-profiles"): RouteCases(
        allowed=("authorized staff",),
        denied=("wrong role or identity",),
        call=lambda w: Call(
            "/api/v1/cost-profiles",
            {
                "name": "Example",
                "region": "Cairo",
                "currency": "EGP",
                "source": "Test",
                "valid_from": "2026-01-01",
            },
        ),
        ok_status=201,
        role="ANALYST",
        permission="cost.edit_profile",
        denied_role="AGENCY_ADMIN",
        incident_scoped=False,
    ),
    ("PATCH", "/api/v1/cost-profiles/{profile_id}"): RouteCases(
        allowed=("authorized staff",),
        denied=("wrong role or identity",),
        call=lambda w: Call(f"/api/v1/cost-profiles/{w.profile}", {"name": "Changed"}),
        ok_status=200,
        role="ANALYST",
        permission="cost.edit_profile",
        denied_role="AGENCY_ADMIN",
        incident_scoped=False,
    ),
    ("GET", "/api/v1/incidents/{incident_id}/rasters"): RouteCases(
        allowed=("authorized staff",),
        denied=("wrong role or identity",),
        call=lambda w: Call(f"/api/v1/incidents/{w.incident}/rasters"),
        ok_status=200,
        role="ANALYST",
        permission="incident.view",
        denied_role="AGENCY_ADMIN",
        incident_scoped=True,
    ),
    ("GET", "/api/v1/incidents/{incident_id}/layers"): RouteCases(
        allowed=("authorized staff",),
        denied=("wrong role or identity",),
        call=lambda w: Call(f"/api/v1/incidents/{w.incident}/layers"),
        ok_status=200,
        role="ANALYST",
        permission="incident.view",
        denied_role="AGENCY_ADMIN",
        incident_scoped=True,
    ),
    ("GET", "/api/v1/incidents/{incident_id}/map"): RouteCases(
        allowed=("authorized staff",),
        denied=("wrong role or identity",),
        call=lambda w: Call(f"/api/v1/incidents/{w.incident}/map"),
        ok_status=200,
        role="ANALYST",
        permission="incident.view",
        denied_role="AGENCY_ADMIN",
        incident_scoped=True,
    ),
    ("GET", "/api/v1/incidents/{incident_id}/exports/geojson"): RouteCases(
        allowed=("authorized staff",),
        denied=("wrong role or identity",),
        call=lambda w: Call(
            f"/api/v1/incidents/{w.incident}/exports/geojson", params={"layer": "buildings"}
        ),
        ok_status=200,
        role="ANALYST",
        permission="incident.view",
        denied_role="AGENCY_ADMIN",
        incident_scoped=True,
    ),
    (
        "POST",
        "/api/v1/incidents/{incident_id}/capture-sessions/{session_id}/rasters/register",
    ): RouteCases(
        allowed=("authorized staff",),
        denied=("wrong role or identity",),
        call=lambda w: Call(
            f"/api/v1/incidents/{w.incident}/capture-sessions/{w.capture}/rasters/register",
            {
                "product_type": "ORTHOMOSAIC",
                "expected_sha256": "a" * 64,
                "intent_id": str(w.intent),
                "resolution_m": 0.04,
                "bounds": {
                    "type": "Polygon",
                    "coordinates": [
                        [
                            [31.231, 30.041],
                            [31.239, 30.041],
                            [31.239, 30.049],
                            [31.231, 30.049],
                            [31.231, 30.041],
                        ]
                    ],
                },
            },
        ),
        ok_status=202,
        role="ANALYST",
        permission="analysis.run",
        denied_role="AGENCY_ADMIN",
        incident_scoped=True,
    ),
    ("GET", "/api/v1/reports/shared"): RouteCases(
        allowed=("reporting analyst",),
        denied=("wrong role or identity",),
        call=lambda w: Call("/api/v1/reports/shared"),
        ok_status=200,
        role="ANALYST",
        permission="incident.view",
        denied_role="AGENCY_ADMIN",
        incident_scoped=False,
    ),
    ("GET", "/api/v1/incidents/{incident_id}/reports"): RouteCases(
        allowed=("reporting analyst",),
        denied=("wrong role or identity",),
        call=lambda w: Call(f"/api/v1/incidents/{w.incident}/reports"),
        ok_status=200,
        role="ANALYST",
        permission="incident.view",
        denied_role="AGENCY_ADMIN",
        incident_scoped=True,
    ),
    ("POST", "/api/v1/incidents/{incident_id}/reports"): RouteCases(
        allowed=("reporting analyst",),
        denied=("wrong role or identity",),
        call=lambda w: Call(
            f"/api/v1/incidents/{w.incident}/reports",
            {"report_type": "FULL_INCIDENT", "title": "Situation"},
        ),
        ok_status=201,
        role="ANALYST",
        permission="report.generate",
        denied_role="FIELD_RESPONDER",
        incident_scoped=True,
    ),
    ("GET", "/api/v1/incidents/{incident_id}/reports/{report_id}"): RouteCases(
        allowed=("reporting analyst",),
        denied=("wrong role or identity",),
        call=lambda w: Call(f"/api/v1/incidents/{w.incident}/reports/{w.report}"),
        ok_status=200,
        role="ANALYST",
        permission="incident.view",
        denied_role="AGENCY_ADMIN",
        incident_scoped=True,
    ),
    ("GET", "/api/v1/incidents/{incident_id}/reports/{report_id}/pdf"): RouteCases(
        allowed=("reporting analyst",),
        denied=("wrong role or identity",),
        call=lambda w: Call(f"/api/v1/incidents/{w.incident}/reports/{w.report}/pdf"),
        ok_status=200,
        role="ANALYST",
        permission="incident.view",
        denied_role="AGENCY_ADMIN",
        incident_scoped=True,
    ),
    ("POST", "/api/v1/incidents/{incident_id}/reports/{report_id}/export-pdf"): RouteCases(
        allowed=("reporting analyst",),
        denied=("wrong role or identity",),
        call=lambda w: Call(f"/api/v1/incidents/{w.incident}/reports/{w.report}/export-pdf", {}),
        ok_status=202,
        role="ANALYST",
        permission="report.generate",
        denied_role="FIELD_RESPONDER",
        incident_scoped=True,
    ),
    ("PATCH", "/api/v1/incidents/{incident_id}/reports/{report_id}"): RouteCases(
        allowed=("authoring commander",),
        denied=("wrong role or identity",),
        call=lambda w: Call(
            f"/api/v1/incidents/{w.incident}/reports/{w.report}", {"title": "Review"}
        ),
        ok_status=200,
        role="COMMANDER",
        permission="report.generate",
        denied_role="FIELD_RESPONDER",
        incident_scoped=True,
    ),
    ("POST", "/api/v1/incidents/{incident_id}/reports/{report_id}/submit"): RouteCases(
        allowed=("authoring commander",),
        denied=("wrong role or identity",),
        call=lambda w: Call(f"/api/v1/incidents/{w.incident}/reports/{w.report}/submit"),
        ok_status=200,
        role="COMMANDER",
        permission="report.generate",
        denied_role="FIELD_RESPONDER",
        incident_scoped=True,
    ),
    ("POST", "/api/v1/incidents/{incident_id}/reports/{report_id}/approve"): RouteCases(
        allowed=("authoring commander",),
        denied=("wrong role or identity",),
        call=lambda w: Call(f"/api/v1/incidents/{w.incident}/reports/{w.report}/approve", {}),
        ok_status=200,
        role="COMMANDER",
        permission="report.approve",
        denied_role="FIELD_RESPONDER",
        incident_scoped=True,
    ),
    ("POST", "/api/v1/incidents/{incident_id}/reports/{report_id}/return"): RouteCases(
        allowed=("authoring commander",),
        denied=("wrong role or identity",),
        call=lambda w: Call(
            f"/api/v1/incidents/{w.incident}/reports/{w.report}/return",
            {"review_note": "More detail needed"},
        ),
        ok_status=200,
        role="COMMANDER",
        permission="report.approve",
        denied_role="FIELD_RESPONDER",
        incident_scoped=True,
    ),
    ("POST", "/api/v1/incidents/{incident_id}/reports/{report_id}/publish"): RouteCases(
        allowed=("authoring commander",),
        denied=("wrong role or identity",),
        call=lambda w: Call(f"/api/v1/incidents/{w.incident}/reports/{w.report}/publish"),
        ok_status=200,
        role="COMMANDER",
        permission="report.approve",
        denied_role="FIELD_RESPONDER",
        incident_scoped=True,
    ),
    ("POST", "/api/v1/incidents/{incident_id}/reports/{report_id}/shares"): RouteCases(
        allowed=("authoring commander",),
        denied=("wrong role or identity",),
        call=lambda w: Call(
            f"/api/v1/incidents/{w.incident}/reports/{w.report}/shares",
            {"agency_ids": [str(w.guest)]},
        ),
        ok_status=201,
        role="COMMANDER",
        permission="report.share",
        denied_role="FIELD_RESPONDER",
        incident_scoped=True,
    ),
    ("POST", "/api/v1/incidents/{incident_id}/similar-incidents"): RouteCases(
        allowed=("member reaches disabled feature",),
        denied=("no incident visibility",),
        call=lambda w: Call(
            f"/api/v1/incidents/{w.incident}/similar-incidents", {"image_id": str(w.image)}
        ),
        ok_status=409,
        role="ANALYST",
        permission="incident.view",
        denied_role="AGENCY_ADMIN",
        incident_scoped=True,
    ),
    ("GET", "/api/v1/roles"): RouteCases(
        allowed=("any active staff user",),
        denied=("covered by the standard denials",),
        call=lambda _w: Call("/api/v1/roles"),
        ok_status=200,
    ),
    ("GET", "/api/v1/agencies"): RouteCases(
        allowed=("any active staff user",),
        denied=("a cursor carried to another filter",),
        call=lambda _w: Call("/api/v1/agencies", params={"limit": "5"}),
        ok_status=200,
    ),
    ("GET", "/api/v1/agencies/{agency_id}"): RouteCases(
        allowed=("any active staff user",),
        denied=("an unknown agency",),
        call=lambda w: Call(f"/api/v1/agencies/{w.home_agency}"),
        ok_status=200,
    ),
    ("POST", "/api/v1/admin/agencies"): RouteCases(
        allowed=("platform admin",),
        denied=("test_a_bad_new_agency_is_refused",),
        call=lambda _w: Call(
            "/api/v1/admin/agencies", {"name": f"Matrix {uuid4()}", "agency_type": "EMS"}
        ),
        ok_status=201,
        role="PLATFORM_ADMIN",
        permission="agency.manage",
        denied_role="AGENCY_ADMIN",
    ),
    ("PATCH", "/api/v1/agencies/{agency_id}"): RouteCases(
        allowed=("agency admin of the agency", "platform admin"),
        denied=("test_an_agency_admin_edits_only_some_fields_of_their_own_agency",),
        call=lambda w: Call(f"/api/v1/agencies/{w.home_agency}", {"phone": "+20 100"}),
        ok_status=200,
        role="AGENCY_ADMIN",
        permission="user.manage",
        denied_role="COMMANDER",
    ),
    ("GET", "/api/v1/users"): RouteCases(
        allowed=("any active staff user, within RLS",),
        denied=("test_users_see_their_agency_and_partners_and_contacts_only_where_they_manage",),
        call=lambda _w: Call("/api/v1/users", params={"limit": "5"}),
        ok_status=200,
    ),
    ("GET", "/api/v1/users/{user_id}"): RouteCases(
        allowed=("a colleague", "a partner agency's user", "platform admin"),
        denied=("test_users_see_their_agency_and_partners_and_contacts_only_where_they_manage",),
        call=lambda w: Call(f"/api/v1/users/{w.colleague}"),
        ok_status=200,
    ),
    ("POST", "/api/v1/users"): RouteCases(
        allowed=("agency admin into their agency", "platform admin"),
        denied=("test_a_bad_invitation_is_refused",),
        call=lambda _w: Call(
            "/api/v1/users",
            {
                "full_name": "Matrix Invitee",
                "email": f"matrix-{uuid4().hex[:12]}@example.test",
                "role_code": "ANALYST",
            },
        ),
        ok_status=201,
        role="AGENCY_ADMIN",
        permission="user.manage",
        denied_role="COMMANDER",
    ),
    ("PATCH", "/api/v1/users/{user_id}"): RouteCases(
        allowed=("agency admin of the user's agency", "platform admin"),
        denied=("test_a_bad_user_change_is_refused",),
        call=lambda w: Call(f"/api/v1/users/{w.colleague}", {"job_title": "Medic"}),
        ok_status=200,
        role="AGENCY_ADMIN",
        permission="user.manage",
        denied_role="COMMANDER",
    ),
    ("POST", "/api/v1/users/{user_id}/suspend"): RouteCases(
        allowed=("agency admin of the user's agency", "platform admin"),
        denied=("test_suspension_and_reactivation_are_refused_outside_the_rules",),
        call=lambda w: Call(f"/api/v1/users/{w.colleague}/suspend"),
        ok_status=200,
        role="AGENCY_ADMIN",
        permission="user.manage",
        denied_role="COMMANDER",
    ),
    ("POST", "/api/v1/users/{user_id}/reactivate"): RouteCases(
        allowed=("agency admin of the user's agency", "platform admin"),
        denied=("test_suspension_and_reactivation_are_refused_outside_the_rules",),
        call=lambda w: Call(f"/api/v1/users/{w.suspended_colleague}/reactivate"),
        ok_status=200,
        role="AGENCY_ADMIN",
        permission="user.manage",
        denied_role="COMMANDER",
    ),
    ("POST", "/api/v1/users/{user_id}/invitation"): RouteCases(
        allowed=("agency admin of the user's agency", "platform admin"),
        denied=("test_a_resent_invitation_replaces_the_old_link",),
        call=lambda w: Call(f"/api/v1/users/{w.invited_colleague}/invitation"),
        ok_status=200,
        role="AGENCY_ADMIN",
        permission="user.manage",
        denied_role="COMMANDER",
    ),
    ("GET", "/api/v1/admin/audit-log"): RouteCases(
        allowed=("platform admin",),
        denied=("test_only_the_platform_admin_reads_the_audit_trail",),
        call=lambda _w: Call("/api/v1/admin/audit-log", params={"limit": "5"}),
        ok_status=200,
        role="PLATFORM_ADMIN",
        permission="agency.manage",
        denied_role="AGENCY_ADMIN",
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
    return (
        _operations_of(app)
        - PUBLIC
        - MATRIX.keys()
        - CITIZEN_MATRIX.keys()
        - CITIZEN_REQUEST_MATRIX.keys()
    )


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
                if dependant.call.alternate:
                    permissions.add(dependant.call.alternate)
            stack.extend(dependant.dependencies)
        for method in context.methods or ():
            found[(method, context.path)] = permissions
    return found


def _matrix_mismatches(app: FastAPI, matrix: dict[tuple[str, str], RouteCases]) -> list[str]:
    problems: list[str] = []
    required = _required_permissions(app)
    for op, cases in matrix.items():
        declared = {cases.permission} if cases.permission is not None else set()
        if cases.alternate:
            declared.add(cases.alternate)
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
    assert not CITIZEN_REQUEST_MATRIX.keys() - _operations("test")
    assert not CITIZEN_REQUEST_MATRIX.keys() & (PUBLIC | MATRIX.keys() | CITIZEN_MATRIX.keys())
    assert not CITIZEN_MATRIX.keys() - _operations("test")
    assert not CITIZEN_MATRIX.keys() & (PUBLIC | MATRIX.keys())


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
    missing = [op for op, cases in MATRIX.items() if cases.permission and cases.denied_role is None]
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


@dataclass(frozen=True)
class MatrixData:
    factory: Factory
    owner: AsyncEngine


@pytest.fixture
def matrix_data(factory: Factory, owner: AsyncEngine) -> MatrixData:
    return MatrixData(factory, owner)


async def _headers_for(
    denial: Denial | None,
    cases: RouteCases,
    world: World,
    client: httpx.AsyncClient,
    matrix_data: MatrixData,
) -> dict[str, str]:
    factory, owner = matrix_data.factory, matrix_data.owner
    if denial == "no session":
        return {}
    if denial == "forged token":
        return {"Authorization": f"Bearer {FORGED}"}
    if denial == "wrong role":
        if cases.denied_role is None:
            msg = "a permission route must name a role without the permission"
            raise AssertionError(msg)
        if cases.permission == "incident.view":
            # All seeded roles have this permission. Revoke it for this case only.
            async with owner.begin() as conn:
                await conn.execute(
                    text(
                        "DELETE FROM role_permissions WHERE role_code=:role "
                        "AND permission_code='incident.view'"
                    ),
                    {"role": cases.denied_role},
                )
        user = await signed_in(
            client, factory, agency_id=_agency_for(cases.denied_role, world), role=cases.denied_role
        )
        return user.headers
    agency = await factory.agency() if denial == "other agency" else world.home_agency
    user = await signed_in(
        client, factory, agency_id=_agency_for(cases.role, world, agency), role=cases.role
    )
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
    own = {
        "incident_id": {str(world.incident)},
        "agency_id": {str(world.guest)}
        if "/withdraw" in operation[1]
        else {str(world.home_agency)},
        "track_id": {str(world.track)},
        "detection_id": {str(world.detection)},
        "request_id": {str(world.request)},
        "citizen_id": {str(world.citizen)},
        "case_id": {str(world.case)},
        "facility_id": {str(world.facility)},
        "image_id": {str(world.image)},
        "model_id": {str(world.model)},
        "job_id": {str(world.job)},
        "building_id": {str(world.building)},
        "assessment_id": {str(world.assessment)},
        "report_id": {str(world.report)},
        "profile_id": {str(world.profile)},
        "rule_id": {str(world.rule)},
        "route_id": {str(world.route)},
        "alert_id": {str(world.alert)},
        "hazard_id": {str(world.hazard)},
        "asset_id": {str(world.asset)},
        "segment_id": {str(world.segment)},
        "media_id": {str(world.intent)},
        "intent_id": {str(world.intent)},
        "session_id": {str(world.capture)},
        "batch_id": {str(world.capture)},
        "file_id": {str(world.image)},
        "step_id": {str(world.job)},
        "proposal_id": {str(world.assessment)},
        "device_id": {str(world.device)},
        "sos_id": {str(world.sos)},
        "mission_id": {str(world.mission)},
        "assignment_id": {str(world.assignment)},
        "invitation_id": {str(world.assignment)},
        "zone_id": {str(world.zone)},
        "team_id": {str(world.team)},
        "vehicle_id": {str(world.vehicle)},
        "user_id": {
            str(world.member),
            str(world.colleague),
            str(world.suspended_colleague),
            str(world.invited_colleague),
        },
    }
    for name, value in match.groupdict().items():
        if value not in own.get(name, {value}):
            msg = f"{operation}: the case calls {name} {value}, not the test's own"
            raise WrongRouteError(msg)


async def _prepare_assignment(owner: AsyncEngine, world: World) -> None:
    async with owner.begin() as conn:
        await conn.execute(
            text("UPDATE missions SET status='ASSIGNED' WHERE id=:id"), {"id": world.mission}
        )
        await conn.execute(
            text(
                "INSERT INTO mission_assignments(id,mission_id,user_id)"
                " VALUES (:id,:mission,:actor)"
            ),
            {"id": world.assignment, "mission": world.mission, "actor": world.colleague},
        )


async def _upload_world(
    owner: AsyncEngine, operation: tuple[str, str], world: World, actor: UUID
) -> None:
    capture = "{session_id}" in operation[1]
    purpose = (
        "CAPTURE_IMAGE"
        if capture
        else "RASTER_PRODUCT"
        if "import-upload" in operation[1]
        else "SOS_PHOTO"
    )
    async with owner.begin() as conn:
        if capture:
            await conn.execute(
                text("""
                INSERT INTO capture_sessions(id,incident_id,source_type,phase)
                VALUES (:id,:incident,'DRONE','POST_EVENT')
            """),
                {"id": world.capture, "incident": world.incident},
            )
        if "{intent_id}" in operation[1]:
            await conn.execute(
                text("""
                INSERT INTO platform.upload_intents(id,incident_id,owner_user_id,purpose,
                      quarantine_key,declared_size,declared_mime,session_id)
                VALUES (:id,:incident,:actor,:purpose,:key,4,:mime,:capture)
            """),
                {
                    "id": world.intent,
                    "incident": world.incident,
                    "actor": actor,
                    "purpose": purpose,
                    "key": f"quarantine/{world.intent}",
                    "capture": world.capture if capture else None,
                    "mime": "image/tiff" if purpose == "RASTER_PRODUCT" else "image/jpeg",
                },
            )


async def _segment(owner: AsyncEngine, incident: UUID, operation: tuple[str, str]) -> int:
    if (
        "{segment_id}" not in operation[1]
        and "/routes" not in operation[1]
        and not operation[1].endswith("/route")
    ):
        return 1
    async with owner.begin() as conn:
        return int(
            (
                await conn.execute(
                    text("""
           WITH nodes AS (
              INSERT INTO road_nodes(incident_id,geom)
              SELECT :id,ST_SetSRID(ST_MakePoint(31.231+i*0.001,30.045),4326)
              FROM generate_series(0,1) i RETURNING id,geom
           )
           INSERT INTO road_segments(incident_id,source,target,geom,length_m,
                                     base_travel_s,cost,reverse_cost)
           SELECT :id,min(id),max(id),ST_MakeLine(geom ORDER BY id),100,10,10,10 FROM nodes
           RETURNING id
        """),
                    {"id": incident},
                )
            ).scalar_one()
        )


async def _prepare_route(operation: tuple[str, str], world: World, owner: AsyncEngine) -> None:
    mine = operation[1].endswith("/route")
    if not mine and "{route_id}" not in operation[1]:
        return
    async with owner.begin() as conn:
        if mine:
            await conn.execute(
                text("""
              INSERT INTO mission_assignments(mission_id,user_id) VALUES (:mission,:user)
            """),
                {"mission": world.mission, "user": world.colleague},
            )
        await conn.execute(
            text("""
           INSERT INTO routes(id,mission_id,incident_id,vehicle_type,origin,destination,geom,
                              length_m,est_travel_s)
           SELECT :id,:mission,incident_id,'AMBULANCE',ST_StartPoint(geom),ST_EndPoint(geom),
                  geom,length_m,base_travel_s FROM road_segments WHERE id=:edge
        """),
            {"id": world.route, "mission": world.mission if mine else None, "edge": world.segment},
        )


async def _prepare_hazards(operation: tuple[str, str], world: World, owner: AsyncEngine) -> None:
    if "{rule_id}" in operation[1]:
        async with owner.begin() as conn:
            await conn.execute(
                text("""
                INSERT INTO hazard_rules(id,code,name,description,primary_hazard_type,
                   secondary_kind,secondary_types,max_distance_m,danger_buffer_m,
                   resulting_severity,closes_roads,warning_template)
                VALUES(:id,'TEST_RULE','Test','Example','FIRE','HAZARD',ARRAY['SMOKE'],
                       1,1,1,false,'Look out')
            """),
                {"id": world.rule},
            )
    if "{alert_id}" in operation[1]:
        async with owner.begin() as conn:
            await conn.execute(
                text("""
              INSERT INTO compound_alerts(id,incident_id,rule_id,title,danger_zone,severity)
              SELECT :id,:incident,id,'Alert',
                  ST_Multi(ST_MakeEnvelope(31.231,30.041,31.235,30.045,4326)),4
              FROM hazard_rules WHERE code='ELECTRIFIED_WATER'
            """),
                {"id": world.alert, "incident": world.incident},
            )
    if "{hazard_id}" in operation[1]:
        async with owner.begin() as conn:
            await conn.execute(
                text("""
              INSERT INTO hazards(id,incident_id,hazard_type,severity,origin,reported_by,geom)
              VALUES (:id,:incident,'FIRE',3,'RESPONDER_REPORTED',:user,
                ST_SetSRID(ST_Point(31.235,30.045),4326))
            """),
                {"id": world.hazard, "incident": world.incident, "user": world.colleague},
            )
    if "{asset_id}" in operation[1]:
        async with owner.begin() as conn:
            await conn.execute(
                text("""
              INSERT INTO infrastructure_assets(id,incident_id,asset_type,geom)
              VALUES (:id,:incident,'POWER_LINE',ST_SetSRID(ST_Point(31.235,30.045),4326))
            """),
                {"id": world.asset, "incident": world.incident},
            )


async def _prepare_sos(operation: tuple[str, str], world: World, owner: AsyncEngine) -> None:
    if "{sos_id}" in operation[1]:
        async with owner.begin() as conn:
            await conn.execute(
                text("""
                INSERT INTO sos_alerts(id,incident_id,user_id,location)
                VALUES (:id,:incident,:actor,ST_SetSRID(ST_MakePoint(31,30),4326))
            """),
                {"id": world.sos, "incident": world.incident, "actor": world.colleague},
            )


async def _media(owner: AsyncEngine, world: World, user: UUID) -> None:
    async with owner.begin() as conn:
        await conn.execute(
            text("""
                INSERT INTO media_files(id,storage_key,mime_type,sha256,uploaded_by_user)
                VALUES (:id,:key,'image/png',repeat('a',64),:actor)
            """),
            {
                "id": world.intent,
                "key": f"incidents/{world.incident}/media/{world.intent}",
                "actor": user,
            },
        )


async def _reports(
    owner: AsyncEngine, incident: UUID, operation: tuple[str, str]
) -> tuple[UUID, UUID]:
    if operation[1].startswith("/api/v1/admin/citizen-requests"):
        async with owner.begin() as conn:
            citizen = await conn.scalar(
                text(
                    "INSERT INTO citizens(phone) VALUES ('+201234567898') "
                    "ON CONFLICT (phone) DO UPDATE SET phone=EXCLUDED.phone RETURNING id"
                )
            )
            unmatched = await conn.scalar(
                text("""
                INSERT INTO citizen_requests(citizen_id,request_type,location,description)
                VALUES (:c,'TRAPPED',ST_SetSRID(ST_Point(31.5,30.5),4326),'Unmatched')
                RETURNING id
            """),
                {"c": citizen},
            )
        return uuid4(), unmatched
    if "citizen-requests" in operation[1]:
        return await reports(owner, incident)
    return uuid4(), uuid4()


async def _prepare_citizens(operation: tuple[str, str], world: World, owner: AsyncEngine) -> None:
    if "{citizen_id}" not in operation[1]:
        return
    blocked = operation[1].endswith("/unblock")
    async with owner.begin() as conn:
        await conn.execute(
            text("""
            INSERT INTO citizens(id,phone,is_blocked,blocked_at,blocked_reason)
            VALUES (:id,'+201234567897',:blocked,
                    CASE WHEN :blocked THEN now() ELSE NULL END,
                    CASE WHEN :blocked THEN 'Fixture' ELSE NULL END)
        """),
            {"id": world.citizen, "blocked": blocked},
        )


async def _prepare_ingest(
    owner: AsyncEngine, operation: tuple[str, str], world: World, actor: UUID
) -> None:
    state = (
        "READY"
        if operation[1].endswith("/analyze")
        else "WAITING"
        if operation[1].endswith("/resume")
        else "UPLOADING"
    )
    digest = "a" * 64 if state == "READY" else None
    async with owner.begin() as conn:
        await conn.execute(
            text("""
            INSERT INTO platform.ingest_batches(
                id,incident_id,owner_user_id,name,state,plan_digest
            ) VALUES (:id,:incident,:owner,'Matrix Batch',:state,:digest)
        """),
            {
                "id": world.capture,
                "incident": world.incident,
                "owner": actor,
                "state": state,
                "digest": digest,
            },
        )
        if "{file_id}" in operation[1]:
            await conn.execute(
                text("""
                INSERT INTO platform.ingest_files(
                    id,batch_id,incident_id,client_id,relative_path,
                    quarantine_key,size_bytes,sha256,mime_type,media_kind,state
                ) VALUES (
                    :id,:batch,:incident,'f0','flight/f0.jpg',
                    'quarantine/'||CAST(CAST(:id AS uuid) AS text),1024,:sha,'image/jpeg','PHOTO',:file_state
                )
            """),
                {
                    "id": world.image,
                    "file_state": "VERIFIED" if operation[1].endswith("/download") else "DECLARED",
                    "batch": world.capture,
                    "incident": world.incident,
                    "sha": "a" * 64,
                },
            )
        if operation[1].endswith("/parts"):
            await conn.execute(
                text("""
                INSERT INTO platform.ingest_file_parts
                    (file_id,upload_generation,part_number,size_bytes,etag)
                VALUES (:id,1,1,1024,repeat('b',32))
                """),
                {"id": world.image},
            )
        if "{step_id}" in operation[1] or "{proposal_id}" in operation[1]:
            await conn.execute(
                text("""
                INSERT INTO platform.ingest_steps(
                    id,batch_id,incident_id,logical_key,stage,state
                ) VALUES (:id,:batch,:incident,'matrix_step','ORTHOMOSAIC','FAILED')
            """),
                {"id": world.job, "batch": world.capture, "incident": world.incident},
            )
        if operation[1].endswith("/resume"):
            await conn.execute(
                text("""
                INSERT INTO ai_models(
                    id,name,version,task,architecture,weights_uri,weights_sha256,
                    metrics,is_active
                ) VALUES (
                    uuidv7(),'MatrixDamage','1','DAMAGE_CLASSIFICATION','Test',
                    'models/test.onnx',repeat('a',64),jsonb_build_object('f1',0.8),true
                )
            """)
            )
            await conn.execute(
                text("""
                INSERT INTO platform.ingest_steps(
                    id,batch_id,incident_id,logical_key,stage,state,blocker_codes
                ) VALUES (
                    :id,:batch,:incident,'damage_step','BUILDING_DAMAGE',
                    'WAITING_MODEL',ARRAY['model_unapproved']
                )
            """),
                {"id": world.job, "batch": world.capture, "incident": world.incident},
            )
        if "{proposal_id}" in operation[1]:
            await conn.execute(
                text("""
                INSERT INTO platform.ingest_proposals(
                    id,batch_id,incident_id,step_id,proposal_kind
                ) VALUES (:id,:batch,:incident,:step,'DAMAGE')
            """),
                {
                    "id": world.assessment,
                    "batch": world.capture,
                    "incident": world.incident,
                    "step": world.job,
                },
            )


async def _prepare_roster(operation: tuple[str, str], world: World, owner: AsyncEngine) -> None:
    if not operation[1].endswith("/assignments/{assignment_id}/revoke"):
        return
    async with owner.begin() as conn:
        await conn.execute(
            text("""
            INSERT INTO platform.incident_assignments(
                id,incident_id,agency_id,user_id,role_code,issued_by,state,accepted_at
            ) VALUES (
                :id,:incident,:agency,:user,'FIELD_RESPONDER',:by,'ACTIVE',now()
            )
        """),
            {
                "id": world.assignment,
                "incident": world.incident,
                "agency": world.home_agency,
                "user": world.colleague,
                "by": world.member,
            },
        )


async def _sample(
    owner: AsyncEngine, incident: UUID, operation: tuple[str, str]
) -> tuple[UUID, int]:
    if "{track_id}" in operation[1] or "{detection_id}" in operation[1]:
        return await sample(owner, incident)
    return uuid4(), 1


@dataclass(frozen=True, slots=True)
class Trial:
    operation: tuple[str, str]
    cases: RouteCases
    denial: Denial | None


async def _credentials(
    trial: Trial,
    client: httpx.AsyncClient,
    matrix_data: MatrixData,
    world: World,
) -> tuple[dict[str, str], World]:
    operation, cases, denial = trial.operation, trial.cases, trial.denial
    factory = matrix_data.factory
    home = world.home_agency
    incident = world.incident
    if operation[1].endswith("/rasters/register") and denial is None:
        participant = await signed_in(client, factory, agency_id=home, role=cases.role)
        headers = participant.headers
        async with matrix_data.owner.begin() as conn:
            await conn.execute(
                text("""
              WITH f AS (INSERT INTO media_files(storage_key,mime_type,sha256,uploaded_by_user)
               VALUES (:key,'image/tiff',repeat('a',64),:actor) RETURNING id)
              INSERT INTO platform.upload_intents(id,incident_id,owner_user_id,purpose,
                quarantine_key,declared_size,declared_mime,status,result_id)
              SELECT :id,:incident,:actor,'RASTER_PRODUCT','quarantine/'||id::text,20,'image/tiff',
                     'ACCEPTED',id FROM f
            """),
                {
                    "id": world.intent,
                    "incident": incident,
                    "actor": participant.user_id,
                    "key": f"incidents/{incident}/media/{world.intent}",
                },
            )
    elif operation[1].endswith(("/roads/import", "/buildings/import")) and denial is None:
        participant = await signed_in(client, factory, agency_id=home, role=cases.role)
        headers = participant.headers
        async with matrix_data.owner.begin() as conn:
            await conn.execute(
                text("""
             INSERT INTO platform.upload_intents(id,incident_id,owner_user_id,purpose,
                quarantine_key,declared_size,declared_mime,status,result_id)
             VALUES (:id,:incident,:actor,'BASE_MAP_IMPORT',:key,20,'application/geo+json',
                   'ACCEPTED',uuidv7())
            """),
                {
                    "id": world.intent,
                    "incident": incident,
                    "actor": participant.user_id,
                    "key": f"quarantine/{world.intent}",
                },
            )
    elif "{media_id}" in operation[1] and denial is None:
        participant = await signed_in(client, factory, agency_id=home, role=cases.role)
        headers = participant.headers
        await _media(matrix_data.owner, world, participant.user_id)
    elif "upload-intents" in operation[1] and denial is None:
        participant = await signed_in(client, factory, agency_id=home, role=cases.role)
        headers = participant.headers
        await _upload_world(matrix_data.owner, operation, world, participant.user_id)
    elif denial is None and "{device_id}" in operation[1]:
        actor = await signed_in(client, factory, agency_id=home, role="FIELD_RESPONDER")
        headers = actor.headers
        async with matrix_data.owner.begin() as conn:
            await conn.execute(
                text("""
             INSERT INTO user_devices(id,user_id,platform,push_token)
             VALUES (:id,:actor,'IOS','fake')
            """),
                {"id": world.device, "actor": actor.user_id},
            )
    elif denial is None and "{batch_id}" in operation[1]:
        participant = await signed_in(client, factory, agency_id=home, role=cases.role)
        headers = participant.headers
        await _prepare_ingest(matrix_data.owner, operation, world, participant.user_id)
    elif denial is None and operation[1].endswith("/me/invitations/{invitation_id}/response"):
        responder = await signed_in(client, factory, agency_id=home, role="FIELD_RESPONDER")
        issuer = await factory.user(agency_id=home, role="COMMANDER")
        headers = responder.headers
        async with matrix_data.owner.begin() as conn:
            await conn.execute(
                text("""
                INSERT INTO platform.incident_assignments(
                    id,incident_id,agency_id,user_id,role_code,issued_by,state,expires_at
                ) VALUES (
                    :id,:incident,:agency,:user,'FIELD_RESPONDER',:by,'PENDING',
                    now() + interval '1 day'
                )
            """),
                {
                    "id": world.assignment,
                    "incident": incident,
                    "agency": home,
                    "user": responder.user_id,
                    "by": issuer,
                },
            )
    elif denial is None and operation[1].endswith(
        ("/assignments/{assignment_id}/respond", "/route")
    ):
        responder = await signed_in(client, factory, agency_id=home, role="FIELD_RESPONDER")
        headers = responder.headers
        world = replace(world, colleague=responder.user_id)
    else:
        headers = await _headers_for(denial, cases, world, client, matrix_data)
    return headers, world


async def _report_world(owner: AsyncEngine, w: World, operation: tuple[str, str]) -> None:
    if "{report_id}" not in operation[1]:
        return
    stage = {
        "approve": "PENDING_APPROVAL",
        "return": "PENDING_APPROVAL",
        "publish": "APPROVED",
        "shares": "PUBLISHED",
    }.get(operation[1].split("/")[-1], "DRAFT")
    async with owner.begin() as conn:
        await conn.execute(
            text("""
           INSERT INTO reports(id,incident_id,report_type,title,generated_by,pdf_storage_key,
                               status,approved_by,approved_at)
           VALUES (:id,:incident,'FULL_INCIDENT','Overview',:user,:key,:stage,
                   CASE WHEN :approved THEN CAST(:user AS uuid) ELSE NULL END,
                   CASE WHEN :approved THEN now() ELSE NULL END)
        """),
            {
                "id": w.report,
                "stage": stage,
                "approved": stage in ("PUBLISHED", "APPROVED"),
                "incident": w.incident,
                "user": w.member,
                "key": f"incidents/{w.incident}/reports/{w.report}/{w.intent}.pdf",
            },
        )


async def _buildings(owner: AsyncEngine, w: World, operation: tuple[str, str]) -> None:
    path = operation[1]
    if "{building_id}" in path:
        await buildings.building(owner, w.incident, w.building, w.member)
    if "{assessment_id}" in path:
        await buildings.pending(owner, w.building, w.assessment, w.member)
    if "{profile_id}" in path or path.endswith("/cost-estimates"):
        await buildings.profile(owner, w.profile)


async def _job_world(owner: AsyncEngine, world: World, operation: tuple[str, str]) -> None:
    if "/jobs" not in operation[1]:
        return
    await raster(owner, world.incident, world.capture)
    if "{job_id}" in operation[1]:
        async with owner.begin() as conn:
            await conn.execute(
                text("""
               INSERT INTO processing_jobs(id,incident_id,job_type,status,error_code,session_id)
               VALUES (:job,:incident,'ANALYZE','FAILED','unavailable',:capture)
            """),
                {"incident": world.incident, "job": world.job, "capture": world.capture},
            )


async def _model_world(owner: AsyncEngine, world: World, operation: tuple[str, str]) -> None:
    if "{model_id}" in operation[1]:
        async with owner.begin() as conn:
            await conn.execute(
                text("""
               INSERT INTO ai_models(id,name,version,task,architecture,
                   weights_uri,weights_sha256,metrics)
               VALUES (:id,'Test','1','PERSON_DETECTION','Test','models/test.onnx',
                       repeat('a',64),jsonb_build_object('recall',0.8))
            """),
                {"id": world.model},
            )


async def _images(owner: AsyncEngine, world: World, operation: tuple[str, str]) -> None:
    path = operation[1]
    if "upload-intents" in path or ("{session_id}" not in path and "{image_id}" not in path):
        return
    async with owner.begin() as conn:
        await conn.execute(
            text("""
           INSERT INTO capture_sessions(id,incident_id,source_type,phase)
           VALUES (:id,:incident,'DRONE','POST_EVENT')
        """),
            {"id": world.capture, "incident": world.incident},
        )
        await conn.execute(
            text("""
           INSERT INTO images(id,session_id,storage_key,sha256,width_px,height_px)
           VALUES (:id,:capture,'example',repeat('a',64),4,4)
        """),
            {"id": world.image, "capture": world.capture},
        )


async def _case_world(owner: AsyncEngine, world: World, operation: tuple[str, str]) -> None:
    path = operation[1]
    if "{case_id}" in path:
        status = (
            "DETECTED"
            if path.endswith("/verify")
            else "ASSIGNED"
            if path.endswith("/status")
            else "VERIFIED"
        )
        async with owner.begin() as conn:
            await conn.execute(
                text("""
              INSERT INTO assistance_cases(id,incident_id,code,source,reported_by,location,status)
              VALUES (:id,:incident,'TEST','RESPONDER_REPORT',:user,
                      ST_SetSRID(ST_Point(31.235,30.045),4326),:status)
            """),
                {
                    "id": world.case,
                    "incident": world.incident,
                    "user": world.member,
                    "status": status,
                },
            )
    if "{facility_id}" in path:
        async with owner.begin() as conn:
            await conn.execute(
                text("""
               INSERT INTO facilities(id,agency_id,name,facility_type,geom)
               VALUES (:id,:agency,'Test','HOSPITAL',ST_SetSRID(ST_Point(31.235,30.045),4326))
            """),
                {"id": world.facility, "agency": world.home_agency},
            )


async def _run(
    operation: tuple[str, str],
    cases: RouteCases,
    denial: Denial | None,
    client: httpx.AsyncClient,
    matrix_data: MatrixData,
) -> httpx.Response:
    factory = matrix_data.factory
    home = await factory.agency()
    member = await factory.user(agency_id=home)
    guest = await factory.agency()
    answering = operation[1].endswith("/invitations/respond")
    incident = await factory.incident(lead_agency_id=guest if answering else home)
    if answering:
        await factory.join(incident, home, status="INVITED")
    if operation[1].endswith("/withdraw"):
        await factory.join(incident, guest)
    zone = await factory.zone(incident) if "{zone_id}" in operation[1] else uuid4()
    mission = (
        await factory.mission(incident_id=incident, agency_id=home)
        if "{mission_id}" in operation[1]
        or operation[1].endswith(("/routes", "/cases/{case_id}/assign"))
        else uuid4()
    )
    original, request = await _reports(matrix_data.owner, incident, operation)
    track, detection = await _sample(matrix_data.owner, incident, operation)
    world = World(
        mission=mission,
        assignment=uuid4(),
        sos=uuid4(),
        device=uuid4(),
        capture=uuid4(),
        track=track,
        detection=detection,
        original=original,
        request=request,
        citizen=uuid4(),
        case=uuid4(),
        facility=uuid4(),
        image=uuid4(),
        model=uuid4(),
        job=uuid4(),
        building=uuid4(),
        assessment=uuid4(),
        report=uuid4(),
        profile=uuid4(),
        rule=uuid4(),
        route=uuid4(),
        alert=uuid4(),
        hazard=uuid4(),
        asset=uuid4(),
        segment=await _segment(matrix_data.owner, incident, operation),
        intent=uuid4(),
        guest=guest,
        zone=zone,
        member=member,
        team=await factory.team(agency_id=home, members=(member,)),
        vehicle=await factory.vehicle(agency_id=home),
        home_agency=home,
        incident=incident,
        colleague=await factory.user(agency_id=home),
        suspended_colleague=await factory.user(agency_id=home, status="SUSPENDED"),
        invited_colleague=await factory.user(agency_id=home, status="INVITED"),
    )
    call = cases.call(world)
    _check_call(operation, call, world)
    headers, world = await _credentials(Trial(operation, cases, denial), client, matrix_data, world)
    if operation[1].endswith("/mfa/confirm") and denial is None:
        call = Call(call.path, {"code": await enrollment_code(client, headers)})
    await _report_world(matrix_data.owner, world, operation)
    await _buildings(matrix_data.owner, world, operation)
    await _job_world(matrix_data.owner, world, operation)
    await _model_world(matrix_data.owner, world, operation)
    await _images(matrix_data.owner, world, operation)
    await _case_world(matrix_data.owner, world, operation)
    await _prepare_route(operation, world, matrix_data.owner)
    await _prepare_hazards(operation, world, matrix_data.owner)
    await _prepare_sos(operation, world, matrix_data.owner)
    await _prepare_citizens(operation, world, matrix_data.owner)
    await _prepare_roster(operation, world, matrix_data.owner)
    if operation[0] in {"POST", "PATCH"} and (
        "/export-pdf" in operation[1]
        or "/rasters/register" in operation[1]
        or "/buildings/" in operation[1]
        or "/jobs" in operation[1]
        or "/cases" in operation[1]
        or operation[1].endswith("/hazards")
        or "/roads/" in operation[1]
        or "upload-intents" in operation[1]
        or "/ingest-batches" in operation[1]
        or operation[1].endswith(
            ("/positions", "/sos", "/devices", "/assignments", "/revoke", "/response")
        )
    ):
        headers["Idempotency-Key"] = str(uuid4())
    if "/missions/{mission_id}/assignments/{assignment_id}" in operation[1]:
        await _prepare_assignment(matrix_data.owner, world)
    if "{mission_id}" in operation[1] and operation[1].endswith(("/status", "/respond")):
        headers["Idempotency-Key"] = str(uuid4())
    return await client.request(
        operation[0], call.path, json=call.json, params=call.params, headers=headers
    )


def _object_head(_client: object, operation: str, _params: object) -> dict[str, int]:
    assert operation == "HeadObject"
    return {"ContentLength": 4}


def _s3_stub(_client: object, operation: str, _params: object) -> dict[str, object]:
    if operation == "HeadObject":
        return {"ContentLength": 1024, "ETag": '"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"'}
    if operation == "ListParts":
        return {"Parts": [], "IsTruncated": False}
    return {}


@pytest.mark.parametrize(("operation", "denial"), _cases())
async def test_matrix_case(
    operation: tuple[str, str],
    denial: Denial | None,
    db_client: httpx.AsyncClient,
    matrix_data: MatrixData,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    if ("upload-intents" in operation[1] and operation[1].endswith("/complete")) or (
        "ingest-batches" in operation[1] and operation[1].endswith(("/complete", "/parts"))
    ):
        # Only stub the object-store boundary. Real SeaweedFS is covered separately.
        monkeypatch.setattr(
            "botocore.client.BaseClient._make_api_call",
            _object_head if "upload-intents" in operation[1] else _s3_stub,
        )
    cases = MATRIX[operation]
    response = await _run(operation, cases, denial, db_client, matrix_data)
    expected = cases.ok_status if denial is None else EXPECTED[denial]
    assert response.status_code == expected, response.text
    if denial is None and "ingest-batches" in operation[1] and operation[1].endswith("/parts"):
        # Resume rechecks the same storage-confirmed part after a page reload.
        assert len(response.json()["confirmed"]) == 1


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
        params.extend(pytest.param(op, cases, d, id=f"{op[1]} {d}") for d in GUARDED_DENIALS[op])
    params.append(
        pytest.param(next(iter(GUARDED_MATRIX)), ADMIN_ACTS, "wrong role", id="admin acts")
    )
    return params


@pytest.mark.parametrize(("operation", "cases", "denial"), _self_test_cases())
async def test_the_runner_runs_every_denial_against_a_guarded_route(
    operation: tuple[str, str],
    cases: RouteCases,
    denial: Denial | None,
    matrix_client: httpx.AsyncClient,
    matrix_data: MatrixData,
) -> None:
    response = await _run(operation, cases, denial, matrix_client, matrix_data)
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
    matrix_data: MatrixData,
) -> None:
    cases = _unguarded_cases(operation)
    response = await _run(operation, cases, denial, matrix_client, matrix_data)
    # Without its guard the route lets the denied identity through, so the
    # matrix case (which expects EXPECTED[denial]) would fail: the missing
    # guard is visible.
    assert response.status_code == 204, response.text


async def test_the_runner_refuses_a_case_that_calls_another_route(
    matrix_client: httpx.AsyncClient, matrix_data: MatrixData
) -> None:
    # N1: the unguarded route filed with its guarded twin's call would
    # otherwise pass every denial by testing the twin.
    operation = ("POST", "/api/v1/_matrix_unguarded/incidents/{incident_id}/act")
    swapped = GUARDED_MATRIX[("POST", "/api/v1/_matrix/incidents/{incident_id}/act")]
    with pytest.raises(WrongRouteError, match="the case calls"):
        await _run(operation, swapped, "other agency", matrix_client, matrix_data)


def test_a_case_must_call_the_tests_own_incident() -> None:
    world = World(
        team=UUID(int=7),
        vehicle=UUID(int=8),
        member=UUID(int=9),
        guest=UUID(int=10),
        zone=UUID(int=11),
        assignment=UUID(int=12),
        sos=UUID(int=14),
        device=UUID(int=15),
        capture=UUID(int=16),
        track=UUID(int=24),
        detection=25,
        original=UUID(int=26),
        request=UUID(int=27),
        citizen=UUID(int=28),
        case=UUID(int=29),
        facility=UUID(int=30),
        image=UUID(int=31),
        model=UUID(int=32),
        job=UUID(int=33),
        building=UUID(int=34),
        assessment=UUID(int=35),
        report=UUID(int=37),
        profile=UUID(int=36),
        rule=UUID(int=23),
        route=UUID(int=22),
        alert=UUID(int=21),
        hazard=UUID(int=19),
        asset=UUID(int=20),
        segment=18,
        intent=UUID(int=17),
        mission=UUID(int=13),
        home_agency=UUID(int=1),
        incident=UUID(int=2),
        colleague=UUID(int=4),
        suspended_colleague=UUID(int=5),
        invited_colleague=UUID(int=6),
    )
    operation = ("POST", "/api/v1/_matrix/incidents/{incident_id}/act")
    _check_call(operation, Call(f"/api/v1/_matrix/incidents/{world.incident}/act"), world)
    with pytest.raises(WrongRouteError, match="not the test's own"):
        _check_call(operation, Call(f"/api/v1/_matrix/incidents/{UUID(int=3)}/act"), world)
    with pytest.raises(WrongRouteError, match="the case calls"):
        _check_call(("GET", "/api/v1/me"), Call("/api/v1/me/extra"), world)
    users = ("GET", "/api/v1/users/{user_id}")
    _check_call(users, Call(f"/api/v1/users/{world.colleague}"), world)
    with pytest.raises(WrongRouteError, match="not the test's own"):
        _check_call(users, Call(f"/api/v1/users/{UUID(int=7)}"), world)
    agencies = ("PATCH", "/api/v1/agencies/{agency_id}")
    _check_call(agencies, Call(f"/api/v1/agencies/{world.home_agency}"), world)
    with pytest.raises(WrongRouteError, match="not the test's own"):
        _check_call(agencies, Call(f"/api/v1/agencies/{UUID(int=8)}"), world)
