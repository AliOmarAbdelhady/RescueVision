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
    upload_api: httpx.AsyncClient, factory: Factory
) -> None:
    agency = await factory.agency()
    incident = await factory.incident(lead_agency_id=agency)
    analyst = await signed_in(upload_api, factory, agency_id=agency, role="ANALYST")
    responder = await signed_in(upload_api, factory, agency_id=agency, role="FIELD_RESPONDER")
    base = f"/api/v1/incidents/{incident}/ingest-batches"

    # Responder lacks imagery.upload.
    assert (
        await upload_api.post(base, json={"name": "Flight 1"}, headers=_key(responder))
    ).status_code == 403

    # Create batch + idempotent replay.
    create_headers = _key(analyst)
    created = await upload_api.post(base, json={"name": "Flight 1"}, headers=create_headers)
    assert created.status_code == 201, created.text
    batch_id = created.json()["id"]
    assert (
        await upload_api.post(base, json={"name": "Flight 1"}, headers=create_headers)
    ).json() == created.json()

    # Declare files (including one duplicate and one unsupported file).
    batch_url = f"{base}/{batch_id}"
    sha_ortho = "a" * 64
    sha_photo = "b" * 64
    added = await upload_api.post(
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
    missing = await upload_api.post(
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
    unverified_pre = await upload_api.post(
        batch_url + "/preflight",
        headers=_key(analyst),
        json={"revision": added.json()["revision"]},
    )
    assert unverified_pre.status_code == 409, unverified_pre.text
    assert unverified_pre.json()["code"] == "batch_state_invalid"

    # GET proposals is empty while no model is approved and returns BatchSummary.generation.
    detail = (await upload_api.get(batch_url, headers=analyst.headers)).json()
    assert detail["generation"] == 1
    assert "by_media_kind" in detail["counts"]
    assert detail["counts"]["by_skip_reason"] == {"duplicate_file": 1}
    listed = await upload_api.get(base, headers=analyst.headers)
    assert listed.json()["items"][0]["counts"] == detail["counts"]
    proposals = await upload_api.get(batch_url + "/proposals", headers=analyst.headers)
    assert proposals.status_code == 200, proposals.text
    assert proposals.json()["items"] == []

    # Cancel batch cleanly using detail["generation"].
    cancelled = await upload_api.post(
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


async def test_step_pagination_and_cross_batch_file_correction_denied(
    db_client: httpx.AsyncClient, factory: Factory, owner: AsyncEngine
) -> None:
    agency = await factory.agency()
    incident = await factory.incident(lead_agency_id=agency)
    analyst = await signed_in(db_client, factory, agency_id=agency, role="ANALYST")
    base = f"/api/v1/incidents/{incident}/ingest-batches"

    b1 = (await db_client.post(base, json={"name": "Batch 1"}, headers=_key(analyst))).json()
    b2 = (await db_client.post(base, json={"name": "Batch 2"}, headers=_key(analyst))).json()
    added = await db_client.post(
        f"{base}/{b1['id']}/files",
        headers=_key(analyst),
        json={
            "revision": b1["revision"],
            "entries": [
                {
                    "client_id": "f1",
                    "relative_path": "a/img1.jpg",
                    "size_bytes": 512,
                    "sha256": "c" * 64,
                    "mime_type": "image/jpeg",
                },
                {
                    "client_id": "f2",
                    "relative_path": "a/img2.jpg",
                    "size_bytes": 512,
                    "sha256": "d" * 64,
                    "mime_type": "image/jpeg",
                },
            ],
        },
    )
    assert added.status_code == 201, added.text
    file1, file2 = added.json()["items"]

    # Cross-batch correction is refused with 404 file_not_found.
    cross = await db_client.patch(
        f"{base}/{b2['id']}/files/{file1['id']}",
        headers=_key(analyst),
        json={"revision": b2["revision"], "exclude": True, "reason": "Wrong batch"},
    )
    assert cross.status_code == 404, cross.text
    assert cross.json()["code"] == "file_not_found"

    # Sequential corrections chain using returned batch_revision.
    first_fix = await db_client.patch(
        f"{base}/{b1['id']}/files/{file1['id']}",
        headers=_key(analyst),
        json={"revision": added.json()["revision"], "exclude": True, "reason": "Blurry"},
    )
    assert first_fix.status_code == 200, first_fix.text
    next_rev = first_fix.json()["batch_revision"]
    second_fix = await db_client.patch(
        f"{base}/{b1['id']}/files/{file2['id']}",
        headers=_key(analyst),
        json={"revision": next_rev, "exclude": True, "reason": "Also blurry"},
    )
    assert second_fix.status_code == 200, second_fix.text
    assert second_fix.json()["batch_revision"] == next_rev + 1

    # Multi-page step listing uses created_at consistently (no skips or repeats).
    async with owner.begin() as conn:
        for i, stage in enumerate(
            ("VERIFY", "PREFLIGHT", "ORTHOMOSAIC", "BUILDING_DAMAGE", "HAZARD_DETECTION")
        ):
            await conn.execute(
                text("""
                INSERT INTO platform.ingest_steps(
                    batch_id,incident_id,logical_key,stage,state,created_at,updated_at
                ) VALUES (
                    :batch,:inc,:key,:stage,'PENDING',
                    now() - make_interval(mins => :c_off),
                    now() - make_interval(mins => :u_off)
                )
            """),
                {
                    "batch": UUID(b1["id"]),
                    "inc": incident,
                    "key": f"step_{i}",
                    "stage": stage,
                    "c_off": 10 - i,
                    "u_off": i,
                },
            )
    seen_ids: list[str] = []
    cursor: str | None = None
    while True:
        params: dict[str, str | int] = {"limit": 2}
        if cursor is not None:
            params["cursor"] = cursor
        page = await db_client.get(
            f"{base}/{b1['id']}/steps", params=params, headers=analyst.headers
        )
        assert page.status_code == 200, page.text
        seen_ids.extend(item["id"] for item in page.json()["items"])
        cursor = page.json()["next_cursor"]
        if cursor is None:
            break
    assert len(seen_ids) == 5
    assert len(set(seen_ids)) == 5


async def test_failed_preflight_retries_inline_and_never_enters_the_job_queue(
    db_client: httpx.AsyncClient, factory: Factory, owner: AsyncEngine
) -> None:
    agency = await factory.agency()
    incident = await factory.incident(lead_agency_id=agency)
    analyst = await signed_in(db_client, factory, agency_id=agency, role="ANALYST")
    base = f"/api/v1/incidents/{incident}/ingest-batches"
    created = await db_client.post(base, json={"name": "Retry"}, headers=_key(analyst))
    batch = UUID(created.json()["id"])
    async with owner.begin() as conn:
        step = await conn.scalar(
            text("""
            WITH failed AS (
                UPDATE platform.ingest_batches SET state='FAILED'
                 WHERE id=:id RETURNING id, incident_id
            )
            INSERT INTO platform.ingest_steps(
                batch_id,incident_id,logical_key,stage,state,reason_code
            )
            SELECT id,incident_id,'preflight','PREFLIGHT','FAILED','preflight_failed' FROM failed
            RETURNING id
            """),
            {"id": batch},
        )
    url = f"{base}/{batch}"
    rejected = await db_client.post(
        f"{url}/steps/{step}/retry", json={"attempt": 1}, headers=_key(analyst)
    )
    assert rejected.status_code == 409, rejected.text
    assert rejected.json()["code"] == "step_not_retryable"
    retry = await db_client.post(f"{url}/preflight", json={"revision": 1}, headers=_key(analyst))
    assert retry.status_code == 202, retry.text
    assert (await db_client.get(url, headers=analyst.headers)).json()["state"] == "READY"
    steps = (await db_client.get(f"{url}/steps", headers=analyst.headers)).json()["items"]
    assert len(steps) == 1
    assert steps[0]["state"] == "SUCCEEDED"
    assert steps[0]["reason_code"] is None
