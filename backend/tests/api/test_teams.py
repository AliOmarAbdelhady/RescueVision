"""Agency resources under real RLS, including the current OD-10 restriction."""

import asyncio
from urllib.parse import unquote
from uuid import UUID

import httpx
from rescuevision_api.core.db import Engines
from rescuevision_api.core.uow import Database
from rescuevision_api.identity.repository.teams import lock_responder
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncEngine

from tests.fixtures.factories import Factory
from tests.fixtures.queries import count_queries
from tests.fixtures.staff import signed_in

TEAM = {"name": "Rescue A", "team_type": "RESCUE_SQUAD"}
VEHICLE = {"call_sign": "Engine 1", "vehicle_type": "FIRE_TRUCK"}


async def test_team_vehicle_and_member_lifecycle(
    db_client: httpx.AsyncClient, factory: Factory
) -> None:
    agency = await factory.agency()
    admin = await signed_in(db_client, factory, agency_id=agency, role="AGENCY_ADMIN")
    db_client.headers.update(admin.headers)
    point = {"lat": 30.1, "lon": 31.2}
    team = await db_client.post("/api/v1/teams", json={**TEAM, "home_base": point})
    assert team.status_code == 201, team.text
    assert team.json()["home_base"] == point
    tid = team.json()["id"]
    path = f"/api/v1/teams/{tid}"
    assert (await db_client.post("/api/v1/teams", json=TEAM)).status_code == 409
    changed = await db_client.patch(path, json={"home_base": None, "status": "OFF_DUTY"})
    assert changed.json()["home_base"] is None
    assert changed.json()["status"] == "OFF_DUTY"
    user = str(await factory.user(agency_id=agency))
    members = path + "/members"
    added = await db_client.post(members, json={"user_id": user})
    assert added.status_code == 201, added.text
    target = members + "/" + user
    assert (await db_client.patch(target, json={"is_leader": True})).json()["is_leader"]
    duplicate = await db_client.post(members, json={"user_id": user})
    assert duplicate.status_code == 409
    assert unquote(duplicate.headers["Current-Team"]) == TEAM["name"]
    assert (await db_client.post(target + "/remove")).json()["left_at"]
    assert (await db_client.post(target + "/remove")).status_code == 409
    assert (await db_client.get(members)).json()["items"] == []
    assert len((await db_client.get(members, params={"active_only": "false"})).json()["items"]) == 1
    vehicle = await db_client.post(
        "/api/v1/vehicles", json={**VEHICLE, "team_id": tid, "max_water_depth_cm": 500}
    )
    assert vehicle.status_code == 201, vehicle.text
    assert (await db_client.post("/api/v1/vehicles", json=VEHICLE)).status_code == 409
    patch = await db_client.patch(
        "/api/v1/vehicles/" + vehicle.json()["id"], json={"team_id": None, "max_water_depth_cm": 0}
    )
    assert patch.json()["team_id"] is None
    assert patch.json()["max_water_depth_cm"] == 0


async def test_od_10_platform_admin_manages_resources_with_explicit_agency(
    db_client: httpx.AsyncClient, factory: Factory
) -> None:
    agency = await factory.agency()
    member = await factory.user(agency_id=agency)
    team = await factory.team(agency_id=agency)
    vehicle = await factory.vehicle(agency_id=agency)
    actor = await signed_in(db_client, factory, agency_id=None, role="PLATFORM_ADMIN")
    analyst = await signed_in(db_client, factory, agency_id=agency, role="ANALYST")
    members = f"/teams/{team}/members"
    for path in ("/teams", members, "/vehicles"):
        result = await db_client.get("/api/v1" + path, headers=actor.headers)
        assert result.status_code == 200
    for path, body in (("/teams", TEAM), ("/vehicles", VEHICLE)):
        missing = await db_client.post("/api/v1" + path, json=body, headers=actor.headers)
        assert missing.status_code == 422, missing.text
        assert missing.json()["code"] == "agency_required"
        denied = await db_client.post(
            "/api/v1" + path, json={**body, "agency_id": str(agency)}, headers=analyst.headers
        )
        assert denied.status_code == 403, denied.text
        assert denied.json()["code"] == "permission_denied"
    created_team = await db_client.post(
        "/api/v1/teams", json={**TEAM, "agency_id": str(agency)}, headers=actor.headers
    )
    assert created_team.status_code == 201, created_team.text
    assert (
        await db_client.patch(
            f"/api/v1/teams/{team}", json={"name": "Other"}, headers=actor.headers
        )
    ).status_code == 200
    assert (
        await db_client.post(
            "/api/v1" + members, json={"user_id": str(member)}, headers=actor.headers
        )
    ).status_code == 201
    assert (
        await db_client.patch(
            f"/api/v1{members}/{member}", json={"is_leader": True}, headers=actor.headers
        )
    ).status_code == 200
    assert (
        await db_client.post(f"/api/v1{members}/{member}/remove", headers=actor.headers)
    ).status_code == 200
    created_vehicle = await db_client.post(
        "/api/v1/vehicles", json={**VEHICLE, "agency_id": str(agency)}, headers=actor.headers
    )
    assert created_vehicle.status_code == 201, created_vehicle.text
    assert (
        await db_client.patch(
            f"/api/v1/vehicles/{vehicle}", json={"team_id": None}, headers=actor.headers
        )
    ).status_code == 200


async def test_partner_visibility_does_not_grant_write_access(
    db_client: httpx.AsyncClient, factory: Factory
) -> None:
    own, other = await factory.agency(), await factory.agency()
    admin = await signed_in(db_client, factory, agency_id=own, role="AGENCY_ADMIN")
    db_client.headers.update(admin.headers)
    team = await factory.team(agency_id=other)
    vehicle = await factory.vehicle(agency_id=other)
    own_team = await factory.team(agency_id=own)
    member = await factory.user(agency_id=other)
    path = f"/api/v1/teams/{team}"
    assert (await db_client.get(path + "/members")).status_code == 404
    assert (await db_client.patch(path, json={"name": "Other"})).status_code == 404
    incident = await factory.incident(lead_agency_id=own)
    await factory.join(incident, other, status="ACTIVE")
    assert (await db_client.get(path + "/members")).status_code == 200
    assert (await db_client.patch(path, json={"name": "Other"})).status_code == 403
    assert (
        await db_client.patch(f"/api/v1/vehicles/{vehicle}", json={"call_sign": "Other"})
    ).status_code == 403
    assert (
        await db_client.post("/api/v1/vehicles", json={**VEHICLE, "team_id": str(team)})
    ).status_code == 403
    for user in (member, admin.user_id, await factory.user(agency_id=own, status="SUSPENDED")):
        refused = await db_client.post(
            f"/api/v1/teams/{own_team}/members", json={"user_id": str(user)}
        )
        assert refused.status_code == 404


async def test_simultaneous_adds_keep_one_active_membership(
    db_client: httpx.AsyncClient, factory: Factory
) -> None:
    agency = await factory.agency()
    actor = await signed_in(db_client, factory, agency_id=agency, role="AGENCY_ADMIN")
    user = await factory.user(agency_id=agency)
    teams = [await factory.team(agency_id=agency) for _ in range(2)]

    async def add(team: UUID) -> httpx.Response:
        return await db_client.post(
            f"/api/v1/teams/{team}/members", json={"user_id": str(user)}, headers=actor.headers
        )

    results = await asyncio.gather(*(add(t) for t in teams))
    assert sorted(r.status_code for r in results) == [201, 409]
    assert "Current-Team" in next(r for r in results if r.status_code == 409).headers


async def test_team_inputs_are_bounded(db_client: httpx.AsyncClient, factory: Factory) -> None:
    agency = await factory.agency()
    actor = await signed_in(db_client, factory, agency_id=agency, role="AGENCY_ADMIN")
    team = await factory.team(agency_id=agency)
    vehicle = await factory.vehicle(agency_id=agency)
    user = await factory.user(agency_id=agency)
    members = f"/teams/{team}/members"
    for method, path, body in [
        ("POST", "/teams", {**TEAM, "extra": True}),
        ("PATCH", f"/teams/{team}", {"name": None}),
        ("POST", members, {"user_id": str(user), "extra": True}),
        ("PATCH", members + f"/{user}", {"is_leader": 1}),
        ("POST", "/vehicles", {**VEHICLE, "max_water_depth_cm": 501}),
        ("POST", "/vehicles", {**VEHICLE, "max_water_depth_cm": True}),
        ("PATCH", f"/vehicles/{vehicle}", {"status": None}),
    ]:
        result = await db_client.request(method, "/api/v1" + path, json=body, headers=actor.headers)
        assert result.status_code == 422, result.text
    for path in ("/teams", members, "/vehicles"):
        assert (
            await db_client.get("/api/v1" + path + "?extra=1", headers=actor.headers)
        ).status_code == 422


async def test_resource_pages_have_constant_cost(
    db_client: httpx.AsyncClient, factory: Factory, owner: AsyncEngine
) -> None:
    agency = await factory.agency()
    actor = await signed_in(db_client, factory, agency_id=agency, role="FIELD_RESPONDER")
    team = await factory.team(agency_id=agency)
    async with owner.begin() as conn:
        await conn.execute(
            text("""
          WITH added AS (
              INSERT INTO users (agency_id,role_code,full_name,email,password_hash,status)
          SELECT :agency,'FIELD_RESPONDER','Medic',n || '@example.test','!','ACTIVE'
          FROM generate_series(1,26) n RETURNING id)
          INSERT INTO team_members(team_id,user_id) SELECT :team,id FROM added
        """),
            {"agency": agency, "team": team},
        )
        await conn.execute(
            text("""
          INSERT INTO teams(agency_id,name,team_type)
          SELECT :agency,'Team '||n,'FIRE_ENGINE' FROM generate_series(1,26) n
        """),
            {"agency": agency},
        )
        await conn.execute(
            text("""
          INSERT INTO vehicles(agency_id,call_sign,vehicle_type)
          SELECT :agency,'Unit '||n,'BOAT' FROM generate_series(1,26) n
        """),
            {"agency": agency},
        )
    for path in ("teams", f"teams/{team}/members", "vehicles"):
        url = "/api/v1/" + path
        counts = []
        for size in (1, 25):
            with count_queries() as queries:
                response = await db_client.get(url, params={"limit": size}, headers=actor.headers)
            assert response.status_code == 200, response.text
            assert len(response.json()["items"]) == size
            counts.append(queries.total)
        assert 0 < counts[0] == counts[1] <= 6
        body = response.json()
        remaining = (
            await db_client.get(url, params={"cursor": body["next_cursor"]}, headers=actor.headers)
        ).json()
        assert remaining["items"]
        assert remaining["next_cursor"] is None
        assert not {r["id"] for r in body["items"]} & {r["id"] for r in remaining["items"]}


async def test_responder_lock_checks_the_requested_agency_independently_of_rls(
    factory: Factory, engines: Engines
) -> None:
    own, other = await factory.agency(), await factory.agency()
    admin = await factory.user(agency_id=own, role="AGENCY_ADMIN")
    responder = await factory.user(agency_id=own)
    async with Database(engines).as_user(admin) as session:
        assert not await lock_responder(session, responder, other)
        assert await lock_responder(session, responder, own)


async def test_members_carry_the_name_and_role_the_caller_may_see(
    db_client: httpx.AsyncClient, factory: Factory
) -> None:
    agency = await factory.agency()
    admin = await signed_in(db_client, factory, agency_id=agency, role="AGENCY_ADMIN")
    team = await factory.team(agency_id=agency)
    responder = await factory.user(agency_id=agency)
    name = (await db_client.get(f"/api/v1/users/{responder}", headers=admin.headers)).json()[
        "full_name"
    ]
    members = f"/api/v1/teams/{team}/members"
    expected = {"user_id": str(responder), "full_name": name, "role_code": "FIELD_RESPONDER"}
    added = await db_client.post(members, json={"user_id": str(responder)}, headers=admin.headers)
    assert added.status_code == 201, added.text
    assert expected.items() <= added.json().items()
    listed = (await db_client.get(members, headers=admin.headers)).json()["items"]
    assert [expected.items() <= item.items() for item in listed] == [True]
    target = f"{members}/{responder}"
    led = await db_client.patch(target, json={"is_leader": True}, headers=admin.headers)
    assert expected.items() <= led.json().items()
    removed = await db_client.post(target + "/remove", headers=admin.headers)
    assert expected.items() <= removed.json().items()


async def test_users_can_be_filtered_by_active_team_membership(
    db_client: httpx.AsyncClient, factory: Factory
) -> None:
    agency = await factory.agency()
    admin = await signed_in(db_client, factory, agency_id=agency, role="AGENCY_ADMIN")
    on_team = await factory.user(agency_id=agency)
    free = await factory.user(agency_id=agency)
    former = await factory.user(agency_id=agency)
    await factory.team(agency_id=agency, members=(on_team,))
    team = await factory.team(agency_id=agency, members=(former,))
    removed = await db_client.post(
        f"/api/v1/teams/{team}/members/{former}/remove", headers=admin.headers
    )
    assert removed.status_code == 200, removed.text

    async def ids(on: str) -> set[str]:
        params = {"role_code": "FIELD_RESPONDER", "on_team": on}
        page = await db_client.get("/api/v1/users", params=params, headers=admin.headers)
        assert page.status_code == 200, page.text
        return {item["id"] for item in page.json()["items"]}

    assert await ids("true") == {str(on_team)}
    assert await ids("false") == {str(free), str(former)}
    refused = await db_client.get(
        "/api/v1/users", params={"on_team": "maybe"}, headers=admin.headers
    )
    assert refused.status_code == 422
