"""OD-05 reserves citizen moderation until the permission holder is approved."""

import httpx
import pytest
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncEngine

from tests.fixtures.factories import Factory
from tests.fixtures.staff import signed_in


@pytest.mark.authz
async def test_od05_history_block_and_unblock_are_unavailable(
    db_client: httpx.AsyncClient, factory: Factory, owner: AsyncEngine
) -> None:
    async with owner.begin() as conn:
        citizen = await conn.scalar(
            text("INSERT INTO citizens(phone) VALUES ('+201234567895') RETURNING id")
        )
    path = f"/api/v1/admin/citizens/{citizen}"
    agency = await signed_in(
        db_client, factory, agency_id=await factory.agency(), role="AGENCY_ADMIN"
    )
    platform = await signed_in(db_client, factory, agency_id=None, role="PLATFORM_ADMIN")
    for actor, code in (
        (agency, "permission_denied"),
        (platform, "citizen_moderation_owner_required"),
    ):
        for method, action, body in (
            ("GET", "requests", None),
            ("POST", "block", {"reason": "Abuse"}),
            ("POST", "unblock", {}),
        ):
            result = await db_client.request(
                method, path + "/" + action, json=body, headers=actor.headers
            )
            assert result.status_code == 403, result.text
            assert result.json()["code"] == code
    async with owner.begin() as conn:
        assert (
            await conn.scalar(text("SELECT is_blocked FROM citizens WHERE id=:id"), {"id": citizen})
            is False
        )
