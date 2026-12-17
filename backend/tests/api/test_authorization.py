"""Authorization, first wall (step 2.3, rule B4, OD-27).

Test-only routes stand in for the real ones that later phases add: each pairs
``require(permission)`` with one of the incident-scoped checks in
``core.access``, so the rules are proven against the real database, the real
logins and RLS before any domain uses them.
"""

from __future__ import annotations

from collections.abc import AsyncIterator
from functools import partial
from typing import Annotated
from uuid import UUID

import httpx
import pytest
from asgi_lifespan import LifespanManager
from fastapi import APIRouter, Depends, FastAPI, Request, Response
from rescuevision_api.core import access
from rescuevision_api.core.auth import Principal, auth_services, require
from rescuevision_api.core.db import Engines, ping_all
from rescuevision_api.core.errors import NotFoundError
from rescuevision_api.core.uow import Database, IdentityNotSetError
from rescuevision_api.main import Replacements
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncEngine

from tests.fixtures.app import build_app, ok_probe
from tests.fixtures.database import IsolatedDatabase
from tests.fixtures.factories import Factory
from tests.fixtures.staff import signed_in

pytestmark = pytest.mark.authz

probe = APIRouter(prefix="/api/v1/_probe")


@probe.get("/incidents/{incident_id}")
async def view_incident(
    incident_id: UUID,
    request: Request,
    user: Annotated[Principal, Depends(require("incident.view"))],
) -> dict[str, object]:
    async with auth_services(request).db.as_user(user.user_id) as session:
        scope = await access.incident_member(session, user, incident_id)
    return {"participation": scope.participation, "is_historical": scope.is_historical}


@probe.post("/incidents/{incident_id}/alerts/resolve", status_code=204)
async def resolve_alert(
    incident_id: UUID,
    request: Request,
    user: Annotated[Principal, Depends(require("alert.resolve"))],
) -> Response:
    async with auth_services(request).db.as_user(user.user_id) as session:
        await access.participating_agency(session, user, incident_id)
    return Response(status_code=204)


@probe.post("/incidents/{incident_id}/missions/{mission_id}/status", status_code=204)
async def update_mission(
    incident_id: UUID,
    mission_id: UUID,
    request: Request,
    user: Annotated[Principal, Depends(require("mission.update_status"))],
) -> Response:
    async with auth_services(request).db.as_user(user.user_id) as session:
        await access.own_mission(session, user, incident_id, mission_id)
    return Response(status_code=204)


@probe.post("/agencies/{agency_id}/teams", status_code=204)
async def manage_teams(
    agency_id: UUID, user: Annotated[Principal, Depends(require("team.manage"))]
) -> Response:
    access.authoring_agency(user, agency_id)
    return Response(status_code=204)


def with_probe(app: FastAPI) -> FastAPI:
    app.include_router(probe)
    return app


@pytest.fixture
async def api(
    database: IsolatedDatabase, engines: Engines, fakes: Replacements
) -> AsyncIterator[httpx.AsyncClient]:
    app = with_probe(
        build_app(
            database.settings(),
            {
                "database": partial(ping_all, (engines.app, engines.citizen), 10),
                "storage": ok_probe,
            },
            fakes=fakes,
        )
    )
    async with (
        LifespanManager(app) as manager,
        httpx.AsyncClient(
            transport=httpx.ASGITransport(app=manager.app), base_url="https://test"
        ) as http,
    ):
        yield http


async def _two_agencies(factory: Factory) -> tuple[UUID, UUID, UUID]:
    """An incident led by the home agency, and an outside agency that never joined."""
    home = await factory.agency(agency_type="FIRE")
    outside = await factory.agency(agency_type="POLICE")
    incident = await factory.incident(lead_agency_id=home)
    return home, outside, incident


def _code(response: httpx.Response) -> str:
    return str(response.json()["code"])


# --- require(permission): 401 then 403 -------------------------------------------


async def test_a_role_without_the_permission_gets_403(
    api: httpx.AsyncClient, factory: Factory
) -> None:
    home, _, incident = await _two_agencies(factory)
    analyst = await signed_in(api, factory, agency_id=home, role="ANALYST")
    response = await api.post(
        f"/api/v1/_probe/incidents/{incident}/alerts/resolve", headers=analyst.headers
    )
    assert response.status_code == 403
    assert _code(response) == "permission_denied"


async def test_no_session_is_401_before_any_permission_check(
    api: httpx.AsyncClient, factory: Factory
) -> None:
    _, _, incident = await _two_agencies(factory)
    response = await api.post(f"/api/v1/_probe/incidents/{incident}/alerts/resolve")
    assert response.status_code == 401


async def test_the_permission_is_read_from_the_role_on_every_request(
    api: httpx.AsyncClient, factory: Factory, owner: AsyncEngine
) -> None:
    home, _, incident = await _two_agencies(factory)
    commander = await signed_in(api, factory, agency_id=home, role="COMMANDER")
    url = f"/api/v1/_probe/incidents/{incident}/alerts/resolve"
    assert (await api.post(url, headers=commander.headers)).status_code == 204
    async with owner.begin() as conn:
        await conn.execute(
            text("UPDATE users SET role_code = 'ANALYST' WHERE id = :u"),
            {"u": commander.user_id},
        )
    assert (await api.post(url, headers=commander.headers)).status_code == 403


# --- incident_member: 404 unless joined, historical or platform admin ------------


async def test_an_incident_member_sees_the_incident(
    api: httpx.AsyncClient, factory: Factory
) -> None:
    home, _, incident = await _two_agencies(factory)
    responder = await signed_in(api, factory, agency_id=home, role="FIELD_RESPONDER")
    response = await api.get(f"/api/v1/_probe/incidents/{incident}", headers=responder.headers)
    assert response.status_code == 200
    assert response.json() == {"participation": "LEAD", "is_historical": False}


@pytest.mark.parametrize("participation", ["none", "INVITED", "WITHDRAWN"])
async def test_an_agency_that_has_not_joined_gets_404(
    api: httpx.AsyncClient, factory: Factory, participation: str
) -> None:
    _, outside, incident = await _two_agencies(factory)
    if participation == "INVITED":
        await factory.join(incident, outside, status="INVITED")
    elif participation == "WITHDRAWN":
        await factory.join(incident, outside, status="WITHDRAWN")
    viewer = await signed_in(api, factory, agency_id=outside, role="COMMANDER")
    response = await api.get(f"/api/v1/_probe/incidents/{incident}", headers=viewer.headers)
    assert response.status_code == 404
    assert _code(response) == "incident_not_found"


@pytest.mark.parametrize("participation", ["none", "INVITED", "WITHDRAWN", "unknown"])
async def test_writes_answer_a_non_member_exactly_like_an_unknown_incident(
    api: httpx.AsyncClient, factory: Factory, participation: str
) -> None:
    # Visibility is decided before write eligibility, for every write: an
    # invitation or a withdrawal must not turn the 404 into a 403.
    home, outside, incident = await _two_agencies(factory)
    mission = await factory.mission(incident_id=incident, agency_id=home)
    if participation == "INVITED":
        await factory.join(incident, outside, status="INVITED")
    elif participation == "WITHDRAWN":
        await factory.join(incident, outside, status="WITHDRAWN")
    target = home if participation == "unknown" else incident  # an id that is no incident
    commander = await signed_in(api, factory, agency_id=outside, role="COMMANDER")
    for url in (
        f"/api/v1/_probe/incidents/{target}/alerts/resolve",
        f"/api/v1/_probe/incidents/{target}/missions/{mission}/status",
    ):
        response = await api.post(url, headers=commander.headers)
        assert (response.status_code, _code(response)) == (404, "incident_not_found"), url


async def test_an_unknown_incident_answers_exactly_like_a_hidden_one(
    api: httpx.AsyncClient, factory: Factory
) -> None:
    home, outside, incident = await _two_agencies(factory)
    viewer = await signed_in(api, factory, agency_id=outside, role="COMMANDER")
    hidden = await api.get(f"/api/v1/_probe/incidents/{incident}", headers=viewer.headers)
    missing = await api.get(f"/api/v1/_probe/incidents/{home}", headers=viewer.headers)
    assert (hidden.status_code, _code(hidden)) == (missing.status_code, _code(missing))


async def test_a_historical_incident_is_visible_but_read_only(
    api: httpx.AsyncClient, factory: Factory
) -> None:
    owner_agency = await factory.agency()
    historical = await factory.incident(lead_agency_id=owner_agency, historical=True)
    other = await factory.agency()
    commander = await signed_in(api, factory, agency_id=other, role="COMMANDER")
    seen = await api.get(f"/api/v1/_probe/incidents/{historical}", headers=commander.headers)
    assert seen.status_code == 200
    assert seen.json() == {"participation": None, "is_historical": True}
    acted = await api.post(
        f"/api/v1/_probe/incidents/{historical}/alerts/resolve", headers=commander.headers
    )
    # Visible, so its existence is no secret: 403, not 404 (08-testing, OD-27).
    assert acted.status_code == 403
    assert _code(acted) == "incident_read_only"


async def test_even_the_joined_agency_cannot_act_in_a_historical_incident(
    api: httpx.AsyncClient, factory: Factory
) -> None:
    home = await factory.agency()
    historical = await factory.incident(lead_agency_id=home, historical=True)
    commander = await signed_in(api, factory, agency_id=home, role="COMMANDER")
    acted = await api.post(
        f"/api/v1/_probe/incidents/{historical}/alerts/resolve", headers=commander.headers
    )
    assert acted.status_code == 403
    assert _code(acted) == "incident_read_only"


# --- participating_agency: OD-27 --------------------------------------------------


async def test_a_participating_commander_may_act(api: httpx.AsyncClient, factory: Factory) -> None:
    home, outside, incident = await _two_agencies(factory)
    await factory.join(incident, outside, status="ACTIVE")
    supporter = await signed_in(api, factory, agency_id=outside, role="COMMANDER")
    response = await api.post(
        f"/api/v1/_probe/incidents/{incident}/alerts/resolve", headers=supporter.headers
    )
    assert response.status_code == 204


async def test_another_agencys_commander_gets_404(api: httpx.AsyncClient, factory: Factory) -> None:
    _, outside, incident = await _two_agencies(factory)
    stranger = await signed_in(api, factory, agency_id=outside, role="COMMANDER")
    response = await api.post(
        f"/api/v1/_probe/incidents/{incident}/alerts/resolve", headers=stranger.headers
    )
    assert response.status_code == 404
    assert _code(response) == "incident_not_found"


async def test_the_platform_admin_sees_every_incident_but_acts_in_none(
    api: httpx.AsyncClient, factory: Factory
) -> None:
    _, _, incident = await _two_agencies(factory)
    admin = await signed_in(api, factory, agency_id=None, role="PLATFORM_ADMIN")
    seen = await api.get(f"/api/v1/_probe/incidents/{incident}", headers=admin.headers)
    assert seen.status_code == 200
    assert seen.json()["participation"] is None
    acted = await api.post(
        f"/api/v1/_probe/incidents/{incident}/alerts/resolve", headers=admin.headers
    )
    assert acted.status_code == 403
    assert _code(acted) == "incident_read_only"


async def test_an_agency_that_withdraws_loses_access_on_its_next_request(
    api: httpx.AsyncClient, factory: Factory, owner: AsyncEngine
) -> None:
    _, outside, incident = await _two_agencies(factory)
    await factory.join(incident, outside, status="ACTIVE")
    supporter = await signed_in(api, factory, agency_id=outside, role="COMMANDER")
    url = f"/api/v1/_probe/incidents/{incident}/alerts/resolve"
    assert (await api.post(url, headers=supporter.headers)).status_code == 204
    async with owner.begin() as conn:
        await conn.execute(
            text(
                "UPDATE incident_agencies SET status = 'WITHDRAWN'"
                " WHERE incident_id = :i AND agency_id = :a"
            ),
            {"i": incident, "a": outside},
        )
    withdrawn = await api.post(url, headers=supporter.headers)
    assert withdrawn.status_code == 404
    assert _code(withdrawn) == "incident_not_found"


# --- own_mission -------------------------------------------------------------------


async def test_a_responder_updates_a_mission_assigned_to_them_or_their_team(
    api: httpx.AsyncClient, factory: Factory
) -> None:
    home, _, incident = await _two_agencies(factory)
    responder = await signed_in(api, factory, agency_id=home, role="FIELD_RESPONDER")
    direct = await factory.mission(incident_id=incident, agency_id=home, user_id=responder.user_id)
    team = await factory.team(agency_id=home, members=(responder.user_id,))
    by_team = await factory.mission(incident_id=incident, agency_id=home, team_id=team)
    for mission in (direct, by_team):
        response = await api.post(
            f"/api/v1/_probe/incidents/{incident}/missions/{mission}/status",
            headers=responder.headers,
        )
        assert response.status_code == 204


async def test_a_responder_cannot_update_someone_elses_mission(
    api: httpx.AsyncClient, factory: Factory
) -> None:
    home, _, incident = await _two_agencies(factory)
    responder = await signed_in(api, factory, agency_id=home, role="FIELD_RESPONDER")
    colleague = await factory.user(agency_id=home)
    theirs = await factory.mission(incident_id=incident, agency_id=home, user_id=colleague)
    unassigned = await factory.mission(incident_id=incident, agency_id=home)
    for mission in (theirs, unassigned):
        response = await api.post(
            f"/api/v1/_probe/incidents/{incident}/missions/{mission}/status",
            headers=responder.headers,
        )
        assert response.status_code == 404
        assert _code(response) == "mission_not_found"


async def test_a_mission_must_belong_to_the_incident_in_the_path(
    api: httpx.AsyncClient, factory: Factory
) -> None:
    home, _, incident = await _two_agencies(factory)
    other_incident = await factory.incident(lead_agency_id=home)
    responder = await signed_in(api, factory, agency_id=home, role="FIELD_RESPONDER")
    mission = await factory.mission(
        incident_id=other_incident, agency_id=home, user_id=responder.user_id
    )
    response = await api.post(
        f"/api/v1/_probe/incidents/{incident}/missions/{mission}/status",
        headers=responder.headers,
    )
    assert response.status_code == 404


async def test_a_released_assignment_or_a_left_team_no_longer_counts(
    api: httpx.AsyncClient, factory: Factory, owner: AsyncEngine
) -> None:
    home, _, incident = await _two_agencies(factory)
    responder = await signed_in(api, factory, agency_id=home, role="FIELD_RESPONDER")
    direct = await factory.mission(incident_id=incident, agency_id=home, user_id=responder.user_id)
    team = await factory.team(agency_id=home, members=(responder.user_id,))
    by_team = await factory.mission(incident_id=incident, agency_id=home, team_id=team)
    async with owner.begin() as conn:
        await conn.execute(
            text("UPDATE mission_assignments SET released_at = now() WHERE mission_id = :m"),
            {"m": direct},
        )
        await conn.execute(
            text("UPDATE team_members SET left_at = now() WHERE user_id = :u"),
            {"u": responder.user_id},
        )
    for mission in (direct, by_team):
        response = await api.post(
            f"/api/v1/_probe/incidents/{incident}/missions/{mission}/status",
            headers=responder.headers,
        )
        assert response.status_code == 404


# --- authoring_agency --------------------------------------------------------------


async def test_only_the_owning_agency_changes_its_objects(
    api: httpx.AsyncClient, factory: Factory
) -> None:
    home, outside, _ = await _two_agencies(factory)
    admin = await signed_in(api, factory, agency_id=home, role="AGENCY_ADMIN")
    assert (
        await api.post(f"/api/v1/_probe/agencies/{home}/teams", headers=admin.headers)
    ).status_code == 204
    refused = await api.post(f"/api/v1/_probe/agencies/{outside}/teams", headers=admin.headers)
    assert refused.status_code == 403
    assert _code(refused) == "not_authoring_agency"


async def test_the_platform_admin_authors_no_agency_object(
    api: httpx.AsyncClient, factory: Factory
) -> None:
    home, _, _ = await _two_agencies(factory)
    admin = await signed_in(api, factory, agency_id=None, role="PLATFORM_ADMIN")
    refused = await api.post(f"/api/v1/_probe/agencies/{home}/teams", headers=admin.headers)
    assert refused.status_code == 403



# --- review N2, N6, N7, N8 ---------------------------------------------------------


def _mission_url(incident: UUID, mission: UUID) -> str:
    return f"/api/v1/_probe/incidents/{incident}/missions/{mission}/status"


async def test_a_declined_assignment_no_longer_counts(
    api: httpx.AsyncClient, factory: Factory, owner: AsyncEngine
) -> None:
    # N2: RLS (app.my_mission_ids) still counts it (OD-43); this check must not.
    home, _, incident = await _two_agencies(factory)
    responder = await signed_in(api, factory, agency_id=home, role="FIELD_RESPONDER")
    direct = await factory.mission(incident_id=incident, agency_id=home, user_id=responder.user_id)
    team = await factory.team(agency_id=home, members=(responder.user_id,))
    by_team = await factory.mission(incident_id=incident, agency_id=home, team_id=team)
    async with owner.begin() as conn:
        await conn.execute(
            text("UPDATE mission_assignments SET response = 'DECLINED' WHERE mission_id IN (:a, :b)"),
            {"a": direct, "b": by_team},
        )
    for mission in (direct, by_team):
        response = await api.post(_mission_url(incident, mission), headers=responder.headers)
        assert response.status_code == 404
        assert _code(response) == "mission_not_found"


async def test_an_accepted_assignment_counts(
    api: httpx.AsyncClient, factory: Factory, owner: AsyncEngine
) -> None:
    home, _, incident = await _two_agencies(factory)
    responder = await signed_in(api, factory, agency_id=home, role="FIELD_RESPONDER")
    mission = await factory.mission(incident_id=incident, agency_id=home, user_id=responder.user_id)
    async with owner.begin() as conn:
        await conn.execute(
            text("UPDATE mission_assignments SET response = 'ACCEPTED' WHERE mission_id = :m"),
            {"m": mission},
        )
    response = await api.post(_mission_url(incident, mission), headers=responder.headers)
    assert response.status_code == 204


async def test_an_assigned_mission_in_a_historical_incident_cannot_be_updated(
    api: httpx.AsyncClient, factory: Factory
) -> None:
    # N6: own_mission demands a live incident the agency takes part in.
    home = await factory.agency()
    historical = await factory.incident(lead_agency_id=home, historical=True)
    responder = await signed_in(api, factory, agency_id=home, role="FIELD_RESPONDER")
    mission = await factory.mission(
        incident_id=historical, agency_id=home, user_id=responder.user_id
    )
    response = await api.post(_mission_url(historical, mission), headers=responder.headers)
    assert response.status_code == 403
    assert _code(response) == "incident_read_only"


async def test_an_assigned_mission_is_lost_when_the_agency_withdraws(
    api: httpx.AsyncClient, factory: Factory, owner: AsyncEngine
) -> None:
    lead, supporter_agency, incident = await _two_agencies(factory)
    await factory.join(incident, supporter_agency, status="ACTIVE")
    responder = await signed_in(api, factory, agency_id=supporter_agency, role="FIELD_RESPONDER")
    mission = await factory.mission(
        incident_id=incident, agency_id=supporter_agency, user_id=responder.user_id
    )
    url = _mission_url(incident, mission)
    assert (await api.post(url, headers=responder.headers)).status_code == 204
    async with owner.begin() as conn:
        await conn.execute(
            text(
                "UPDATE incident_agencies SET status = 'WITHDRAWN'"
                " WHERE incident_id = :i AND agency_id = :a"
            ),
            {"i": incident, "a": supporter_agency},
        )
    del lead
    response = await api.post(url, headers=responder.headers)
    assert response.status_code == 404
    assert _code(response) == "incident_not_found"


@pytest.mark.parametrize(
    ("participation", "is_lead"), [("LEAD", True), ("SUPPORT", False), (None, False)]
)
def test_the_scope_says_whether_the_agency_leads(participation: str | None, is_lead: bool) -> None:
    scope = access.IncidentScope(
        incident_id=UUID(int=1),
        status="ACTIVE",
        is_historical=False,
        participation=participation,
        viewer_is_platform_admin=False,
    )
    assert scope.is_lead is is_lead


async def test_a_supporting_agency_is_not_the_lead(
    api: httpx.AsyncClient, factory: Factory
) -> None:
    _, outside, incident = await _two_agencies(factory)
    await factory.join(incident, outside, status="ACTIVE")
    supporter = await signed_in(api, factory, agency_id=outside, role="COMMANDER")
    seen = await api.get(f"/api/v1/_probe/incidents/{incident}", headers=supporter.headers)
    assert seen.json()["participation"] == "SUPPORT"


async def test_access_checks_refuse_any_session_but_the_users_own(
    engines: Engines, factory: Factory
) -> None:
    # N7: a check run on the worker login, or as another user, is a bug.
    home, _, incident = await _two_agencies(factory)
    user = await factory.user(agency_id=home, role="COMMANDER")
    other = await factory.user(agency_id=home, role="COMMANDER")
    principal = Principal(
        user_id=user,
        session_id=UUID(int=2),
        client_kind="MOBILE",
        agency_id=home,
        agency_name="Home",
        role_code="COMMANDER",
        full_name="User",
        email="u@example.test",
        phone=None,
        permissions=frozenset(),
    )
    db = Database(engines)
    async with db.as_worker() as session:
        with pytest.raises(IdentityNotSetError):
            await access.participating_agency(session, principal, incident)
    async with db.as_user(other) as session:
        with pytest.raises(IdentityNotSetError):
            await access.incident_member(session, principal, incident)
    async with db.as_user(user) as session:
        scope = await access.participating_agency(session, principal, incident)
    assert scope.is_lead


def _principal(user: UUID, agency: UUID | None, role: str) -> Principal:
    return Principal(
        user_id=user,
        session_id=UUID(int=3),
        client_kind="MOBILE",
        agency_id=agency,
        agency_name=None,
        role_code=role,
        full_name="User",
        email="u@example.test",
        phone=None,
        permissions=frozenset(),
    )


async def test_visibility_follows_the_database_not_a_stale_principal(
    engines: Engines, factory: Factory
) -> None:
    # N4 (retest): a platform admin demoted to commander of an invited agency
    # while a request runs. The principal loaded at the start still says
    # platform admin; the check must use what the database says now.
    _, outside, incident = await _two_agencies(factory)
    await factory.join(incident, outside, status="INVITED")
    demoted = await factory.user(agency_id=outside, role="COMMANDER")
    db = Database(engines)
    async with db.as_user(demoted) as session:
        with pytest.raises(NotFoundError):
            await access.incident_member(session, _principal(demoted, None, "PLATFORM_ADMIN"), incident)
    # And the other way round: promoted to platform admin, seen as one.
    promoted = await factory.user(agency_id=None, role="PLATFORM_ADMIN")
    async with db.as_user(promoted) as session:
        scope = await access.incident_member(
            session, _principal(promoted, outside, "COMMANDER"), incident
        )
    assert scope.viewer_is_platform_admin
