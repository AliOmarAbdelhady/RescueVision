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

    # Complete without an uploaded object in S3 -> 409 upload_incomplete (B7).
    missing = await db_client.post(
        f"{batch_url}/files/{files[0]['id']}/complete",
        headers=_key(analyst),
        json={
            "upload_generation": files[0]["upload_generation"],
            "manifest_sha256": sha_ortho,
        },
    )
    assert missing.status_code == 409, missing.text
    assert missing.json()["code"] == "upload_incomplete"

    # Preflight refuses while files are unverified (DECLARED/UPLOADED).
    unverified_pre = await db_client.post(
        batch_url + "/preflight",
        headers=_key(analyst),
        json={"revision": added.json()["revision"]},
    )
    assert unverified_pre.status_code == 409, unverified_pre.text
    assert unverified_pre.json()["code"] == "batch_state_invalid"

    # GET proposals is empty while no model is approved and returns BatchSummary.generation.
    detail = (await db_client.get(batch_url, headers=analyst.headers)).json()
    assert detail["generation"] == 1
    assert "by_media_kind" in detail["counts"]
    assert detail["counts"]["by_skip_reason"] == {"duplicate_file": 1}
    proposals = await db_client.get(batch_url + "/proposals", headers=analyst.headers)
    assert proposals.status_code == 200, proposals.text
    assert proposals.json()["items"] == []

    # Cancel batch cleanly using detail["generation"].
    cancelled = await db_client.post(
        batch_url + "/cancel",
        headers=_key(analyst),
        json={"generation": detail["generation"]},
    )
    assert cancelled.status_code == 202, cancelled.text
    assert cancelled.json()["state"] == "CANCELLED"


async def test_rejected_proposal_never_affects_operations_and_resume_refuses_without_models(
    db_client: httpx.AsyncClient, factory: Factory, owner: AsyncEngine
) -> None:
    agency = await factory.agency()
    incident = await factory.incident(lead_agency_id=agency)
    analyst = await signed_in(db_client, factory, agency_id=agency, role="ANALYST")
    base = f"/api/v1/incidents/{incident}/ingest-batches"
    async with owner.begin() as conn:
        batch_id: UUID = (
            await conn.execute(
                text("""
                INSERT INTO platform.ingest_batches(incident_id,owner_user_id,name,state)
                VALUES (:inc,:owner,'Waiting Flight','WAITING') RETURNING id
            """),
                {"inc": incident, "owner": analyst.user_id},
            )
        ).scalar_one()
        step_id: UUID = (
            await conn.execute(
                text("""
                INSERT INTO platform.ingest_steps(
                    batch_id,incident_id,logical_key,stage,state,blocker_codes
                ) VALUES (
                    :batch,:inc,'damage','BUILDING_DAMAGE','WAITING_MODEL',
                    ARRAY['model_unapproved']
                ) RETURNING id
            """),
                {"batch": batch_id, "inc": incident},
            )
        ).scalar_one()
        prop_id: UUID = (
            await conn.execute(
                text("""
                INSERT INTO platform.ingest_proposals(
                    batch_id,incident_id,step_id,proposal_kind,payload
                ) VALUES (
                    :batch,:inc,:step,'HAZARD',
                    jsonb_build_object('confidence',0.72,'model_name','Test','model_version','1')
                ) RETURNING id
            """),
                {"batch": batch_id, "inc": incident, "step": step_id},
            )
        ).scalar_one()

    # Resume refuses with 409 batch_resume_blocked when no model is approved.
    blocked = await db_client.post(
        f"{base}/{batch_id}/resume", headers=_key(analyst), json={"revision": 1}
    )
    assert blocked.status_code == 409, blocked.text
    assert blocked.json()["code"] == "batch_resume_blocked"

    # Rejecting a proposal records REJECTED and touches zero operational tables (A6).
    rejected = await db_client.post(
        f"{base}/{batch_id}/proposals/{prop_id}/review",
        headers=_key(analyst),
        json={"version": 1, "decision": "REJECTED", "reason": "False positive shadow"},
    )
    assert rejected.status_code == 200, rejected.text
    assert rejected.json()["review_state"] == "REJECTED"
    async with owner.connect() as conn:
        hazards = await conn.scalar(
            text("SELECT count(*) FROM hazards WHERE incident_id=:id"), {"id": incident}
        )
        cases = await conn.scalar(
            text("SELECT count(*) FROM assistance_cases WHERE incident_id=:id"), {"id": incident}
        )
        assert hazards == 0
        assert cases == 0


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
