"""Agencies, users, roles and the audit log through the real API and database
(step 3.1; ID-15 to ID-24, ID-35; UC-16, UC-18; rules B2, B3, B4, OD-36).

Every request runs as a signed-in user against the real application logins, so
RLS, the users and agencies column guards and the MIG-20 functions all take
part. The API's own refusals come first; the database refuses the same things
again (database/tests/checks.sql, MIG-20).
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any
from unittest.mock import AsyncMock
from uuid import UUID, uuid4

import httpx
import pytest
from rescuevision_api.core.background import BackgroundRunner
from rescuevision_api.core.clock import FixedClock
from rescuevision_api.core.ratelimit import RateLimiter
from rescuevision_api.identity.repository import admin as admin_repo
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncEngine

from tests.fixtures.email import FakeEmailSender
from tests.fixtures.factories import Factory, RoleCode, UserStatus
from tests.fixtures.limits import UnlimitedLimiter
from tests.fixtures.queries import count_queries
from tests.fixtures.staff import STAFF_CREDENTIAL, SignedIn, signed_in

NEW_CREDENTIAL = "a long and unguessable passphrase"
SQUARE = {
    "type": "MultiPolygon",
    "coordinates": [[[[31.0, 30.0], [31.1, 30.0], [31.1, 30.1], [31.0, 30.1], [31.0, 30.0]]]],
}
# Two triangles meeting at a point: each ring is closed, but it crosses itself.
BOWTIE = {
    "type": "MultiPolygon",
    "coordinates": [[[[31.0, 30.0], [31.1, 30.1], [31.1, 30.0], [31.0, 30.1], [31.0, 30.0]]]],
}


@pytest.fixture
def limiter(clock: FixedClock) -> RateLimiter:
    """Several admin calls per test from one account; the admin bucket itself
    is tested in test_rate_limits.py."""
    return UnlimitedLimiter(clock.monotonic_ns)


@dataclass(frozen=True)
class Agency:
    id: UUID
    admin: SignedIn
    commander: SignedIn
    responder: SignedIn


async def _agency(
    client: httpx.AsyncClient, factory: Factory, *, name: str | None = None
) -> Agency:
    agency = await factory.agency(name=name)
    return Agency(
        agency,
        await signed_in(client, factory, agency_id=agency, role="AGENCY_ADMIN"),
        await signed_in(client, factory, agency_id=agency, role="COMMANDER"),
        await signed_in(client, factory, agency_id=agency, role="FIELD_RESPONDER"),
    )


async def _platform_admin(client: httpx.AsyncClient, factory: Factory) -> SignedIn:
    return await signed_in(client, factory, agency_id=None, role="PLATFORM_ADMIN")


async def _sign_in(client: httpx.AsyncClient, email: str, password: str) -> httpx.Response:
    return await client.post(
        "/api/v1/auth/login",
        json={"email": email, "password": password, "client_type": "MOBILE"},
    )


def _code(response: httpx.Response) -> str:
    return str(response.json()["code"])


# --- Roles (ID-15) ---------------------------------------------------------------------


async def test_any_staff_user_reads_the_roles_and_their_permissions(
    db_client: httpx.AsyncClient, factory: Factory
) -> None:
    home = await _agency(db_client, factory)
    response = await db_client.get("/api/v1/roles", headers=home.responder.headers)
    assert response.status_code == 200
    body = response.json()
    by_code = {role["code"]: role for role in body["roles"]}
    assert set(by_code) == {
        "PLATFORM_ADMIN",
        "AGENCY_ADMIN",
        "COMMANDER",
        "ANALYST",
        "FIELD_RESPONDER",
    }
    assert by_code["PLATFORM_ADMIN"]["scope"] == "PLATFORM"
    assert "agency.manage" in by_code["PLATFORM_ADMIN"]["permissions"]
    assert "incident.view" in by_code["COMMANDER"]["permissions"]
    assert "user.manage" in by_code["AGENCY_ADMIN"]["permissions"]
    assert "agency.manage" not in by_code["AGENCY_ADMIN"]["permissions"]
    assert {p["code"] for p in body["permissions"]} >= {"agency.manage", "user.manage"}


# --- Agencies (ID-16 to ID-18) ---------------------------------------------------------


async def test_agencies_list_by_name_in_pages_with_filters(
    db_client: httpx.AsyncClient, factory: Factory, owner: AsyncEngine
) -> None:
    home = await _agency(db_client, factory, name="AAA Home EMS")
    for name in ("AAB Fire", "AAC Fire", "AAD Police"):
        await factory.agency(name=name, agency_type="POLICE" if "Police" in name else "FIRE")
    async with owner.begin() as conn:
        await conn.execute(text("UPDATE agencies SET is_active = false WHERE name = 'AAC Fire'"))
    seen: list[str] = []
    cursor: str | None = None
    while True:
        params = {"limit": "2", **({"cursor": cursor} if cursor else {})}
        body = (
            await db_client.get("/api/v1/agencies", params=params, headers=home.responder.headers)
        ).json()
        seen += [item["name"] for item in body["items"]]
        cursor = body["next_cursor"]
        if cursor is None:
            break
    assert seen == sorted(seen)
    assert {"AAA Home EMS", "AAB Fire", "AAC Fire", "AAD Police"} <= set(seen)
    assert len(seen) == len(set(seen))

    fire = (
        await db_client.get(
            "/api/v1/agencies",
            params={"agency_type": "FIRE", "is_active": "true"},
            headers=home.responder.headers,
        )
    ).json()
    assert [item["name"] for item in fire["items"]] == ["AAB Fire"]
    assert "jurisdiction" not in fire["items"][0]

    first = (
        await db_client.get(
            "/api/v1/agencies", params={"limit": "1"}, headers=home.responder.headers
        )
    ).json()
    moved = await db_client.get(
        "/api/v1/agencies",
        params={"limit": "1", "cursor": first["next_cursor"], "agency_type": "FIRE"},
        headers=home.responder.headers,
    )
    assert (moved.status_code, _code(moved)) == (422, "invalid_cursor")
    unknown = await db_client.get(
        "/api/v1/agencies", params={"sort": "phone"}, headers=home.responder.headers
    )
    assert unknown.status_code == 422


async def test_the_platform_admin_creates_an_agency_with_its_area(
    db_client: httpx.AsyncClient, factory: Factory
) -> None:
    admin = await _platform_admin(db_client, factory)
    parent = await factory.agency()
    created = await db_client.post(
        "/api/v1/admin/agencies",
        json={
            "name": "Giza Ambulance",
            "agency_type": "EMS",
            "parent_agency_id": str(parent),
            "jurisdiction": SQUARE,
            "phone": "+20 2 1234 5678",
        },
        headers=admin.headers,
    )
    assert created.status_code == 201, created.text
    body = created.json()
    assert (body["name"], body["agency_type"], body["is_active"]) == ("Giza Ambulance", "EMS", True)
    assert body["parent_agency_id"] == str(parent)
    assert body["jurisdiction"]["type"] == "MultiPolygon"
    assert body["jurisdiction"]["coordinates"] == SQUARE["coordinates"]

    read = await db_client.get(f"/api/v1/agencies/{body['id']}", headers=admin.headers)
    assert read.json() == body
    missing = await db_client.get(f"/api/v1/agencies/{uuid4()}", headers=admin.headers)
    assert (missing.status_code, _code(missing)) == (404, "agency_not_found")


@pytest.mark.parametrize(
    ("change", "status", "code"),
    [
        ({"name": "Taken Name"}, 409, "agency_name_taken"),
        ({"parent_agency_id": str(UUID(int=7))}, 422, "agency_parent_unknown"),
        ({"jurisdiction": BOWTIE}, 422, "invalid_geometry"),
        ({"agency_type": "ARMY"}, 422, "invalid_input"),
        ({"phone": "call me"}, 422, "invalid_input"),
        ({"name": " "}, 422, "invalid_input"),
        ({"extra": 1}, 422, "invalid_input"),
    ],
)
async def test_a_bad_new_agency_is_refused(
    db_client: httpx.AsyncClient,
    factory: Factory,
    change: dict[str, object],
    status: int,
    code: str,
) -> None:
    admin = await _platform_admin(db_client, factory)
    await factory.agency(name="Taken Name")
    response = await db_client.post(
        "/api/v1/admin/agencies",
        json={"name": "A New Agency", "agency_type": "FIRE", **change},
        headers=admin.headers,
    )
    assert (response.status_code, _code(response)) == (status, code), response.text


@pytest.mark.parametrize(
    "area",
    [
        {"type": "Polygon", "coordinates": SQUARE["coordinates"][0]},
        # An open ring: the last position is not the first.
        {
            "type": "MultiPolygon",
            "coordinates": [[[[31.0, 30.0], [31.1, 30.0], [31.1, 30.1], [31.0, 30.1]]]],
        },
        {"type": "MultiPolygon", "coordinates": [[[[31.0, 30.0], [31.1, 30.0], [31.0, 30.0]]]]},
        {
            "type": "MultiPolygon",
            "coordinates": [[[[181.0, 30.0], [31.1, 30.0], [31.1, 30.1], [181.0, 30.0]]]],
        },
        {"type": "MultiPolygon", "coordinates": []},
    ],
)
async def test_an_area_that_is_not_a_closed_bounded_multipolygon_is_refused(
    db_client: httpx.AsyncClient, factory: Factory, area: dict[str, object]
) -> None:
    admin = await _platform_admin(db_client, factory)
    response = await db_client.post(
        "/api/v1/admin/agencies",
        json={"name": "Area Test", "agency_type": "FIRE", "jurisdiction": area},
        headers=admin.headers,
    )
    assert (response.status_code, _code(response)) == (422, "invalid_input")


async def test_an_agency_admin_edits_only_some_fields_of_their_own_agency(
    db_client: httpx.AsyncClient,
    factory: Factory,
    owner: AsyncEngine,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    home = await _agency(db_client, factory)
    other = await factory.agency()
    path = f"/api/v1/agencies/{home.id}"
    edited = await db_client.patch(
        path,
        json={"name": "Renamed Home", "phone": "+20 100", "jurisdiction": SQUARE},
        headers=home.admin.headers,
    )
    assert edited.status_code == 200, edited.text
    assert (edited.json()["name"], edited.json()["phone"]) == ("Renamed Home", "+20 100")
    cleared = await db_client.patch(
        path, json={"phone": None, "jurisdiction": None}, headers=home.admin.headers
    )
    assert (cleared.json()["phone"], cleared.json()["jurisdiction"]) == (None, None)

    # Assert the service refuses forbidden fields before the SQL guard runs.
    write = AsyncMock(wraps=admin_repo.update_agency)
    monkeypatch.setattr(admin_repo, "update_agency", write)
    for change in ({"agency_type": "FIRE"}, {"is_active": False}):
        refused = await db_client.patch(path, json=change, headers=home.admin.headers)
        assert (refused.status_code, _code(refused)) == (403, "agency_field_forbidden")
    write.assert_not_awaited()
    elsewhere = await db_client.patch(
        f"/api/v1/agencies/{other}", json={"name": "Hijacked"}, headers=home.admin.headers
    )
    assert (elsewhere.status_code, _code(elsewhere)) == (403, "agency_not_managed")
    nulled = await db_client.patch(path, json={"name": None}, headers=home.admin.headers)
    assert nulled.status_code == 422
    commander = await db_client.patch(path, json={"name": "X"}, headers=home.commander.headers)
    assert (commander.status_code, _code(commander)) == (403, "permission_denied")
    async with owner.connect() as conn:
        row = (
            await conn.execute(
                text("SELECT name, agency_type::text, is_active FROM agencies WHERE id = :a"),
                {"a": home.id},
            )
        ).one()
    assert tuple(row) == ("Renamed Home", "EMS", True)
    async with owner.connect() as conn:
        other_name = await conn.scalar(
            text("SELECT name FROM agencies WHERE id = :a"), {"a": other}
        )
    assert other_name != "Hijacked"


async def test_the_platform_admin_changes_type_and_state_but_never_makes_a_loop(
    db_client: httpx.AsyncClient, factory: Factory
) -> None:
    admin = await _platform_admin(db_client, factory)
    first, second, third = [await factory.agency() for _ in range(3)]
    changed = await db_client.patch(
        f"/api/v1/agencies/{first}",
        json={"agency_type": "POLICE", "is_active": False, "parent_agency_id": str(second)},
        headers=admin.headers,
    )
    assert changed.status_code == 200, changed.text
    assert (changed.json()["agency_type"], changed.json()["is_active"]) == ("POLICE", False)
    await db_client.patch(
        f"/api/v1/agencies/{second}", json={"parent_agency_id": str(third)}, headers=admin.headers
    )
    for agency, parent in ((third, first), (first, first)):
        loop = await db_client.patch(
            f"/api/v1/agencies/{agency}",
            json={"parent_agency_id": str(parent)},
            headers=admin.headers,
        )
        assert (loop.status_code, _code(loop)) == (409, "agency_parent_loop")
    unknown = await db_client.patch(
        f"/api/v1/agencies/{uuid4()}", json={"name": "Nobody"}, headers=admin.headers
    )
    assert (unknown.status_code, _code(unknown)) == (404, "agency_not_found")


# --- Users (ID-19, ID-20) ---------------------------------------------------------------


async def _ids(client: httpx.AsyncClient, headers: dict[str, str], **params: str) -> list[str]:
    found: list[str] = []
    cursor: str | None = None
    while True:
        query = {"limit": "100", **params, **({"cursor": cursor} if cursor else {})}
        response = await client.get("/api/v1/users", params=query, headers=headers)
        assert response.status_code == 200, response.text
        body = response.json()
        found += [item["id"] for item in body["items"]]
        cursor = body["next_cursor"]
        if cursor is None:
            return found


async def test_users_see_their_agency_and_partners_and_contacts_only_where_they_manage(
    db_client: httpx.AsyncClient, factory: Factory
) -> None:
    home = await _agency(db_client, factory)
    partner = await _agency(db_client, factory)
    stranger = await _agency(db_client, factory)
    incident = await factory.incident(lead_agency_id=home.id)
    await factory.join(incident, partner.id, status="ACTIVE")
    padmin = await _platform_admin(db_client, factory)

    visible = set(await _ids(db_client, home.responder.headers))
    mine = {str(u.user_id) for u in (home.admin, home.commander, home.responder)}
    theirs = {str(u.user_id) for u in (partner.admin, partner.commander, partner.responder)}
    assert mine | theirs <= visible
    assert not {str(stranger.responder.user_id), str(padmin.user_id)} & visible

    listed = (await db_client.get("/api/v1/users", headers=home.responder.headers)).json()
    by_id = {item["id"]: item for item in listed["items"]}
    me = by_id[str(home.responder.user_id)]
    colleague = by_id[str(home.commander.user_id)]
    assert (me["contact_hidden"], me["email"]) == (False, home.responder.email)
    assert (colleague["contact_hidden"], colleague["email"], colleague["phone"]) == (
        True,
        None,
        None,
    )

    as_admin = (await db_client.get("/api/v1/users", headers=home.admin.headers)).json()
    shown = {item["id"]: item for item in as_admin["items"]}
    assert shown[str(home.commander.user_id)]["email"] == home.commander.email
    assert shown[str(partner.commander.user_id)]["contact_hidden"] is True

    everyone = set(await _ids(db_client, padmin.headers))
    assert {str(stranger.responder.user_id), str(padmin.user_id)} <= everyone
    one = await db_client.get(f"/api/v1/users/{stranger.responder.user_id}", headers=padmin.headers)
    assert one.json()["email"] == stranger.responder.email

    hidden = await db_client.get(
        f"/api/v1/users/{stranger.responder.user_id}", headers=home.admin.headers
    )
    assert (hidden.status_code, _code(hidden)) == (404, "user_not_found")
    assert "password_hash" not in one.json()


async def test_the_user_list_filters_and_pages_without_loss(
    db_client: httpx.AsyncClient, factory: Factory
) -> None:
    home = await _agency(db_client, factory)
    for _ in range(4):
        await factory.user(agency_id=home.id, role="ANALYST")
    await factory.user(agency_id=home.id, role="ANALYST", status="SUSPENDED")
    analysts = await _ids(db_client, home.admin.headers, role_code="ANALYST")
    assert len(analysts) == 5
    paged: list[str] = []
    cursor: str | None = None
    while True:
        params = {"limit": "2", "role_code": "ANALYST", **({"cursor": cursor} if cursor else {})}
        body = (
            await db_client.get("/api/v1/users", params=params, headers=home.admin.headers)
        ).json()
        paged += [item["id"] for item in body["items"]]
        cursor = body["next_cursor"]
        if cursor is None:
            break
    assert paged == analysts
    suspended = await _ids(db_client, home.admin.headers, role_code="ANALYST", status="SUSPENDED")
    assert len(suspended) == 1
    mine = await _ids(db_client, home.admin.headers, agency_id=str(home.id))
    assert len(mine) == 8
    bad = await db_client.get(
        "/api/v1/users", params={"status": "GONE"}, headers=home.admin.headers
    )
    assert bad.status_code == 422


# --- Invitations (ID-21) ----------------------------------------------------------------


async def test_an_invited_user_accepts_the_e_mailed_link_and_signs_in(
    db_client: httpx.AsyncClient,
    factory: Factory,
    mailbox: FakeEmailSender,
    jobs: BackgroundRunner,
    owner: AsyncEngine,
) -> None:
    home = await _agency(db_client, factory)
    invited = await db_client.post(
        "/api/v1/users",
        json={
            "full_name": "New Medic",
            "email": "new.medic@example.test",
            "role_code": "FIELD_RESPONDER",
            "job_title": "Paramedic",
            "badge_number": "EMS-0042",
        },
        headers=home.admin.headers,
    )
    assert invited.status_code == 201, invited.text
    body = invited.json()
    assert body["invitation_queued"] is True
    user = body["user"]
    assert (user["status"], user["agency_id"], user["role_code"]) == (
        "INVITED",
        str(home.id),
        "FIELD_RESPONDER",
    )
    await jobs.wait()
    assert [m.template for m in mailbox.sent] == ["invitation"]
    assert mailbox.sent[0].to == "new.medic@example.test"
    link = mailbox.sent[0].params["link"]
    assert link.startswith("http")
    assert "/accept-invitation#token=" in link
    token = link.split("#token=", 1)[1]

    refused = await _sign_in(db_client, "new.medic@example.test", NEW_CREDENTIAL)
    assert refused.status_code == 401
    accepted = await db_client.post(
        "/api/v1/auth/invitations/accept", json={"token": token, "password": NEW_CREDENTIAL}
    )
    assert accepted.status_code == 204, accepted.text
    signed = await _sign_in(db_client, "new.medic@example.test", NEW_CREDENTIAL)
    assert signed.status_code == 200
    async with owner.connect() as conn:
        audited = await conn.scalar(
            text(
                "SELECT count(*) FROM audit_log WHERE entity_table = 'security'"
                " AND action = 'INVITATION_SENT' AND entity_id = :u AND actor_user_id = :a"
            ),
            {"u": user["id"], "a": home.admin.user_id},
        )
    assert audited == 1


@dataclass(frozen=True)
class BadInvite:
    inviter: str
    change: dict[str, str]
    status: int
    code: str


@pytest.mark.parametrize(
    "case",
    [
        BadInvite("agency_admin", {"role_code": "PLATFORM_ADMIN"}, 403, "role_not_assignable"),
        BadInvite("agency_admin", {"agency_id": "OTHER"}, 403, "agency_not_managed"),
        BadInvite("agency_admin", {"role_code": "SHERIFF"}, 422, "role_unknown"),
        BadInvite("agency_admin", {"email": "TAKEN@example.test"}, 409, "email_taken"),
        BadInvite("agency_admin", {"email": "not-an-email"}, 422, "invalid_input"),
        BadInvite("platform_admin", {}, 422, "agency_required"),
        BadInvite("platform_admin", {"agency_id": "INACTIVE"}, 409, "agency_inactive"),
        BadInvite("platform_admin", {"agency_id": str(UUID(int=9))}, 422, "agency_unknown"),
        BadInvite(
            "platform_admin",
            {"role_code": "PLATFORM_ADMIN", "agency_id": "OTHER"},
            422,
            "role_scope_mismatch",
        ),
        BadInvite("commander", {}, 403, "permission_denied"),
    ],
)
async def test_a_bad_invitation_is_refused(
    db_client: httpx.AsyncClient,
    factory: Factory,
    owner: AsyncEngine,
    case: BadInvite,
) -> None:
    inviter = case.inviter
    change = case.change
    status = case.status
    code = case.code
    home = await _agency(db_client, factory)
    other = await factory.agency()
    inactive = await factory.agency()
    async with owner.begin() as conn:
        await conn.execute(
            text("UPDATE agencies SET is_active = false WHERE id = :a"), {"a": inactive}
        )
    await factory.user(agency_id=other, email="taken@example.test")
    headers = {
        "agency_admin": home.admin.headers,
        "commander": home.commander.headers,
        "platform_admin": (await _platform_admin(db_client, factory)).headers,
    }[inviter]
    names = {"OTHER": str(other), "INACTIVE": str(inactive)}
    body: dict[str, str] = {
        "full_name": "Someone",
        "email": f"someone-{uuid4().hex[:8]}@example.test",
        "role_code": "ANALYST",
    }
    body.update({key: names.get(value, value) for key, value in change.items()})
    response = await db_client.post("/api/v1/users", json=body, headers=headers)
    assert (response.status_code, _code(response)) == (status, code), response.text


async def test_the_platform_admin_invites_another_platform_admin(
    db_client: httpx.AsyncClient, factory: Factory
) -> None:
    padmin = await _platform_admin(db_client, factory)
    response = await db_client.post(
        "/api/v1/users",
        json={
            "full_name": "Second Admin",
            "email": "admin2@example.test",
            "role_code": "PLATFORM_ADMIN",
        },
        headers=padmin.headers,
    )
    assert response.status_code == 201, response.text
    assert response.json()["user"]["agency_id"] is None


async def test_a_resent_invitation_replaces_the_old_link(
    db_client: httpx.AsyncClient,
    factory: Factory,
    mailbox: FakeEmailSender,
    jobs: BackgroundRunner,
) -> None:
    home = await _agency(db_client, factory)
    created = await db_client.post(
        "/api/v1/users",
        json={"full_name": "Late Joiner", "email": "late@example.test", "role_code": "ANALYST"},
        headers=home.admin.headers,
    )
    user_id = created.json()["user"]["id"]
    resent = await db_client.post(f"/api/v1/users/{user_id}/invitation", headers=home.admin.headers)
    assert resent.status_code == 200, resent.text
    await jobs.wait()
    old, new = (m.params["link"].split("#token=", 1)[1] for m in mailbox.sent)
    stale = await db_client.post(
        "/api/v1/auth/invitations/accept", json={"token": old, "password": NEW_CREDENTIAL}
    )
    assert stale.status_code == 401
    fresh = await db_client.post(
        "/api/v1/auth/invitations/accept", json={"token": new, "password": NEW_CREDENTIAL}
    )
    assert fresh.status_code == 204
    again = await db_client.post(f"/api/v1/users/{user_id}/invitation", headers=home.admin.headers)
    assert (again.status_code, _code(again)) == (409, "user_not_invited")


# --- Editing (ID-22) ---------------------------------------------------------------------


async def test_an_agency_admin_changes_a_colleague_and_the_new_role_applies_at_once(
    db_client: httpx.AsyncClient, factory: Factory
) -> None:
    home = await _agency(db_client, factory)
    path = f"/api/v1/users/{home.responder.user_id}"
    before = (await db_client.get("/api/v1/me", headers=home.responder.headers)).json()
    assert "mission.create" not in before["permissions"]
    changed = await db_client.patch(
        path,
        json={"role_code": "COMMANDER", "job_title": "Shift Lead", "phone": "+20 111"},
        headers=home.admin.headers,
    )
    assert changed.status_code == 200, changed.text
    assert (changed.json()["role_code"], changed.json()["job_title"]) == ("COMMANDER", "Shift Lead")
    after = (await db_client.get("/api/v1/me", headers=home.responder.headers)).json()
    commander = (await db_client.get("/api/v1/me", headers=home.commander.headers)).json()
    assert after["role_code"] == "COMMANDER"
    assert after["permissions"] == commander["permissions"]
    assert "mission.create" in after["permissions"]
    cleared = await db_client.patch(path, json={"phone": None}, headers=home.admin.headers)
    assert cleared.json()["phone"] is None
    same = await db_client.patch(path, json={}, headers=home.admin.headers)
    assert same.status_code == 200


@dataclass(frozen=True)
class BadEdit:
    actor: str
    target: str
    change: dict[str, object]
    status: int
    code: str


@pytest.mark.parametrize(
    "case",
    [
        BadEdit("admin", "self", {"role_code": "ANALYST"}, 409, "cannot_change_own_role"),
        BadEdit("admin", "responder", {"role_code": "PLATFORM_ADMIN"}, 403, "role_not_assignable"),
        BadEdit("admin", "responder", {"role_code": "MAYOR"}, 422, "role_unknown"),
        BadEdit("admin", "responder", {"full_name": None}, 422, "invalid_input"),
        BadEdit("admin", "responder", {"status": "ACTIVE"}, 422, "invalid_input"),
        BadEdit("admin", "partner", {"full_name": "Changed"}, 403, "user_not_managed"),
        BadEdit("admin", "stranger", {"full_name": "Changed"}, 404, "user_not_found"),
        BadEdit(
            "platform_admin",
            "responder",
            {"role_code": "PLATFORM_ADMIN"},
            422,
            "role_scope_mismatch",
        ),
        BadEdit("commander", "responder", {"full_name": "Changed"}, 403, "permission_denied"),
    ],
)
async def test_a_bad_user_change_is_refused(
    db_client: httpx.AsyncClient,
    factory: Factory,
    case: BadEdit,
) -> None:
    actor = case.actor
    target = case.target
    change = case.change
    status = case.status
    code = case.code
    home = await _agency(db_client, factory)
    partner = await factory.agency()
    stranger_agency = await factory.agency()
    incident = await factory.incident(lead_agency_id=home.id)
    await factory.join(incident, partner, status="ACTIVE")
    padmin = await _platform_admin(db_client, factory)
    actors = {"admin": home.admin, "commander": home.commander, "platform_admin": padmin}
    targets = {
        "self": actors[actor].user_id,
        "responder": home.responder.user_id,
        "partner": await factory.user(agency_id=partner),
        "stranger": await factory.user(agency_id=stranger_agency),
    }
    response = await db_client.patch(
        f"/api/v1/users/{targets[target]}", json=change, headers=actors[actor].headers
    )
    assert (response.status_code, _code(response)) == (status, code), response.text


# --- Suspension and reactivation (ID-23, ID-24) -----------------------------------------


async def test_suspension_ends_every_session_at_once(
    db_client: httpx.AsyncClient, factory: Factory
) -> None:
    home = await _agency(db_client, factory)
    second = await _sign_in(db_client, home.responder.email, STAFF_CREDENTIAL)
    second_headers = {"Authorization": f"Bearer {second.json()['access_token']}"}
    assert (await db_client.get("/api/v1/me", headers=second_headers)).status_code == 200

    done = await db_client.post(
        f"/api/v1/users/{home.responder.user_id}/suspend", headers=home.admin.headers
    )
    assert done.status_code == 200, done.text
    assert (done.json()["sessions_ended"], done.json()["user"]["status"]) == (2, "SUSPENDED")
    for headers in (home.responder.headers, second_headers):
        assert (await db_client.get("/api/v1/me", headers=headers)).status_code == 401
    refresh = await db_client.post(
        "/api/v1/auth/refresh", json={"refresh_token": second.json()["refresh_token"]}
    )
    assert refresh.status_code == 401
    again = await _sign_in(db_client, home.responder.email, STAFF_CREDENTIAL)
    assert (again.status_code, _code(again)) == (403, "account_inactive")

    twice = await db_client.post(
        f"/api/v1/users/{home.responder.user_id}/suspend", headers=home.admin.headers
    )
    assert (twice.status_code, _code(twice)) == (409, "user_already_suspended")


async def test_suspending_an_invited_user_kills_the_invitation(
    db_client: httpx.AsyncClient,
    factory: Factory,
    mailbox: FakeEmailSender,
    jobs: BackgroundRunner,
) -> None:
    home = await _agency(db_client, factory)
    created = await db_client.post(
        "/api/v1/users",
        json={"full_name": "Never Joins", "email": "never@example.test", "role_code": "ANALYST"},
        headers=home.admin.headers,
    )
    user_id = created.json()["user"]["id"]
    await jobs.wait()
    token = mailbox.sent[0].params["link"].split("#token=", 1)[1]
    suspended = await db_client.post(f"/api/v1/users/{user_id}/suspend", headers=home.admin.headers)
    assert suspended.json()["sessions_ended"] == 0
    accepted = await db_client.post(
        "/api/v1/auth/invitations/accept", json={"token": token, "password": NEW_CREDENTIAL}
    )
    assert accepted.status_code == 401

    # Reactivated without ever choosing a password: INVITED again, with a new link.
    back = await db_client.post(f"/api/v1/users/{user_id}/reactivate", headers=home.admin.headers)
    assert back.status_code == 200, back.text
    assert (back.json()["user"]["status"], back.json()["invitation_queued"]) == ("INVITED", True)
    await jobs.wait()
    fresh = mailbox.sent[-1].params["link"].split("#token=", 1)[1]
    assert fresh != token
    joined = await db_client.post(
        "/api/v1/auth/invitations/accept", json={"token": fresh, "password": NEW_CREDENTIAL}
    )
    assert joined.status_code == 204


async def test_reactivation_restores_sign_in_and_clears_the_lockout(
    db_client: httpx.AsyncClient, factory: Factory, owner: AsyncEngine
) -> None:
    home = await _agency(db_client, factory)
    user = home.responder.user_id
    await db_client.post(f"/api/v1/users/{user}/suspend", headers=home.admin.headers)
    async with owner.begin() as conn:
        await conn.execute(
            text(
                "UPDATE platform.user_security SET failed_logins = 3, last_failed_at = now(),"
                " locked_until = now() + interval '15 minutes' WHERE user_id = :u"
            ),
            {"u": user},
        )
    back = await db_client.post(f"/api/v1/users/{user}/reactivate", headers=home.admin.headers)
    assert back.status_code == 200, back.text
    assert (back.json()["user"]["status"], back.json()["invitation_queued"]) == ("ACTIVE", None)
    signed = await _sign_in(db_client, home.responder.email, STAFF_CREDENTIAL)
    assert signed.status_code == 200, signed.text
    again = await db_client.post(f"/api/v1/users/{user}/reactivate", headers=home.admin.headers)
    assert (again.status_code, _code(again)) == (409, "user_not_suspended")


@dataclass(frozen=True)
class BadTransition:
    actor: str
    target: str
    status: int
    code: str


@pytest.mark.parametrize("action", ["suspend", "reactivate"])
@pytest.mark.parametrize(
    "case",
    [
        BadTransition("admin", "self", 409, "cannot_suspend_self"),
        BadTransition("admin", "partner", 403, "user_not_managed"),
        BadTransition("admin", "stranger", 404, "user_not_found"),
        BadTransition("admin", "platform_admin", 404, "user_not_found"),
        BadTransition("commander", "responder", 403, "permission_denied"),
        BadTransition("responder", "commander", 403, "permission_denied"),
    ],
)
async def test_suspension_and_reactivation_are_refused_outside_the_rules(
    db_client: httpx.AsyncClient,
    factory: Factory,
    action: str,
    case: BadTransition,
) -> None:
    actor = case.actor
    target = case.target
    status = case.status
    code = case.code
    home = await _agency(db_client, factory)
    partner = await factory.agency()
    incident = await factory.incident(lead_agency_id=home.id)
    await factory.join(incident, partner, status="ACTIVE")
    padmin = await _platform_admin(db_client, factory)
    actors: dict[str, SignedIn] = {
        "admin": home.admin,
        "commander": home.commander,
        "responder": home.responder,
    }
    suspended_status: UserStatus = "SUSPENDED" if action == "reactivate" else "ACTIVE"
    targets = {
        "self": actors[actor].user_id,
        "responder": home.responder.user_id,
        "commander": home.commander.user_id,
        "partner": await factory.user(agency_id=partner, status=suspended_status),
        "stranger": await factory.user(agency_id=await factory.agency(), status=suspended_status),
        "platform_admin": padmin.user_id,
    }
    if action == "reactivate" and code == "cannot_suspend_self":
        # One's own account is active (it is signed in), so it is not suspended.
        code = "user_not_suspended"
    response = await db_client.post(
        f"/api/v1/users/{targets[target]}/{action}", headers=actors[actor].headers
    )
    assert (response.status_code, _code(response)) == (status, code), response.text


async def test_the_platform_admin_suspends_any_agency_admin(
    db_client: httpx.AsyncClient, factory: Factory
) -> None:
    home = await _agency(db_client, factory)
    padmin = await _platform_admin(db_client, factory)
    done = await db_client.post(
        f"/api/v1/users/{home.admin.user_id}/suspend", headers=padmin.headers
    )
    assert done.status_code == 200, done.text
    assert (await db_client.get("/api/v1/me", headers=home.admin.headers)).status_code == 401
    own = await db_client.post(f"/api/v1/users/{padmin.user_id}/suspend", headers=padmin.headers)
    assert (own.status_code, _code(own)) == (409, "cannot_suspend_self")


# --- Audit log (ID-35) -------------------------------------------------------------------


async def test_the_platform_admin_reads_the_audit_trail_newest_first(
    db_client: httpx.AsyncClient, factory: Factory
) -> None:
    home = await _agency(db_client, factory)
    padmin = await _platform_admin(db_client, factory)
    user = str(home.responder.user_id)
    await db_client.post(f"/api/v1/users/{user}/suspend", headers=home.admin.headers)
    await db_client.post(f"/api/v1/users/{user}/reactivate", headers=home.admin.headers)
    await db_client.patch(
        f"/api/v1/users/{user}", json={"job_title": "Medic"}, headers=home.admin.headers
    )

    entries: list[dict[str, Any]] = []
    cursor: str | None = None
    while True:
        params = {
            "entity_table": "users",
            "entity_id": user,
            "limit": "1",
            **({"cursor": cursor} if cursor else {}),
        }
        response = await db_client.get(
            "/api/v1/admin/audit-log", params=params, headers=padmin.headers
        )
        assert response.status_code == 200, response.text
        body = response.json()
        entries += body["items"]
        cursor = body["next_cursor"]
        if cursor is None:
            break
    ids = [entry["id"] for entry in entries]
    assert ids == sorted(ids, reverse=True)
    assert len(set(ids)) == len(ids)
    # Oldest first: the admin's three changes, each under the admin's name.
    by_admin = [
        e
        for e in reversed(entries)
        if e["action"] == "UPDATE" and e["actor_user_id"] == str(home.admin.user_id)
    ]
    assert [e["after"]["status"] for e in by_admin] == ["SUSPENDED", "ACTIVE", "ACTIVE"]
    assert [e["after"]["job_title"] for e in by_admin][-1] == "Medic"
    assert by_admin[0]["before"]["status"] == "ACTIVE"
    assert all("password_hash" not in (e["after"] or {}) for e in entries)

    by_actor = await db_client.get(
        "/api/v1/admin/audit-log",
        params={"actor_user_id": str(home.admin.user_id), "action": "UPDATE"},
        headers=padmin.headers,
    )
    assert {e["entity_id"] for e in by_actor.json()["items"]} == {user}


@pytest.mark.parametrize(
    "params",
    [
        {"since": "2026-12-14T10:00:00Z", "until": "2026-12-14T10:00:00Z"},
        {"since": "2026-12-14T10:00:00"},
        {"entity_table": "users; DROP"},
        {"entity_id": "x" * 201},
        {"limit": "101"},
        {"order": "asc"},
    ],
)
async def test_a_bad_audit_query_is_refused(
    db_client: httpx.AsyncClient, factory: Factory, params: dict[str, str]
) -> None:
    padmin = await _platform_admin(db_client, factory)
    response = await db_client.get("/api/v1/admin/audit-log", params=params, headers=padmin.headers)
    assert response.status_code == 422


async def test_only_the_platform_admin_reads_the_audit_trail(
    db_client: httpx.AsyncClient, factory: Factory
) -> None:
    home = await _agency(db_client, factory)
    role: RoleCode
    for role, signed in (("AGENCY_ADMIN", home.admin), ("COMMANDER", home.commander)):
        response = await db_client.get("/api/v1/admin/audit-log", headers=signed.headers)
        assert (response.status_code, _code(response), role) == (403, "permission_denied", role)


async def test_admin_list_query_counts_are_constant(
    db_client: httpx.AsyncClient, factory: Factory, owner: AsyncEngine
) -> None:
    admin = await _platform_admin(db_client, factory)
    async with owner.begin() as conn:
        await conn.execute(
            text("""
            WITH agencies_added AS (
                INSERT INTO agencies (name, agency_type)
                SELECT 'Agency ' || n, 'EMS' FROM generate_series(1,25) n RETURNING id
            )
            INSERT INTO users (agency_id, role_code, full_name, email, password_hash, status)
            SELECT id, 'FIELD_RESPONDER', 'Medic', id::text || '@example.test', '!', 'INVITED'
            FROM agencies_added
        """)
        )
    for path in ("agencies", "users", "admin/audit-log"):
        counts = []
        for size in (1, 25):
            with count_queries() as queries:
                response = await db_client.get(
                    f"/api/v1/{path}", params={"limit": size}, headers=admin.headers
                )
            assert response.status_code == 200
            assert len(response.json()["items"]) == size
            counts.append(queries.total)
        assert 0 < counts[0] == counts[1] <= 6, (path, counts)
    with count_queries() as catalogue:
        roles = await db_client.get("/api/v1/roles", headers=admin.headers)
    assert roles.status_code == 200
    assert 0 < catalogue.total <= 6
