"""Citizen OTP limits survive restarts. Staff and citizen credentials are disjoint."""

from uuid import uuid4

import pytest
from rescuevision_api.main import Replacements
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncEngine

from tests.fixtures.citizens import (
    AUTH,
    CITIZEN_MATRIX,
    PHONE,
    Messages,
    challenge,
    channel,
    citizen,
)
from tests.fixtures.database import IsolatedDatabase
from tests.fixtures.factories import Factory
from tests.fixtures.staff import signed_in

pytestmark = pytest.mark.authz


@pytest.mark.parametrize("operation", sorted(CITIZEN_MATRIX))
async def test_citizen_token_matrix(
    operation: tuple[str, str],
    database: IsolatedDatabase,
    fakes: Replacements,
    owner: AsyncEngine,
    factory: Factory,
) -> None:
    sms = Messages()
    method, path = operation
    body = CITIZEN_MATRIX[operation]
    async with channel(database, fakes, sms) as client:
        valid = await citizen(client, owner, sms)
        staff = await signed_in(client, factory, agency_id=await factory.agency(), role="COMMANDER")
        denied = await client.get("/api/v1/me", headers=valid)
        assert denied.status_code == 401
        forged = {"Authorization": f"Bearer {uuid4()}." + "A" * 43}
        for headers in ({}, forged, staff.headers):
            response = await client.request(method, path, json=body, headers=headers)
            assert response.status_code == 401, response.text
        response = await client.request(method, path, json=body, headers=valid)
        assert response.status_code == 200, response.text
        assert "phone" not in response.json()
        if method == "PATCH":
            assert response.json()["preferred_language"] == "en"
        elif method == "POST":
            assert (await client.get("/api/v1/citizen/me", headers=valid)).status_code == 401
        async with owner.begin() as conn:
            await conn.execute(
                text(
                    "UPDATE citizens SET is_blocked=true,blocked_at=now(),"
                    "blocked_reason='test' WHERE phone=:p"
                ),
                {"p": PHONE},
            )
        assert (await client.request(method, path, json=body, headers=valid)).status_code == 401


async def test_proof_is_single_use_and_registration_waits_for_od09(
    database: IsolatedDatabase, fakes: Replacements, owner: AsyncEngine
) -> None:
    sms = Messages()
    async with channel(database, fakes, sms) as client:
        data = await challenge(client, sms, PHONE)
        missing = await client.post(AUTH + "/otp/verify", json=data)
        assert missing.status_code == 403, missing.text
        assert missing.json()["code"] == "citizen_registration_owner_required"
        assert (await client.post(AUTH + "/otp/verify", json=data)).status_code == 401
        async with owner.begin() as conn:
            assert (
                await conn.scalar(
                    text("SELECT count(*) FROM citizens WHERE phone=:p"), {"p": PHONE}
                )
                == 0
            )
            await conn.execute(
                text(
                    "INSERT INTO citizens(phone,is_blocked,blocked_at,blocked_reason) "
                    "VALUES (:p,true,now(),'test')"
                ),
                {"p": PHONE},
            )
        blocked = await client.post(AUTH + "/otp/verify", json=await challenge(client, sms, PHONE))
        assert blocked.status_code == 403, blocked.text
        assert blocked.json()["code"] == "citizen_blocked"


async def test_durable_attempt_and_send_quotas(
    database: IsolatedDatabase, fakes: Replacements, owner: AsyncEngine
) -> None:
    sms = Messages()
    async with channel(database, fakes, sms) as client:
        body = await challenge(client, sms, PHONE)
        wrong = f"{(int(body['code']) + 1) % 1000000:06d}"
        for _ in range(5):
            bad = await client.post(AUTH + "/otp/verify", json={**body, "code": wrong})
            assert bad.status_code == 401, bad.text
        assert (await client.post(AUTH + "/otp/verify", json=body)).status_code == 401
        await challenge(client, sms, PHONE)
        expiring = await challenge(client, sms, PHONE)
    async with owner.begin() as conn:
        await conn.execute(
            text("""
           UPDATE platform.citizen_otp_challenges SET created_at=now()-interval '6 minutes',
              expires_at=now()-interval '1 minute' WHERE id=:id
        """),
            {"id": expiring["challenge_id"]},
        )
    async with channel(database, Replacements(), sms) as fresh:
        assert (await fresh.post(AUTH + "/otp/verify", json=expiring)).status_code == 401
        limited = await fresh.post(AUTH + "/otp/request", json={"phone": PHONE})
        assert limited.status_code == 429, limited.text
        for i in range(7):
            await challenge(fresh, sms, f"+20100000200{i}")
        ip = await fresh.post(AUTH + "/otp/request", json={"phone": "+201000002008"})
        assert ip.status_code == 429, ip.text
