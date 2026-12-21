"""Signed utility power-state feed: HMAC verification, replay and ownership (OD-37)."""

import hmac
import json
from datetime import UTC, datetime
from functools import partial
from uuid import UUID

import httpx
from asgi_lifespan import LifespanManager
from pydantic import SecretStr
from rescuevision_api.core.db import Engines, ping_all
from rescuevision_api.main import Replacements
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncEngine

from tests.fixtures.app import build_app, ok_probe
from tests.fixtures.database import IsolatedDatabase
from tests.fixtures.factories import Factory

PATH = "/api/v1/integrations/utility/power-states"
SIGNING_MATERIAL = "utility-operator-key-at-least-32-chars-ok"
KEY_ID = "cairo-grid-1"


def _sign(
    raw: bytes, *, key_id: str = KEY_ID, key: str = SIGNING_MATERIAL, stamp: int
) -> dict[str, str]:
    sig = hmac.new(key.encode(), f"{stamp}.".encode() + raw, "sha256").hexdigest()
    return {
        "Content-Type": "application/json",
        "RV-Signature": f"keyId={key_id},t={stamp},v1={sig}",
    }


async def test_utility_feed_verifies_signature_replay_and_asset_ownership(
    database: IsolatedDatabase, engines: Engines, owner: AsyncEngine, factory: Factory
) -> None:
    agency = await factory.agency()
    incident = await factory.incident(lead_agency_id=agency)
    async with owner.begin() as conn:
        owned_asset: UUID = (
            await conn.execute(
                text("""
                INSERT INTO infrastructure_assets(incident_id,asset_type,geom,power_state)
                VALUES (:incident,'POWER_LINE',ST_SetSRID(ST_Point(31.235,30.045),4326),'UNKNOWN')
                RETURNING id
            """),
                {"incident": incident},
            )
        ).scalar_one()
        foreign_asset: UUID = (
            await conn.execute(
                text("""
                INSERT INTO infrastructure_assets(incident_id,asset_type,geom,power_state)
                VALUES (:incident,'TRANSFORMER',ST_SetSRID(ST_Point(31.236,30.045),4326),'UNKNOWN')
                RETURNING id
            """),
                {"incident": incident},
            )
        ).scalar_one()
        await conn.execute(
            text("INSERT INTO platform.utility_operators(key_id,name) VALUES (:key,'Cairo Grid')"),
            {"key": KEY_ID},
        )
        await conn.execute(
            text("""
            INSERT INTO platform.utility_operator_assets(key_id,asset_id) VALUES (:key,:asset)
        """),
            {"key": KEY_ID, "asset": owned_asset},
        )

    settings = database.settings(utility_feed_keys={KEY_ID: SecretStr(SIGNING_MATERIAL)})
    app = build_app(
        settings,
        {"database": partial(ping_all, (engines.app, engines.citizen), 10), "storage": ok_probe},
        fakes=Replacements(),
    )
    now = datetime.now(UTC)
    stamp = int(now.timestamp())
    payload = json.dumps(
        {
            "updates": [
                {
                    "asset_id": str(owned_asset),
                    "power_state": "DE_ENERGIZED",
                    "observed_at": now.isoformat(),
                }
            ]
        }
    ).encode()

    async with (
        LifespanManager(app) as manager,
        httpx.AsyncClient(
            transport=httpx.ASGITransport(app=manager.app), base_url="https://test"
        ) as client,
    ):
        # Stale timestamp (> 300s) is refused.
        stale = await client.post(PATH, content=payload, headers=_sign(payload, stamp=stamp - 400))
        assert stale.status_code == 401, stale.text
        assert stale.json()["code"] == "utility_signature_invalid"

        # Wrong signing key is refused.
        bad = await client.post(
            PATH,
            content=payload,
            headers=_sign(payload, key="wrong-" + SIGNING_MATERIAL, stamp=stamp),
        )
        assert bad.status_code == 401, bad.text
        assert bad.json()["code"] == "utility_signature_invalid"

        # Valid signed update succeeds.
        headers = _sign(payload, stamp=stamp)
        ok = await client.post(PATH, content=payload, headers=headers)
        assert ok.status_code == 200, ok.text
        assert ok.json()["accepted"] == 1

        # Exact replay is refused.
        replay = await client.post(PATH, content=payload, headers=headers)
        assert replay.status_code == 401, replay.text
        assert replay.json()["code"] == "utility_signature_invalid"

        # Foreign asset is refused with 403 utility_asset_not_owned.
        foreign_body = json.dumps(
            {
                "updates": [
                    {
                        "asset_id": str(foreign_asset),
                        "power_state": "DE_ENERGIZED",
                        "observed_at": now.isoformat(),
                    }
                ]
            }
        ).encode()
        foreign = await client.post(
            PATH, content=foreign_body, headers=_sign(foreign_body, stamp=stamp + 1)
        )
        assert foreign.status_code == 403, foreign.text
        assert foreign.json()["code"] == "utility_asset_not_owned"

    async with owner.connect() as conn:
        state = await conn.scalar(
            text("SELECT power_state FROM infrastructure_assets WHERE id=:id"),
            {"id": owned_asset},
        )
        assert state == "DE_ENERGIZED"
