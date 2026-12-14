"""Device registration and personal inbox through real sessions."""

from datetime import UTC, datetime, timedelta
from uuid import uuid4

import httpx
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncEngine

from tests.fixtures.factories import Factory
from tests.fixtures.queries import count_queries
from tests.fixtures.staff import SignedIn, signed_in

DEVICES = "/api/v1/me/devices"
INBOX = "/api/v1/me/notifications"


def _headers(actor: SignedIn) -> dict[str, str]:
    return {**actor.headers, "Idempotency-Key": str(uuid4())}


async def test_device_ownership_replay_and_retirement(
    db_client: httpx.AsyncClient, factory: Factory, owner: AsyncEngine
) -> None:
    agency = await factory.agency()
    alice = await signed_in(db_client, factory, agency_id=agency, role="FIELD_RESPONDER")
    bob = await signed_in(db_client, factory, agency_id=agency, role="FIELD_RESPONDER")
    token = str(uuid4())
    body = {"platform": "IOS", "push_token": token}
    headers = _headers(alice)
    first = await db_client.post(DEVICES, headers=headers, json=body)
    assert first.status_code == 201, first.text
    assert token not in first.text
    second = await db_client.post(DEVICES, headers=headers, json=body)
    assert second.status_code == 201
    assert first.json() == second.json()
    refresh = await db_client.post(DEVICES, headers=_headers(alice), json=body)
    assert refresh.status_code == 200
    assert refresh.json() == first.json()
    assert (await db_client.post(DEVICES, headers=_headers(bob), json=body)).status_code == 409
    for bad in ({"user_id": str(bob.user_id)}, {"push_token": " "}, {"push_token": "a" * 513}):
        assert (
            await db_client.post(DEVICES, headers=_headers(alice), json={**body, **bad})
        ).status_code == 422
    async with owner.connect() as conn:
        assert (
            await conn.scalar(
                text("""
          SELECT count(*) FROM platform.idempotency_keys WHERE response_body::text LIKE :search
        """),
                {"search": "%" + token + "%"},
            )
            == 0
        )
    path = DEVICES + "/" + first.json()["device_id"]
    assert (await db_client.delete(path, headers=bob.headers)).status_code == 404
    assert (await db_client.delete(path, headers=alice.headers)).status_code == 200
    assert (await db_client.delete(path, headers=alice.headers)).status_code == 404


async def test_personal_inbox_query_budget_and_od36_read_only_fields(
    db_client: httpx.AsyncClient, factory: Factory, owner: AsyncEngine
) -> None:
    agency = await factory.agency()
    alice = await signed_in(db_client, factory, agency_id=agency, role="FIELD_RESPONDER")
    bob = await signed_in(db_client, factory, agency_id=agency, role="FIELD_RESPONDER")
    incident = await factory.incident(lead_agency_id=agency)
    async with owner.begin() as conn:
        await conn.execute(
            text("""
            INSERT INTO notifications(incident_id,user_id,kind,title,body)
            SELECT :incident,:actor,'SOS','sos.title','sos.body' FROM generate_series(1,26)
        """),
            {"incident": incident, "actor": alice.user_id},
        )
        foreign = await conn.scalar(
            text("""
            INSERT INTO notifications(incident_id,user_id,kind,title,body)
            VALUES (:incident,:actor,'SOS','sos.title','sos.body') RETURNING id
        """),
            {"incident": incident, "actor": bob.user_id},
        )
    db_client.headers.update(alice.headers)
    counts = []
    for size in (1, 25):
        with count_queries() as count:
            page = await db_client.get(INBOX, params={"limit": size, "kind": "SOS"})
        assert page.status_code == 200, page.text
        assert len(page.json()["items"]) == size
        counts.append(count.total)
    assert 0 < counts[0] == counts[1] <= 6
    last = await db_client.get(INBOX, params={"kind": "SOS", "cursor": page.json()["next_cursor"]})
    assert len(last.json()["items"]) == 1
    ids = {"notification_ids": [str(foreign), page.json()["items"][0]["id"]]}
    stamp = {"all_before": (datetime.now(UTC) + timedelta(minutes=1)).isoformat()}
    invalid: tuple[dict[str, object], ...] = (
        {},
        {**ids, **stamp},
        {**ids, "title": "Changed"},
        {**ids, "read_at": None},
        {"notification_ids": []},
    )
    for bad in invalid:
        assert (await db_client.post(INBOX + "/read", json=bad)).status_code == 422
    assert (await db_client.post(INBOX + "/read", json=ids)).json() == {"updated": 1}
    assert (await db_client.post(INBOX + "/read", json=ids)).json() == {"updated": 0}
    assert (await db_client.post(INBOX + "/read", json=stamp)).json() == {"updated": 25}
    assert (await db_client.get(INBOX + "?unread_only=true")).json()["items"] == []
    other = await db_client.get(INBOX + "?unread_only=true", headers=bob.headers)
    assert [n["id"] for n in other.json()["items"]] == [str(foreign)]
