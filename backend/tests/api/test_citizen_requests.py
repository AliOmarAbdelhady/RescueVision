"""Existing citizens can request help, even before OD-09 is approved."""

from dataclasses import dataclass
from uuid import UUID, uuid4

import pytest
from rescuevision_api.main import Replacements
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncEngine

from tests.fixtures.citizens import (
    CITIZEN_REQUEST_MATRIX,
    HELP,
    MEDIA,
    PHOTO,
    REQUESTS,
    Messages,
    channel,
    citizen,
)
from tests.fixtures.database import IsolatedDatabase
from tests.fixtures.factories import Factory
from tests.fixtures.staff import signed_in

pytestmark = pytest.mark.authz


def _key(headers: dict[str, str]) -> dict[str, str]:
    return {**headers, "Idempotency-Key": str(uuid4())}


def _head(_client: object, operation: str, _params: object) -> dict[str, int]:
    assert operation == "HeadObject"
    return {"ContentLength": 4}


@dataclass(frozen=True)
class CitizenChannel:
    database: IsolatedDatabase
    fakes: Replacements


@pytest.fixture
def api_channel(database: IsolatedDatabase, fakes: Replacements) -> CitizenChannel:
    return CitizenChannel(database, fakes)


@pytest.mark.parametrize("operation", sorted(CITIZEN_REQUEST_MATRIX))
async def test_citizen_help_token_matrix(
    operation: tuple[str, str],
    api_channel: CitizenChannel,
    owner: AsyncEngine,
    factory: Factory,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    method, template = operation
    body = CITIZEN_REQUEST_MATRIX[operation]
    sms = Messages()
    async with channel(api_channel.database, api_channel.fakes, sms) as client:
        valid = await citizen(client, owner, sms)
        staff = await signed_in(
            client, factory, agency_id=await factory.agency(), role="FIELD_RESPONDER"
        )
        path = template
        if "{intent_id}" in template:
            photo = await client.post(MEDIA, json=PHOTO, headers=_key(valid))
            assert photo.status_code == 201, photo.text
            path = template.format(intent_id=photo.json()["intent_id"])
            monkeypatch.setattr("botocore.client.BaseClient._make_api_call", _head)
        elif "{request_id}" in template:
            request = await client.post(REQUESTS, json=HELP, headers=_key(valid))
            assert request.status_code == 201, request.text
            path = template.format(request_id=request.json()["request_id"])
        for headers in ({}, staff.headers, {"Authorization": f"Bearer {uuid4()}." + "B" * 43}):
            denied = await client.request(method, path, json=body, headers=_key(headers))
            assert denied.status_code == 401, denied.text
        if path != template:
            other = await citizen(client, owner, sms, "+201000001124")
            cross = await client.request(method, path, json=body, headers=_key(other))
            assert cross.status_code == 404, cross.text
        result = await client.request(method, path, json=body, headers=_key(valid))
        expected = 200 if method == "GET" else 202 if path.endswith("/complete") else 201
        assert result.status_code == expected, result.text


async def test_request_matches_by_location_and_replays_only_once(
    database: IsolatedDatabase, fakes: Replacements, owner: AsyncEngine, factory: Factory
) -> None:
    incident = await factory.incident(lead_agency_id=await factory.agency())
    sms = Messages()
    async with channel(database, fakes, sms) as client:
        headers = _key(await citizen(client, owner, sms))
        result = await client.post(REQUESTS, json=HELP, headers=headers)
        assert result.status_code == 201, result.text
        replay = await client.post(REQUESTS, json=HELP, headers=headers)
        assert replay.json() == result.json()
        invalid = await client.post(
            REQUESTS, json={**HELP, "full_name": "Extra"}, headers=_key(headers)
        )
        assert invalid.status_code == 422
        unowned = await client.post(
            REQUESTS, json={**HELP, "media_ids": [str(uuid4())]}, headers=_key(headers)
        )
        assert unowned.status_code == 404, unowned.text
        outside = await client.post(
            REQUESTS, json={**HELP, "location": {"lat": 0, "lon": 0}}, headers=_key(headers)
        )
        assert outside.status_code == 201, outside.text
        async with owner.connect() as conn:
            rows = await conn.execute(text("SELECT id,incident_id FROM citizen_requests"))
            assert {r.id: r.incident_id for r in rows} == {
                UUID(result.json()["request_id"]): incident,
                UUID(outside.json()["request_id"]): None,
            }
            assert (
                await conn.scalar(
                    text("""
               SELECT count(*) FROM platform.incident_events WHERE incident_id=:id
                 AND type='citizen_request.received'
            """),
                    {"id": incident},
                )
                == 1
            )


async def test_citizen_write_quota_is_per_account(
    database: IsolatedDatabase, fakes: Replacements, owner: AsyncEngine
) -> None:
    sms = Messages()
    async with channel(database, fakes, sms) as client:
        first = await citizen(client, owner, sms, "+201000001131")
        second = await citizen(client, owner, sms, "+201000001132")
        for _ in range(5):
            ok = await client.post(REQUESTS, json=HELP, headers=_key(first))
            assert ok.status_code == 201, ok.text
        limited = await client.post(REQUESTS, json=HELP, headers=_key(first))
        assert limited.status_code == 429, limited.text
        assert limited.json()["code"] == "rate_limited"
        assert int(limited.headers["retry-after"]) >= 1
        independent = await client.post(REQUESTS, json=HELP, headers=_key(second))
        assert independent.status_code == 201, independent.text
