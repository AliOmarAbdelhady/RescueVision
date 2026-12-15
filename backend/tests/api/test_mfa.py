"""Real database MFA setup, restricted sign-in and one-use proof checks."""

import asyncio
import time

import httpx
import pyotp
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncEngine

from tests.fixtures.factories import Factory
from tests.fixtures.staff import STAFF_CREDENTIAL, staff_password_hash

LOGIN = "/api/v1/auth/login"
VERIFY = "/api/v1/auth/mfa/verify"
SETUP = "/api/v1/me/mfa/enroll"
CONFIRM = "/api/v1/me/mfa/confirm"


async def _login(client: httpx.AsyncClient, email: str) -> httpx.Response:
    return await client.post(
        LOGIN, json={"email": email, "password": STAFF_CREDENTIAL, "client_type": "MOBILE"}
    )


async def _challenge(client: httpx.AsyncClient, email: str) -> str:
    result = await _login(client, email)
    assert result.status_code == 200, result.text
    assert set(result.json()) == {"challenge_token"}
    return str(result.json()["challenge_token"])


async def test_privileged_enrollment_and_recovery(
    db_client: httpx.AsyncClient, factory: Factory, owner: AsyncEngine
) -> None:
    user = await factory.user(
        agency_id=await factory.agency(),
        role="COMMANDER",
        password_hash=await staff_password_hash(),
    )
    email = await factory.email_of(user)
    initial = await _login(db_client, email)
    headers = {"Authorization": "Bearer " + initial.json()["access_token"]}
    blocked = await db_client.get("/api/v1/incidents", headers=headers)
    assert blocked.status_code == 403, blocked.text
    assert blocked.json()["code"] == "mfa_enrollment_required"
    setup = await db_client.post(SETUP, headers=headers)
    assert setup.status_code == 200, setup.text
    assert setup.headers["cache-control"] == "no-store"
    otp = pyotp.parse_uri(setup.json()["provisioning_uri"])
    assert isinstance(otp, pyotp.TOTP)
    code = otp.now()
    result = await db_client.post(CONFIRM, headers=headers, json={"code": code})
    assert result.status_code == 200, result.text
    codes = result.json()["recovery_codes"]
    assert len(set(codes)) == 10
    assert (await db_client.post(SETUP, headers=headers)).status_code == 409
    assert (await db_client.get("/api/v1/incidents", headers=headers)).status_code == 200
    async with owner.connect() as conn:
        row = (
            await conn.execute(
                text("""
          SELECT mfa_secret_enc,recovery_code_hashes FROM platform.user_security WHERE user_id=:id
        """),
                {"id": user},
            )
        ).one()
        assert otp.secret.encode() not in row.mfa_secret_enc
        assert set(codes).isdisjoint(row.recovery_code_hashes)
    challenge = await _challenge(db_client, email)
    expired = await db_client.post(
        VERIFY, json={"kind": "TOTP", "challenge_token": challenge, "code": code}
    )
    assert expired.status_code == 401, expired.text
    reused = {"kind": "RECOVERY", "challenge_token": challenge, "code": codes[0]}
    assert (await db_client.post(VERIFY, json=reused)).status_code == 401
    reused["challenge_token"] = await _challenge(db_client, email)
    pair = await asyncio.gather(
        db_client.post(VERIFY, json=reused), db_client.post(VERIFY, json=reused)
    )
    assert sorted(response.status_code for response in pair) == [200, 401]
    reused["challenge_token"] = await _challenge(db_client, email)
    assert (await db_client.post(VERIFY, json=reused)).status_code == 401


async def test_totp_proof_is_single_use(db_client: httpx.AsyncClient, factory: Factory) -> None:
    user = await factory.user(
        agency_id=await factory.agency(), role="ANALYST", password_hash=await staff_password_hash()
    )
    email = await factory.email_of(user)
    initial = await _login(db_client, email)
    headers = {"Authorization": "Bearer " + initial.json()["access_token"]}
    setup = await db_client.post(SETUP, headers=headers)
    otp = pyotp.parse_uri(setup.json()["provisioning_uri"])
    assert isinstance(otp, pyotp.TOTP)
    code = otp.now()
    assert (await db_client.post(CONFIRM, headers=headers, json={"code": code})).status_code == 200
    challenge = await _challenge(db_client, email)
    body = {"kind": "TOTP", "challenge_token": challenge, "code": otp.at(int(time.time()) + 30)}
    answer = await db_client.post(VERIFY, json=body)
    assert answer.status_code == 200, answer.text
    assert answer.json()["refresh_token"]
    body["challenge_token"] = await _challenge(db_client, email)
    assert (await db_client.post(VERIFY, json=body)).status_code == 401
