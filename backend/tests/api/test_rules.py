"""Only a platform administrator manages bounded, data-driven rules."""

import httpx

from tests.fixtures.factories import Factory
from tests.fixtures.rules import RULE
from tests.fixtures.staff import signed_in

ROOT = "/api/v1/admin/hazard-rules"


async def test_changes_are_validated_against_the_existing_operand(
    db_client: httpx.AsyncClient, factory: Factory
) -> None:
    admin = await signed_in(db_client, factory, agency_id=None, role="PLATFORM_ADMIN")
    db_client.headers.update(admin.headers)
    created = await db_client.post(ROOT, json=RULE)
    assert created.status_code == 201, created.text
    assert (await db_client.post(ROOT, json=RULE)).status_code == 409
    target = ROOT + "/" + created.json()["id"]
    for patch in (
        {"secondary_types": ["POWER_LINE"]},
        {"max_distance_m": -1},
        {"danger_buffer_m": 5001},
        {"resulting_severity": 6},
        {"warning_template": "{operator}"},
        {"secondary_types": ["SMOKE", "SMOKE"]},
        {"code": "OTHER"},
        {"is_active": None},
        {},
    ):
        invalid = await db_client.patch(target, json=patch)
        assert invalid.status_code == 422, invalid.text
    edited = await db_client.patch(
        target, json={"is_active": False, "closes_roads": False, "max_distance_m": 0}
    )
    assert edited.status_code == 200, edited.text
    assert edited.json()["max_distance_m"] == 0
    assert not edited.json()["closes_roads"]
    rows = await db_client.get("/api/v1/hazard-rules?is_active=false&primary_hazard_type=FIRE")
    assert rows.status_code == 200, rows.text
    assert rows.json()["items"] == [edited.json()]
