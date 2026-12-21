"""OD-05: platform admin inspects citizen history and blocks or unblocks accounts."""

import httpx
import pytest
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncEngine

from tests.fixtures.factories import Factory
from tests.fixtures.staff import signed_in


@pytest.mark.authz
async def test_od05_history_block_and_unblock(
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
    for method, action, body in (
        ("GET", "requests", None),
        ("POST", "block", {"reason": "Abuse"}),
        ("POST", "unblock", {}),
    ):
        denied = await db_client.request(
            method, path + "/" + action, json=body, headers=agency.headers
        )
        assert denied.status_code == 403, denied.text
        assert denied.json()["code"] == "permission_denied"
    history = await db_client.get(path + "/requests", headers=platform.headers)
    assert history.status_code == 200, history.text
    assert history.json()["items"] == []
    blocked = await db_client.post(
        path + "/block", json={"reason": "Abuse"}, headers=platform.headers
    )
    assert blocked.status_code == 200, blocked.text
    assert blocked.json()["is_blocked"] is True
    again = await db_client.post(
        path + "/block", json={"reason": "Abuse"}, headers=platform.headers
    )
    assert again.status_code == 409, again.text
    assert again.json()["code"] == "citizen_block_unchanged"
    unblocked = await db_client.post(path + "/unblock", json={}, headers=platform.headers)
    assert unblocked.status_code == 200, unblocked.text
    assert unblocked.json()["is_blocked"] is False
    again_unblock = await db_client.post(path + "/unblock", json={}, headers=platform.headers)
    assert again_unblock.status_code == 409, again_unblock.text
    assert again_unblock.json()["code"] == "citizen_block_unchanged"
    async with owner.begin() as conn:
        assert (
            await conn.scalar(text("SELECT is_blocked FROM citizens WHERE id=:id"), {"id": citizen})
            is False
        )
