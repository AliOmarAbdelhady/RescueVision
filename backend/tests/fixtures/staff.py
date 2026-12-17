"""Signed-in staff users for API tests: a real Argon2 hash, a real sign-in, a bearer header."""

from __future__ import annotations

from dataclasses import dataclass
from functools import cache
from uuid import UUID

import httpx
import pyotp
from rescuevision_api.core.passwords import PasswordHasher

from tests.fixtures.factories import Factory, RoleCode

STAFF_CREDENTIAL = "correct horse battery staple"


@cache
def _hasher() -> PasswordHasher:
    return PasswordHasher()


_HASH: dict[str, str] = {}


async def staff_password_hash() -> str:
    """One Argon2 hash of ``STAFF_CREDENTIAL`` per test run; hashing is slow on purpose."""
    if "hash" not in _HASH:
        _HASH["hash"] = await _hasher().hash(STAFF_CREDENTIAL)
    return _HASH["hash"]


@dataclass(frozen=True, slots=True)
class SignedIn:
    user_id: UUID
    email: str
    headers: dict[str, str]


async def signed_in(
    client: httpx.AsyncClient, factory: Factory, *, agency_id: UUID | None, role: RoleCode
) -> SignedIn:
    """A new active user of ``role`` with a mobile session (bearer: no CSRF rule applies)."""
    user_id = await factory.user(
        agency_id=agency_id, role=role, password_hash=await staff_password_hash()
    )
    email = await factory.email_of(user_id)
    response = await client.post(
        "/api/v1/auth/login",
        json={"email": email, "password": STAFF_CREDENTIAL, "client_type": "MOBILE"},
    )
    if response.status_code != 200:
        msg = f"sign-in for the test user failed: {response.status_code} {response.text}"
        raise AssertionError(msg)
    token = response.json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}
    if role in {"PLATFORM_ADMIN", "AGENCY_ADMIN", "COMMANDER"}:
        code = await enrollment_code(client, headers)
        confirmed = await client.post(
            "/api/v1/me/mfa/confirm", headers=headers, json={"code": code}
        )
        assert confirmed.status_code == 200, confirmed.text
    return SignedIn(user_id, email, headers)


async def enrollment_code(client: httpx.AsyncClient, headers: dict[str, str]) -> str:
    setup = await client.post("/api/v1/me/mfa/enroll", headers=headers)
    assert setup.status_code == 200, setup.text
    otp = pyotp.parse_uri(setup.json()["provisioning_uri"])
    assert isinstance(otp, pyotp.TOTP)
    return otp.now()
