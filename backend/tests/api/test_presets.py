"""Presets are keyed by the session and never grant permissions (DEC-12)."""

import httpx
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncEngine

from tests.fixtures.factories import Factory
from tests.fixtures.staff import signed_in

PATH = "/api/v1/view-presets/current"


async def test_presets_follow_role_and_agency_without_granting_authority(
    db_client: httpx.AsyncClient, factory: Factory, owner: AsyncEngine
) -> None:
    agency = await factory.agency(agency_type="FIRE")
    member = await signed_in(db_client, factory, agency_id=agency, role="FIELD_RESPONDER")
    commander = await signed_in(db_client, factory, agency_id=agency, role="COMMANDER")
    admin = await signed_in(db_client, factory, agency_id=None, role="PLATFORM_ADMIN")
    for actor, accent, key in (
        (admin, "platform", "agencies"),
        (commander, "fire", "dispatch"),
        (member, "fire", "my_missions"),
    ):
        response = await db_client.get(PATH, headers=actor.headers)
        assert response.status_code == 200, response.text
        preset = response.json()
        assert preset["version"] == 1
        assert preset["layout"]["accent"] == accent
        assert preset["layout"]["widgets"][0]["key"] == key
    async with owner.begin() as conn:
        await conn.execute(
            text("""
            UPDATE platform.view_presets
            SET layout=jsonb_set(layout,'{widgets,0,key}',to_jsonb('audit_log'::text))
            WHERE agency_type='FIRE' AND role_code='FIELD_RESPONDER'
        """)
        )
    layout = (await db_client.get(PATH, headers=member.headers)).json()["layout"]
    assert layout["widgets"][0]["key"] == "audit_log"
    assert (
        await db_client.get("/api/v1/admin/audit-log", headers=member.headers)
    ).status_code == 403
    async with owner.begin() as conn:
        await conn.execute(
            text("""
            DELETE FROM platform.view_presets
            WHERE agency_type='FIRE' AND role_code='FIELD_RESPONDER'
        """)
        )
    missing = await db_client.get(PATH, headers=member.headers)
    assert missing.status_code == 404
    assert missing.json()["code"] == "preset_not_found"
