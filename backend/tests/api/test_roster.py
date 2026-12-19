"""Incident roster, invitation inbox, overlap, enforced scope and list cost (ingest 02, 05)."""

from uuid import UUID, uuid4

import httpx
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncEngine

from tests.fixtures.factories import Factory
from tests.fixtures.incidents import CREATE
from tests.fixtures.queries import count_queries
from tests.fixtures.staff import SignedIn, signed_in

ROOT = "/api/v1/incidents"
INBOX = "/api/v1/me/invitations"


def _key(actor: SignedIn) -> dict[str, str]:
    return {**actor.headers, "Idempotency-Key": str(uuid4())}


async def test_overlap_direct_grant_candidates_and_revoke(
    db_client: httpx.AsyncClient, factory: Factory
) -> None:
    agency = await factory.agency()
    other_agency = await factory.agency()
    commander = await signed_in(db_client, factory, agency_id=agency, role="COMMANDER")
    analyst = await signed_in(db_client, factory, agency_id=agency, role="ANALYST")
    responder = await signed_in(db_client, factory, agency_id=agency, role="FIELD_RESPONDER")
    outsider = await signed_in(db_client, factory, agency_id=other_agency, role="COMMANDER")

    first = await db_client.post(ROOT, json=CREATE, headers=commander.headers)
    assert first.status_code == 201, first.text
    incident = UUID(first.json()["id"])

    # Overlapping declaration without confirm_overlap is refused (409).
    overlap = await db_client.post(ROOT, json=CREATE, headers=commander.headers)
    assert overlap.status_code == 409, overlap.text
    assert overlap.json()["code"] == "incident_overlap"
    confirmed = await db_client.post(
        ROOT, json={**CREATE, "confirm_overlap": True}, headers=commander.headers
    )
    assert confirmed.status_code == 201, confirmed.text

    assignments = f"{ROOT}/{incident}/assignments"
    candidates = f"{ROOT}/{incident}/assignment-candidates"

    assert (await db_client.get(assignments, headers=responder.headers)).status_code == 403
    assert (await db_client.get(assignments, headers=outsider.headers)).status_code == 404
    assert (
        await db_client.post(
            assignments,
            json={"user_id": str(analyst.user_id), "mode": "DIRECT"},
            headers=_key(responder),
        )
    ).status_code == 403

    direct_headers = _key(commander)
    direct = await db_client.post(
        assignments,
        json={"user_id": str(analyst.user_id), "mode": "DIRECT"},
        headers=direct_headers,
    )
    assert direct.status_code == 201, direct.text
    assert direct.json()["state"] == "ACTIVE"
    replay = await db_client.post(
        assignments,
        json={"user_id": str(analyst.user_id), "mode": "DIRECT"},
        headers=direct_headers,
    )
    assert replay.json() == direct.json()

    dup = await db_client.post(
        assignments,
        json={"user_id": str(analyst.user_id), "mode": "DIRECT"},
        headers=_key(commander),
    )
    assert dup.status_code == 409, dup.text
    assert dup.json()["code"] == "assignment_exists"

    cand = await db_client.get(
        candidates, params={"role_code": "ANALYST", "access": "ACTIVE"}, headers=commander.headers
    )
    assert [c["user_id"] for c in cand.json()["items"]] == [str(analyst.user_id)]

    revoke_url = f"{assignments}/{direct.json()['id']}/revoke"
    stale = await db_client.post(
        revoke_url, json={"version": 99, "reason": "Shift ended"}, headers=_key(commander)
    )
    assert stale.status_code == 409, stale.text
    assert stale.json()["code"] == "assignment_changed"

    revoked = await db_client.post(
        revoke_url,
        json={"version": direct.json()["version"], "reason": "Shift ended"},
        headers=_key(commander),
    )
    assert revoked.status_code == 200, revoked.text
    assert revoked.json()["state"] == "REVOKED"
    assert revoked.json()["open_mission_count"] == 0


async def test_invitation_inbox_decline_accept_and_enforced_scope(
    db_client: httpx.AsyncClient, factory: Factory, owner: AsyncEngine
) -> None:
    agency = await factory.agency()
    commander = await signed_in(db_client, factory, agency_id=agency, role="COMMANDER")
    analyst = await signed_in(db_client, factory, agency_id=agency, role="ANALYST")
    responder = await signed_in(db_client, factory, agency_id=agency, role="FIELD_RESPONDER")
    created = await db_client.post(ROOT, json=CREATE, headers=commander.headers)
    assert created.status_code == 201, created.text
    incident = UUID(created.json()["id"])
    assignments = f"{ROOT}/{incident}/assignments"

    invite = await db_client.post(
        assignments,
        json={"user_id": str(responder.user_id), "mode": "INVITE"},
        headers=_key(commander),
    )
    assert invite.status_code == 201, invite.text
    offer_id = invite.json()["id"]

    inbox = await db_client.get(INBOX, headers=responder.headers)
    assert [item["id"] for item in inbox.json()["items"]] == [offer_id]
    assert str(CREATE["name"]) not in inbox.text

    blocked = await db_client.post(
        assignments,
        json={"user_id": str(responder.user_id), "mode": "DIRECT"},
        headers=_key(commander),
    )
    assert blocked.status_code == 409, blocked.text
    assert blocked.json()["code"] == "assignment_exists"

    declined = await db_client.post(
        f"{INBOX}/{offer_id}/response",
        json={"accept": False, "version": 1},
        headers=_key(responder),
    )
    assert declined.status_code == 200, declined.text
    assert declined.json()["accepted"] is False
    assert declined.json()["incident_id"] is None

    reinvite = await db_client.post(
        assignments,
        json={"user_id": str(responder.user_id), "mode": "INVITE"},
        headers=_key(commander),
    )
    accepted = await db_client.post(
        f"{INBOX}/{reinvite.json()['id']}/response",
        json={"accept": True, "version": 1},
        headers=_key(responder),
    )
    assert accepted.status_code == 200, accepted.text
    assert accepted.json()["incident_id"] == str(incident)

    async with owner.begin() as conn:
        await conn.execute(
            text("UPDATE platform.incident_scope SET enforced_at = now(), activated_by = 'test'")
        )
    assert (await db_client.get(f"{ROOT}/{incident}", headers=analyst.headers)).status_code == 404
    assert (await db_client.get(f"{ROOT}/{incident}", headers=responder.headers)).status_code == 200


async def test_roster_and_invitation_pages_have_constant_cost(
    db_client: httpx.AsyncClient, factory: Factory, owner: AsyncEngine
) -> None:
    agency = await factory.agency()
    incident = await factory.incident(lead_agency_id=agency)
    commander = await signed_in(db_client, factory, agency_id=agency, role="COMMANDER")
    responder = await signed_in(db_client, factory, agency_id=agency, role="FIELD_RESPONDER")

    async with owner.begin() as conn:
        await conn.execute(
            text("""
            WITH added AS (
                INSERT INTO users (agency_id,role_code,full_name,email,password_hash,status)
                SELECT :agency,'FIELD_RESPONDER','Staff '||n,n||'@roster.test','!','ACTIVE'
                FROM generate_series(1,26) n RETURNING id
            )
            INSERT INTO platform.incident_assignments(
                incident_id,agency_id,user_id,role_code,issued_by,state,accepted_at
            )
            SELECT :incident,:agency,id,'FIELD_RESPONDER',:by,'ACTIVE',now() FROM added
        """),
            {"agency": agency, "incident": incident, "by": commander.user_id},
        )
        for _ in range(26):
            extra = await factory.incident(lead_agency_id=agency)
            await conn.execute(
                text("""
                INSERT INTO platform.incident_assignments(
                    incident_id,agency_id,user_id,role_code,issued_by,state,expires_at
                ) VALUES (
                    :incident,:agency,:user,'FIELD_RESPONDER',:by,'PENDING',
                    now() + interval '1 day'
                )
            """),
                {
                    "incident": extra,
                    "agency": agency,
                    "user": responder.user_id,
                    "by": commander.user_id,
                },
            )

    for url, headers in (
        (f"{ROOT}/{incident}/assignments", commander.headers),
        (f"{ROOT}/{incident}/assignment-candidates", commander.headers),
        (INBOX, responder.headers),
    ):
        counts: list[int] = []
        for size in (1, 25):
            with count_queries() as queries:
                response = await db_client.get(url, params={"limit": size}, headers=headers)
            assert response.status_code == 200, response.text
            assert len(response.json()["items"]) == size
            counts.append(queries.total)
        assert 0 < counts[0] == counts[1] <= 6
        first_page = response.json()
        assert first_page["next_cursor"]
        second = await db_client.get(
            url, params={"limit": 25, "cursor": first_page["next_cursor"]}, headers=headers
        )
        assert second.status_code == 200, second.text
        assert second.json()["items"]
