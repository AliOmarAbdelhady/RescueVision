"""Citizen API fixture and the operations covered by its independent token matrix."""

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from dataclasses import replace
from typing import Literal

import httpx
from asgi_lifespan import LifespanManager
from rescuevision_api.main import Replacements
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncEngine

from tests.fixtures.app import build_app, ok_probe
from tests.fixtures.database import IsolatedDatabase

PHONE = "+201000001123"
AUTH = "/api/v1/citizen/auth"
CITIZEN_MATRIX = {
    ("GET", "/api/v1/citizen/me"): None,
    ("PATCH", "/api/v1/citizen/me"): {"preferred_language": "en"},
    ("POST", AUTH + "/logout"): None,
}


class Messages:
    def __init__(self) -> None:
        self.codes: dict[str, str] = {}

    async def send_code(self, phone: str, code: str, language: Literal["ar", "en"]) -> None:
        self.codes[phone] = code


@asynccontextmanager
async def channel(
    database: IsolatedDatabase, fakes: Replacements, sms: Messages
) -> AsyncIterator[httpx.AsyncClient]:
    app = build_app(
        database.settings(),
        {"database": ok_probe, "storage": ok_probe},
        fakes=replace(fakes, sms=sms),
    )
    async with (
        LifespanManager(app),
        httpx.AsyncClient(
            transport=httpx.ASGITransport(app=app), base_url="https://test"
        ) as client,
    ):
        yield client


async def challenge(client: httpx.AsyncClient, sms: Messages, phone: str) -> dict[str, str]:
    result = await client.post(AUTH + "/otp/request", json={"phone": phone})
    assert result.status_code == 200, result.text
    return {"challenge_id": result.json()["challenge_id"], "code": sms.codes[phone], "phone": phone}


async def citizen(
    client: httpx.AsyncClient, owner: AsyncEngine, sms: Messages, phone: str = PHONE
) -> dict[str, str]:
    async with owner.begin() as conn:
        await conn.execute(
            text("INSERT INTO citizens(phone,phone_verified_at) VALUES (:phone,now())"),
            {"phone": phone},
        )
    body = await challenge(client, sms, phone)
    verified = await client.post(AUTH + "/otp/verify", json=body)
    assert verified.status_code == 200, verified.text
    return {"Authorization": "Bearer " + verified.json()["access_token"]}
