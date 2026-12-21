"""The lifecycle, visible agencies and zone geometry under real PostGIS policies."""

from uuid import UUID

import httpx
import pytest
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncEngine

from tests.fixtures.factories import Factory
from tests.fixtures.incidents import AREA, CREATE, ZONE
from tests.fixtures.queries import count_queries
from tests.fixtures.staff import signed_in

ROOT = "/api/v1/incidents"


async def _commander(client: httpx.AsyncClient, factory: Factory, agency: UUID) -> dict[str, str]:
    return (await signed_in(client, factory, agency_id=agency, role="COMMANDER")).headers


async def test_declare_overlap_edit_and_close(
    db_client: httpx.AsyncClient, factory: Factory
) -> None:
    headers = await _commander(db_client, factory, await factory.agency())
    db_client.headers.update(headers)
    created = await db_client.post(ROOT, json=CREATE)
    assert created.status_code == 201, created.text
    path = ROOT + "/" + created.json()["id"]
    assert (await db_client.post(ROOT, json=CREATE)).status_code == 409
    confirmed = await db_client.post(ROOT, json={**CREATE, "confirm_overlap": True})
    assert confirmed.status_code == 201
    detail = (await db_client.get(path)).json()
    assert detail["agencies"][0]["participation"] == "LEAD"
    assert detail["agencies"][0]["agency_name"]
    assert detail["agencies"][0]["agency_type"] in {"GOVERNMENT", "POLICE", "EMS", "FIRE"}
    assert detail["participation_status"] == "ACTIVE"
    assert detail["area"] == AREA
    edited = await db_client.patch(path, json={"name": "East", "severity": 4})
    assert edited.status_code == 200, edited.text
    assert edited.json()["severity"] == 4
    for status, expected in (
        ("CONTAINED", 200),
        ("CONTAINED", 409),
        ("CLOSED", 200),
        ("CONTAINED", 409),
    ):
        result = await db_client.post(path + "/status", json={"status": status})
        assert result.status_code == expected, result.text
    assert (await db_client.patch(path, json={"severity": 1})).status_code == 409
    events = (await db_client.get(path + "/events?since=0")).json()["events"]
    assert [e["type"] for e in events] == [
        "incident.updated",
        "participation.changed",
        "incident.updated",
        "incident.updated",
        "incident.updated",
    ]


@pytest.mark.parametrize("accept", [True, False])
async def test_support_response_and_lead_withdrawal(
    db_client: httpx.AsyncClient, factory: Factory, owner: AsyncEngine, *, accept: bool
) -> None:
    lead, guest = await factory.agency(), await factory.agency()
    chief = await _commander(db_client, factory, lead)
    partner = await _commander(db_client, factory, guest)
    incident = await factory.incident(lead_agency_id=lead)
    path = f"{ROOT}/{incident}"
    invite = await db_client.post(path + "/agencies", json={"agency_id": str(guest)}, headers=chief)
    assert invite.status_code == 201, invite.text
    async with owner.connect() as conn:
        assert (
            await conn.scalar(
                text(
                    "SELECT count(*) FROM platform.outbox WHERE kind='PUSH' "
                    "AND payload->>'incident_id'=:id"
                ),
                {"id": str(incident)},
            )
            == 1
        )
    assert (await db_client.get(path, headers=partner)).json()["participation_status"] == "INVITED"
    assert (await db_client.get(path + "/events?since=0", headers=partner)).status_code == 404
    answer = await db_client.post(
        path + "/invitations/respond", headers=partner, json={"accept": accept}
    )
    assert answer.status_code == 200, answer.text
    if accept:
        assert (await db_client.get(path + "/events?since=0", headers=partner)).status_code == 200
        refused = await db_client.post(
            path + "/agencies", headers=partner, json={"agency_id": str(lead)}
        )
        assert refused.status_code == 403
        withdraw_lead = f"{path}/agencies/{lead}/withdraw"
        denied = await db_client.post(withdraw_lead, headers=partner)
        assert denied.status_code == 403, denied.text
        assert denied.json()["code"] == "incident_lead_required"
        lead_self = await db_client.post(withdraw_lead, headers=chief)
        assert lead_self.status_code == 409, lead_self.text
        assert lead_self.json()["code"] == "incident_lead_cannot_withdraw"
        withdraw = f"{path}/agencies/{guest}/withdraw"
        assert (await db_client.post(withdraw, headers=chief)).status_code == 200
        assert (await db_client.post(withdraw, headers=chief)).status_code == 409
    assert (await db_client.get(path, headers=partner)).status_code == 404
    assert (await db_client.get(path + "/events?since=0", headers=partner)).status_code == 404
    agencies = (await db_client.get(path, headers=chief)).json()["agencies"]
    assert next(a for a in agencies if a["agency_id"] == str(guest))["status"] == "WITHDRAWN"
    events = (await db_client.get(path + "/events?since=0", headers=chief)).json()["events"]
    states = [e["payload"]["status"] for e in events]
    assert states == (["INVITED", "ACTIVE", "WITHDRAWN"] if accept else ["INVITED"])


async def test_od11_support_agency_may_withdraw_itself(
    db_client: httpx.AsyncClient, factory: Factory
) -> None:
    lead, guest = await factory.agency(), await factory.agency()
    chief = await _commander(db_client, factory, lead)
    partner = await _commander(db_client, factory, guest)
    incident = await factory.incident(lead_agency_id=lead)
    await factory.join(incident, guest, status="ACTIVE")
    path = f"{ROOT}/{incident}"
    left = await db_client.post(f"{path}/agencies/{guest}/withdraw", headers=partner)
    assert left.status_code == 200, left.text
    assert left.json()["status"] == "WITHDRAWN"
    assert (await db_client.get(path, headers=partner)).status_code == 404
    agencies = (await db_client.get(path, headers=chief)).json()["agencies"]
    assert next(a for a in agencies if a["agency_id"] == str(guest))["status"] == "WITHDRAWN"


async def test_zone_geometry_and_incident_binding(
    db_client: httpx.AsyncClient, factory: Factory
) -> None:
    own = await factory.agency()
    db_client.headers.update(await _commander(db_client, factory, own))
    path = f"{ROOT}/{await factory.incident(lead_agency_id=own)}/zones"
    other = f"{ROOT}/{await factory.incident(lead_agency_id=own)}/zones"
    outside = {**ZONE, "geom": {"type": "Point", "coordinates": [0, 0]}}
    assert (await db_client.post(path, json=outside)).status_code == 422
    created = await db_client.post(path, json=ZONE)
    assert created.status_code == 201, created.text
    zid = created.json()["id"]
    assert (await db_client.delete(other + "/" + zid)).status_code == 404
    changed = await db_client.patch(path + "/" + zid, json={"name": "Safe"})
    assert changed.json()["name"] == "Safe"
    assert len((await db_client.get(path + "?bbox=31.23,30.04,31.24,30.05")).json()["items"]) == 1
    assert not (await db_client.get(path + "?bbox=31.21,30.04,31.22,30.05")).json()["items"]
    assert (await db_client.delete(path + "/" + zid)).status_code == 200
    assert (await db_client.delete(path + "/" + zid)).status_code == 404


async def test_od43_historical_incidents_are_read_only(
    db_client: httpx.AsyncClient, factory: Factory
) -> None:
    own, guest = await factory.agency(), await factory.agency()
    db_client.headers.update(await _commander(db_client, factory, own))
    path = f"{ROOT}/{await factory.incident(lead_agency_id=own, historical=True)}"
    assert (await db_client.get(path)).status_code == 200
    for method, url, body in [
        ("PATCH", path, {"severity": 1}),
        ("POST", path + "/status", {"status": "CLOSED"}),
        ("POST", path + "/agencies", {"agency_id": str(guest)}),
        ("POST", path + "/invitations/respond", {"accept": True}),
        ("POST", path + f"/agencies/{guest}/withdraw", None),
        ("POST", path + "/zones", ZONE),
        ("PATCH", path + f"/zones/{guest}", {"name": "Changed"}),
        ("DELETE", path + f"/zones/{guest}", None),
    ]:
        result = await db_client.request(method, url, json=body)
        assert result.status_code == 403, result.text
        assert result.json()["code"] == "incident_read_only"


async def test_list_queries_are_bounded_and_scoped(
    db_client: httpx.AsyncClient, factory: Factory, owner: AsyncEngine
) -> None:
    lead = await factory.agency()
    db_client.headers.update(await _commander(db_client, factory, lead))
    incident = await factory.incident(lead_agency_id=lead)
    async with owner.begin() as conn:
        await conn.execute(
            text("""
          INSERT INTO incidents (name,code,area,severity,disaster_type,lead_agency_id)
          SELECT 'Incident', 'S-'||n, area, 2, 'FLOOD',lead_agency_id
          FROM incidents CROSS JOIN generate_series(1,26) n WHERE id=:id
        """),
            {"id": incident},
        )
        await conn.execute(
            text("""
          INSERT INTO zones (name,incident_id,zone_type,geom)
          SELECT 'Area '||n,:id,'SECTOR',ST_SetSRID(ST_Point(31.235,30.045),4326)
          FROM generate_series(1,26) n
        """),
            {"id": incident},
        )
        await conn.execute(
            text("""
          WITH partners AS (INSERT INTO agencies(name,agency_type)
              SELECT 'Partner '||n,'EMS' FROM generate_series(1,26) n RETURNING id)
          INSERT INTO incident_agencies(incident_id,agency_id) SELECT :id,id FROM partners
        """),
            {"id": incident},
        )
    for path, field in [
        (ROOT, "items"),
        (f"{ROOT}/{incident}", "agencies"),
        (f"{ROOT}/{incident}/zones", "items"),
    ]:
        counts = []
        for limit in (1, 25):
            with count_queries() as count:
                reply = await db_client.get(path, params={"limit": limit})
            assert reply.status_code == 200, reply.text
            assert len(reply.json()[field]) == limit
            counts.append(count.total)
        assert 0 < counts[0] == counts[1] <= 6
        last = await db_client.get(path, params={"cursor": reply.json()["next_cursor"]})
        assert last.json()[field]
        assert last.json()["next_cursor"] is None
        assert (await db_client.get(path + "?unknown=1")).status_code == 422


async def test_incident_commands_refuse_extra_fields_and_invalid_geometry(
    db_client: httpx.AsyncClient, factory: Factory
) -> None:
    lead = await factory.agency()
    db_client.headers.update(await _commander(db_client, factory, lead))
    path = f"{ROOT}/{await factory.incident(lead_agency_id=lead)}"
    for method, url, body in [
        ("POST", ROOT, {**CREATE, "extra": True}),
        ("PATCH", path, {"severity": 6}),
        ("PATCH", path, {"lead_agency_id": str(lead)}),
        ("POST", path + "/status", {"status": "CONTAINED", "extra": True}),
        ("POST", path + "/agencies", {"agency_id": str(lead), "extra": True}),
        ("POST", path + "/invitations/respond", {"accept": True, "extra": True}),
        ("POST", path + "/zones", {**ZONE, "extra": True}),
        ("PATCH", path + f"/zones/{lead}", {"name": "Main", "extra": True}),
        (
            "POST",
            path + "/zones",
            {
                **ZONE,
                "geom": {"type": "Polygon", "coordinates": [[[0, 0], [1, 0], [1, 1], [0, 1]]]},
            },
        ),
        (
            "POST",
            ROOT,
            {
                **CREATE,
                "area": {
                    "type": "MultiPolygon",
                    "coordinates": [[[[0, 0], [1, 1], [1, 0], [0, 1], [0, 0]]]],
                },
            },
        ),
    ]:
        result = await db_client.request(method, url, json=body)
        assert result.status_code == 422, result.text
    assert (await db_client.get(path + "/zones?bbox=0,0,90,90")).status_code == 422
