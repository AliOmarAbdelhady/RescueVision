"""Real session inventory and the OD-25 decision boundary."""

from uuid import UUID, uuid4

import httpx
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncEngine

from tests.fixtures.factories import Factory
from tests.fixtures.staff import signed_in


async def test_capture_inventory_and_od25(
    db_client: httpx.AsyncClient, owner: AsyncEngine, factory: Factory
) -> None:
    agency = await factory.agency()
    incident = await factory.incident(lead_agency_id=agency)
    analyst = await signed_in(db_client, factory, agency_id=agency, role="ANALYST")
    db_client.headers.update(analyst.headers)
    root = f"/api/v1/incidents/{incident}"
    path = root + "/capture-sessions"
    body = {"source_type": "DRONE", "phase": "POST_EVENT"}
    bad = await db_client.post(
        path,
        json={
            **body,
            "captured_from": "2026-01-02T00:00:00Z",
            "captured_to": "2026-01-01T00:00:00Z",
        },
    )
    assert bad.status_code == 422
    result = await db_client.post(path, json=body)
    assert result.status_code == 201, result.text
    capture = UUID(result.json()["id"])
    first, hidden = uuid4(), uuid4()
    async with owner.begin() as conn:
        for identifier, digest in ((first, "a"), (hidden, "b")):
            await conn.execute(
                text("""
               INSERT INTO images(id,session_id,storage_key,sha256,width_px,height_px,excluded)
               VALUES (:id,:session,:key,:digest,1024,768,:excluded)
            """),
                {
                    "id": identifier,
                    "session": capture,
                    "key": f"incidents/{incident}/captures/{capture}/raw/{identifier}",
                    "digest": digest * 64,
                    "excluded": identifier == hidden,
                },
            )
    session = f"{path}/{capture}"
    detail = await db_client.get(session)
    assert detail.status_code == 200, detail.text
    assert detail.json()["valid"] == detail.json()["missing_gps"] == detail.json()["excluded"] == 1
    images = await db_client.get(session + "/images?needs_geolocation=true")
    assert [row["id"] for row in images.json()["items"]] == [str(first)]
    image = f"{root}/images/{first}"
    metadata = await db_client.get(image + "?include_download_url=true")
    assert metadata.status_code == 200, metadata.text
    assert "X-Amz-Expires=60" in metadata.json()["download_url"]
    assert "storage_key" not in metadata.json()
    responder = await signed_in(db_client, factory, agency_id=agency, role="FIELD_RESPONDER")
    pose = {"camera_position": {"lat": 30, "lon": 31, "altitude": 10}, "gps_accuracy_m": 2}
    for denied in (
        await db_client.patch(image + "/location", headers=responder.headers, json=pose),
        await db_client.delete(image, headers=responder.headers),
    ):
        assert denied.status_code == 403, denied.text
        assert denied.json()["code"] == "permission_denied"
    located = await db_client.patch(image + "/location", json=pose)
    assert located.status_code == 200, located.text
    assert located.json()["camera_position"] is not None
    again = await db_client.patch(image + "/location", json=pose)
    assert again.status_code == 409, again.text
    assert again.json()["code"] == "image_position_known"
    excluded = await db_client.delete(image)
    assert excluded.status_code == 200, excluded.text
    assert excluded.json()["excluded"]
    repeat = await db_client.delete(image)
    assert repeat.status_code == 409, repeat.text
    assert repeat.json()["code"] == "image_excluded"
