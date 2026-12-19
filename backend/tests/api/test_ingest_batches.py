"""Bulk imagery ingest API lifecycle, model-off gates and constant query cost (steps 10–18)."""

from uuid import UUID, uuid4

import httpx
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncEngine

from tests.fixtures.factories import Factory
from tests.fixtures.queries import count_queries
from tests.fixtures.staff import SignedIn, signed_in


def _key(actor: SignedIn) -> dict[str, str]:
    return {**actor.headers, "Idempotency-Key": str(uuid4())}


async def test_ingest_batch_lifecycle_useful_with_models_off(
    db_client: httpx.AsyncClient, factory: Factory
) -> None:
    agency = await factory.agency()
    incident = await factory.incident(lead_agency_id=agency)
    analyst = await signed_in(db_client, factory, agency_id=agency, role="ANALYST")
    responder = await signed_in(db_client, factory, agency_id=agency, role="FIELD_RESPONDER")
    base = f"/api/v1/incidents/{incident}/ingest-batches"

    # Responder lacks imagery.upload.
    assert (
        await db_client.post(base, json={"name": "Flight 1"}, headers=_key(responder))
    ).status_code == 403

    # Create batch + idempotent replay.
    create_headers = _key(analyst)
    created = await db_client.post(base, json={"name": "Flight 1"}, headers=create_headers)
    assert created.status_code == 201, created.text
    batch_id = created.json()["id"]
    assert (
        await db_client.post(base, json={"name": "Flight 1"}, headers=create_headers)
    ).json() == created.json()

    # Declare files (including one duplicate and one unsupported file).
    batch_url = f"{base}/{batch_id}"
    sha_ortho = "a" * 64
    sha_photo = "b" * 64
    added = await db_client.post(
        batch_url + "/files",
        headers=_key(analyst),
        json={
            "revision": created.json()["revision"],
            "entries": [
                {
                    "client_id": "f1",
                    "relative_path": "flight/ortho.tif",
                    "size_bytes": 1024,
                    "sha256": sha_ortho,
                    "mime_type": "image/tiff",
                    "product_target": "ORTHOMOSAIC",
                },
                {
                    "client_id": "f2",
                    "relative_path": "flight/img_001.jpg",
                    "size_bytes": 512,
                    "sha256": sha_photo,
                    "mime_type": "image/jpeg",
                },
                {
                    "client_id": "f3",
                    "relative_path": "flight/dup.jpg",
                    "size_bytes": 512,
                    "sha256": sha_photo,
                    "mime_type": "image/jpeg",
                },
            ],
        },
    )
    assert added.status_code == 201, added.text
    files = added.json()["items"]
    assert files[2]["state"] == "SKIPPED"
    assert files[2]["skip_reason"] == "duplicate_file"

    # Complete both non-skipped files.
    for item in files[:2]:
        done = await db_client.post(
            f"{batch_url}/files/{item['id']}/complete",
            headers=_key(analyst),
            json={
                "upload_generation": item["upload_generation"],
                "manifest_sha256": item["sha256"],
            },
        )
        assert done.status_code == 202, done.text

    # Preflight freezes plan digest and moves batch to READY.
    pre = await db_client.post(
        batch_url + "/preflight",
        headers=_key(analyst),
        json={"revision": added.json()["revision"]},
    )
    assert pre.status_code == 202, pre.text
    detail = (await db_client.get(batch_url, headers=analyst.headers)).json()
    assert detail["state"] == "READY"
    assert detail["plan_digest"] is not None

    # Analyze with all models off: orthomosaic step is PENDING, AI steps are WAITING_MODEL.
    analyzed = await db_client.post(
        batch_url + "/analyze",
        headers=_key(analyst),
        json={"revision": detail["revision"], "plan_digest": detail["plan_digest"]},
    )
    assert analyzed.status_code == 202, analyzed.text
    steps = (await db_client.get(batch_url + "/steps", headers=analyst.headers)).json()["items"]
    by_stage = {s["stage"]: s for s in steps}
    assert by_stage["ORTHOMOSAIC"]["state"] == "PENDING"
    assert by_stage["BUILDING_DAMAGE"]["state"] == "WAITING_MODEL"
    assert by_stage["BUILDING_DAMAGE"]["blocker_codes"] == ["model_unapproved"]

    # Cancel batch cleanly.
    cancelled = await db_client.post(
        batch_url + "/cancel",
        headers=_key(analyst),
        json={"generation": 1},
    )
    assert cancelled.status_code == 202, cancelled.text
    assert cancelled.json()["state"] == "CANCELLED"


async def test_ingest_batch_list_has_constant_query_count(
    db_client: httpx.AsyncClient, factory: Factory, owner: AsyncEngine
) -> None:
    agency = await factory.agency()
    incident = await factory.incident(lead_agency_id=agency)
    analyst = await signed_in(db_client, factory, agency_id=agency, role="ANALYST")
    async with owner.begin() as conn:
        await conn.execute(
            text("""
            INSERT INTO platform.ingest_batches (incident_id, owner_user_id, name)
            SELECT :incident, :owner, 'Batch ' || n FROM generate_series(1, 26) n
        """),
            {"incident": incident, "owner": analyst.user_id},
        )
    url = f"/api/v1/incidents/{incident}/ingest-batches"
    counts: list[int] = []
    for size in (1, 25):
        with count_queries() as queries:
            resp = await db_client.get(url, params={"limit": size}, headers=analyst.headers)
        assert resp.status_code == 200, resp.text
        assert len(resp.json()["items"]) == size
        counts.append(queries.total)
    assert 0 < counts[0] == counts[1] <= 6
    assert UUID(resp.json()["items"][0]["id"])
