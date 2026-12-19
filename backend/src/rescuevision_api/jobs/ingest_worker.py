"""Bulk ingest worker: file verification, ZIP expansion, DAG scheduler and step execution.

Covers docs/ingest-plan/09-roadmap.md steps 11–18:
- Verifies uploaded quarantine bytes (size, SHA-256, real MIME, dimensions/CRS, EXIF/GPS).
- Extracts ZIP archives safely, isolating bad ordinary files while keeping clean siblings.
- Automatically freezes preflight when every declared file reaches a final state.
- Schedules ready DAG steps into processing_jobs + platform.outbox in one transaction.
- Executes ORTHOMOSAIC / MESH_3D_TILES via jobs/products.py; keeps AI steps WAITING_MODEL
  with no approved model and never fabricates detections.
- Fences late completions against cancellation and lease loss; reconciles reclaimed jobs;
  expires stale drafts and releases reserved bytes.
"""

from __future__ import annotations

import asyncio
import json
from dataclasses import dataclass
from pathlib import Path
from tempfile import TemporaryDirectory
from typing import TYPE_CHECKING
from uuid import UUID, uuid4

from botocore.exceptions import BotoCoreError, ClientError

from rescuevision_api.core.logging import get_logger
from rescuevision_api.imagery import ingest_models as m
from rescuevision_api.imagery import ingest_pipeline as pipe
from rescuevision_api.jobs import ingest_inspect as inspect
from rescuevision_api.jobs import products
from rescuevision_api.jobs.validation import RejectedFileError

if TYPE_CHECKING:
    from collections.abc import Sequence

    from rescuevision_api.core.storage import Quarantine
    from rescuevision_api.jobs.worker import Connection, Job, Pool

log = get_logger(__name__)
PROVISIONAL_MAX_EXPANDED_BYTES = 100 * 1024 * 1024 * 1024
_MODEL_STAGES = frozenset({"PERSON_DETECTION", "BUILDING_DAMAGE", "HAZARD_DETECTION"})
_TASK_FOR_STAGE = {
    "PERSON_DETECTION": "PERSON_DETECTION",
    "BUILDING_DAMAGE": "DAMAGE_CLASSIFICATION",
    "HAZARD_DETECTION": "HAZARD_DETECTION",
}


def compute_parent_state(step_states: Sequence[str], *, cancelled: bool = False) -> m.BatchState:
    """Compute parent batch state from its step states (plan 04 precedence)."""
    result: m.BatchState = "COMPLETED"
    if cancelled:
        result = "CANCELLED"
    elif any(s in ("PENDING", "RUNNING") for s in step_states):
        result = "RUNNING"
    elif any(s.startswith("WAITING_") for s in step_states):
        result = "WAITING"
    elif any(s == "FAILED" for s in step_states):
        result = "FAILED"
    return result


def _download_object(storage: Quarantine, key: str, dest: Path) -> None:
    body = storage.client.get_object(Bucket=storage.bucket, Key=key)["Body"]
    try:
        with dest.open("wb") as out:
            for chunk in body.iter_chunks(1024 * 1024):
                out.write(chunk)
    finally:
        body.close()


def _promote_object(storage: Quarantine, src: Path, dest_key: str, mime: str) -> None:
    with src.open("rb") as handle:
        storage.client.put_object(
            Bucket=storage.bucket,
            Key=dest_key,
            Body=handle,
            ContentType=mime,
        )


async def _append_worker_event(
    conn: Connection, incident_id: UUID, event_type: str, payload: dict[str, object]
) -> None:
    await conn.execute(
        """
        SELECT platform.append_event_worker(
            %s, %s, 1, '[{"all": true}]'::jsonb, %s::jsonb, %s, NULL
        )
    """,
        (incident_id, event_type, json.dumps(payload), uuid4()),
    )


async def _maybe_auto_preflight(conn: Connection, incident_id: UUID, batch_id: UUID) -> bool:
    """Auto-freeze batch to READY once every declared file reaches a final state."""
    row = await (
        await conn.execute(
            """
        SELECT state, revision FROM platform.ingest_batches
         WHERE id = %s AND state = 'UPLOADING' FOR UPDATE
    """,
            (batch_id,),
        )
    ).fetchone()
    if row is None:
        return False
    files = await (
        await conn.execute(
            """
        SELECT id, sha256, media_kind, product_target, state, skip_reason, altitude_m, metadata
          FROM platform.ingest_files
         WHERE batch_id = %s
    """,
            (batch_id,),
        )
    ).fetchall()
    if not files or any(f[4] in ("DECLARED", "UPLOADING", "UPLOADED") for f in files):
        return False
    plan_inputs = [
        pipe.PlanInput(
            file_id=str(f[0]),
            sha256=str(f[1]),
            media_kind=f[2],
            product_target=f[3],
            state=f[4],
            skip_reason=f[5],
            altitude_m=float(f[6]) if f[6] is not None else None,
            captured_at=(
                str(f[7].get("captured_at"))
                if isinstance(f[7], dict) and f[7].get("captured_at")
                else None
            ),
        )
        for f in files
    ]
    digest = pipe.compute_plan_digest(plan_inputs)
    new_rev = int(row[1]) + 1
    await conn.execute(
        """
        UPDATE platform.ingest_batches
           SET state = 'READY', plan_digest = %s, revision = %s, updated_at = now()
         WHERE id = %s
    """,
        (digest, new_rev, batch_id),
    )
    await _append_worker_event(
        conn,
        incident_id,
        "ingest.batch.changed",
        {
            "batch_id": str(batch_id),
            "revision": new_rev,
            "state": "READY",
            "counts": {"total_files": len(files)},
        },
    )
    return True


@dataclass(frozen=True, slots=True)
class _ArchiveTask:
    file_id: UUID
    batch_id: UUID
    incident_id: UUID
    quarantine_key: str
    local_zip: Path
    work_dir: Path


async def _finish_archive_file(conn: Connection, storage: Quarantine, task: _ArchiveTask) -> None:
    file_id = task.file_id
    batch_id = task.batch_id
    incident_id = task.incident_id
    quarantine_key = task.quarantine_key
    local_zip = task.local_zip
    work_dir = task.work_dir
    try:
        members = await asyncio.to_thread(
            inspect.extract_zip_safely,
            local_zip,
            work_dir,
            max_expanded_bytes=PROVISIONAL_MAX_EXPANDED_BYTES,
        )
    except RejectedFileError as exc:
        reason = inspect.map_skip_reason(str(exc))
        await conn.execute(
            """
            UPDATE platform.ingest_files
               SET state = 'REJECTED', skip_reason = %s, updated_at = now()
             WHERE id = %s
        """,
            (reason, file_id),
        )
        await conn.execute(
            """
            INSERT INTO platform.deleted_objects (key, reason) VALUES (%s, 'ingest_rejected')
            ON CONFLICT (key) DO NOTHING
        """,
            (quarantine_key,),
        )
        return

    for idx, member in enumerate(members):
        leaf_id = uuid4()
        promoted_key = f"incidents/{incident_id}/media/{leaf_id}"
        if member.state == "VERIFIED" and member.local_path and member.inspected:
            await asyncio.to_thread(
                _promote_object,
                storage,
                member.local_path,
                promoted_key,
                member.inspected.real_mime,
            )
            await conn.execute(
                """
                INSERT INTO platform.ingest_files (
                    id, batch_id, incident_id, client_id, relative_path, quarantine_key,
                    size_bytes, sha256, mime_type, media_kind, state, skip_reason,
                    metadata, lat, lon, altitude_m
                ) VALUES (
                    %s, %s, %s, %s, %s, %s,
                    %s, %s, %s, %s, 'VERIFIED', NULL,
                    %s::jsonb, %s, %s, %s
                )
            """,
                (
                    leaf_id,
                    batch_id,
                    incident_id,
                    f"zip:{file_id}:{idx}",
                    member.relative_path[:512],
                    promoted_key,
                    member.inspected.size_bytes,
                    member.inspected.sha256,
                    member.inspected.real_mime,
                    member.inspected.media_kind,
                    json.dumps(member.inspected.metadata),
                    member.inspected.lat,
                    member.inspected.lon,
                    member.inspected.altitude_m,
                ),
            )
        else:
            await conn.execute(
                """
                INSERT INTO platform.ingest_files (
                    id, batch_id, incident_id, client_id, relative_path, quarantine_key,
                    size_bytes, sha256, media_kind, state, skip_reason
                ) VALUES (
                    %s, %s, %s, %s, %s, %s,
                    1, repeat('0', 64), 'UNKNOWN', %s, %s
                )
            """,
                (
                    leaf_id,
                    batch_id,
                    incident_id,
                    f"zip:{file_id}:{idx}",
                    member.relative_path[:512],
                    f"quarantine/rejected/{leaf_id}",
                    member.state,
                    member.skip_reason,
                ),
            )
    await conn.execute(
        """
        UPDATE platform.ingest_files
           SET state = 'VERIFIED', updated_at = now()
         WHERE id = %s
    """,
        (file_id,),
    )
    await conn.execute(
        """
        INSERT INTO platform.deleted_objects (key, reason) VALUES (%s, 'ingest_promoted')
        ON CONFLICT (key) DO NOTHING
    """,
        (quarantine_key,),
    )


async def verify_one_file(conn: Connection, storage: Quarantine) -> bool:
    """Verify one UPLOADED ingest file against real storage bytes (B7, steps 11–13)."""
    async with conn.transaction():
        row = await (
            await conn.execute("""
            SELECT f.id, f.batch_id, f.incident_id, f.quarantine_key, f.size_bytes,
                   f.sha256, f.mime_type, f.media_kind, f.product_target
              FROM platform.ingest_files f
              JOIN platform.ingest_batches b ON b.id = f.batch_id
             WHERE f.state = 'UPLOADED' AND b.state <> 'CANCELLED'
             ORDER BY f.updated_at, f.id
             LIMIT 1 FOR UPDATE OF f SKIP LOCKED
        """)
        ).fetchone()
        if row is None:
            return False
        (
            file_id,
            batch_id,
            incident_id,
            quarantine_key,
            size_bytes,
            sha256,
            mime_type,
            media_kind,
            product_target,
        ) = row

    with TemporaryDirectory() as tmp:
        work_dir = Path(tmp)
        local_path = work_dir / "payload"
        try:
            await asyncio.to_thread(_download_object, storage, str(quarantine_key), local_path)
        except (ClientError, BotoCoreError, OSError):
            log.warning("ingest_download_failed", file_id=str(file_id))
            return False

        async with conn.transaction():
            if media_kind == "ARCHIVE":
                await _finish_archive_file(
                    conn,
                    storage,
                    _ArchiveTask(
                        file_id=file_id,
                        batch_id=batch_id,
                        incident_id=incident_id,
                        quarantine_key=str(quarantine_key),
                        local_zip=local_path,
                        work_dir=work_dir,
                    ),
                )
            else:
                try:
                    inspected = await asyncio.to_thread(
                        inspect.verify_ingest_file,
                        local_path,
                        inspect.VerifySpec(
                            declared_size=int(size_bytes),
                            expected_sha256=str(sha256),
                            declared_mime=str(mime_type) if mime_type else None,
                            media_kind=media_kind,
                            product_target=product_target,
                        ),
                    )
                except RejectedFileError as exc:
                    reason = inspect.map_skip_reason(str(exc))
                    await conn.execute(
                        """
                        UPDATE platform.ingest_files
                           SET state = 'REJECTED', skip_reason = %s, updated_at = now()
                         WHERE id = %s
                    """,
                        (reason, file_id),
                    )
                    await conn.execute(
                        """
                        INSERT INTO platform.deleted_objects (key, reason)
                        VALUES (%s, 'ingest_rejected')
                        ON CONFLICT (key) DO NOTHING
                    """,
                        (str(quarantine_key),),
                    )
                else:
                    promoted_key = f"incidents/{incident_id}/media/{file_id}"
                    await asyncio.to_thread(
                        _promote_object, storage, local_path, promoted_key, inspected.real_mime
                    )
                    await conn.execute(
                        """
                        UPDATE platform.ingest_files
                           SET state = 'VERIFIED',
                               quarantine_key = %s,
                               mime_type = %s,
                               media_kind = %s,
                               metadata = %s::jsonb,
                               lat = coalesce(lat, %s),
                               lon = coalesce(lon, %s),
                               altitude_m = coalesce(altitude_m, %s),
                               updated_at = now()
                         WHERE id = %s
                    """,
                        (
                            promoted_key,
                            inspected.real_mime,
                            inspected.media_kind,
                            json.dumps(inspected.metadata),
                            inspected.lat,
                            inspected.lon,
                            inspected.altitude_m,
                            file_id,
                        ),
                    )
                    await conn.execute(
                        """
                        INSERT INTO platform.deleted_objects (key, reason)
                        VALUES (%s, 'ingest_promoted')
                        ON CONFLICT (key) DO NOTHING
                    """,
                        (str(quarantine_key),),
                    )
            await _maybe_auto_preflight(conn, incident_id, batch_id)
    return True


async def schedule_pending_steps(conn: Connection) -> int:
    """Create processing_jobs + outbox rows atomically for ready DAG steps (step 15)."""
    scheduled = 0
    async with conn.transaction():
        rows = await (
            await conn.execute("""
            SELECT s.id, s.batch_id, s.incident_id, s.stage, s.attempt,
                   s.units_total, b.owner_user_id
              FROM platform.ingest_steps s
              JOIN platform.ingest_batches b ON b.id = s.batch_id
             WHERE s.state = 'PENDING'
               AND b.state = 'RUNNING'
               AND NOT EXISTS (
                   SELECT 1 FROM platform.ingest_steps dep
                    WHERE dep.id = ANY(s.depends_on) AND dep.state <> 'SUCCEEDED'
               )
             ORDER BY s.created_at, s.id
             LIMIT 16 FOR UPDATE OF s SKIP LOCKED
        """)
        ).fetchall()
        for step_id, batch_id, incident_id, stage, attempt, units_total, owner_id in rows:
            job_type = "REGISTER_RASTER" if stage in ("ORTHOMOSAIC", "MESH_3D_TILES") else "ANALYZE"
            job_id = uuid4()
            correlation = uuid4()
            payload = {
                "ingest_batch_id": str(batch_id),
                "ingest_step_id": str(step_id),
                "stage": str(stage),
                "attempt": int(attempt),
            }
            await conn.execute(
                """
                INSERT INTO public.processing_jobs (
                    id, incident_id, job_type, requested_by, payload, correlation_id
                ) VALUES (%s, %s, %s::job_type, %s, %s::jsonb, %s)
            """,
                (job_id, incident_id, job_type, owner_id, json.dumps(payload), correlation),
            )
            await conn.execute(
                """
                INSERT INTO platform.outbox (kind, payload)
                VALUES ('JOB', jsonb_build_object('job_id', %s::text))
            """,
                (job_id,),
            )
            await conn.execute(
                """
                UPDATE platform.ingest_steps
                   SET state = 'RUNNING', updated_at = now()
                 WHERE id = %s
            """,
                (step_id,),
            )
            await _append_worker_event(
                conn,
                incident_id,
                "ingest.step.changed",
                {
                    "batch_id": str(batch_id),
                    "step_id": str(step_id),
                    "attempt": int(attempt),
                    "units_done": 0,
                    "units_total": int(units_total),
                    "state": "RUNNING",
                    "reason_code": None,
                },
            )
            scheduled += 1
    return scheduled


async def _sync_parent_state(conn: Connection, incident_id: UUID, batch_id: UUID) -> m.BatchState:
    batch_row = await (
        await conn.execute(
            "SELECT state, revision FROM platform.ingest_batches WHERE id = %s FOR UPDATE",
            (batch_id,),
        )
    ).fetchone()
    if batch_row is None:
        return "CANCELLED"
    current_state, rev = str(batch_row[0]), int(batch_row[1])
    if current_state == "CANCELLED":
        return "CANCELLED"
    step_rows = await (
        await conn.execute(
            "SELECT state FROM platform.ingest_steps WHERE batch_id = %s", (batch_id,)
        )
    ).fetchall()
    next_state = compute_parent_state([str(r[0]) for r in step_rows])
    if next_state != current_state:
        new_rev = rev + 1
        await conn.execute(
            """
            UPDATE platform.ingest_batches
               SET state = %s, revision = %s, updated_at = now()
             WHERE id = %s
        """,
            (next_state, new_rev, batch_id),
        )
        await _append_worker_event(
            conn,
            incident_id,
            "ingest.batch.changed",
            {
                "batch_id": str(batch_id),
                "revision": new_rev,
                "state": next_state,
                "counts": {"total_steps": len(step_rows)},
            },
        )
    return next_state


async def execute_step(conn: Connection, storage: Quarantine, job: Job) -> None:
    """Execute one claimed ingest step with lease and cancellation fencing (steps 15–18)."""
    batch_id = UUID(str(job.payload["ingest_batch_id"]))
    step_id = UUID(str(job.payload["ingest_step_id"]))
    stage = str(job.payload["stage"])

    async with conn.transaction():
        fence = await (
            await conn.execute(
                """
            SELECT b.state, s.attempt, s.input_file_ids
              FROM platform.ingest_batches b
              JOIN platform.ingest_steps s ON s.batch_id = b.id
              JOIN public.processing_jobs j ON j.id = %s
             WHERE b.id = %s AND s.id = %s
               AND j.lease_token = %s AND j.status = 'RUNNING' AND j.lease_expires_at > now()
        """,
                (job.id, batch_id, step_id, job.token),
            )
        ).fetchone()
        if fence is None or fence[0] == "CANCELLED":
            return  # Late completion fenced off cleanly.
        attempt = int(fence[1])
        file_ids: list[UUID] = list(fence[2] or [])

    if stage in _MODEL_STAGES:
        task_name = _TASK_FOR_STAGE[stage]
        async with conn.transaction():
            approved = await (
                await conn.execute(
                    """
                SELECT 1 FROM public.ai_models
                 WHERE task = %s::ai_task AND is_active = true
                 LIMIT 1
            """,
                    (task_name,),
                )
            ).fetchone()
            if approved is None:
                await conn.execute(
                    """
                    UPDATE platform.ingest_steps
                       SET state = 'WAITING_MODEL',
                           blocker_codes = ARRAY['model_unapproved'],
                           reason_code = 'model_unapproved',
                           updated_at = now()
                     WHERE id = %s
                """,
                    (step_id,),
                )
                await _append_worker_event(
                    conn,
                    job.incident,
                    "ingest.step.changed",
                    {
                        "batch_id": str(batch_id),
                        "step_id": str(step_id),
                        "attempt": attempt,
                        "units_done": 0,
                        "units_total": len(file_ids),
                        "state": "WAITING_MODEL",
                        "reason_code": "model_unapproved",
                    },
                )
                await _sync_parent_state(conn, job.incident, batch_id)
                return

    if stage in ("ORTHOMOSAIC", "MESH_3D_TILES"):
        mesh = stage == "MESH_3D_TILES"
        async with conn.transaction():
            file_rows = await (
                await conn.execute(
                    """
                SELECT id, quarantine_key, sha256, size_bytes
                  FROM platform.ingest_files
                 WHERE id = ANY(%s) AND state = 'VERIFIED'
            """,
                    (file_ids,),
                )
            ).fetchall()
        verified_artifacts: list[tuple[UUID, str, str, int]] = []
        for fid, key, digest, size in file_rows:
            await asyncio.to_thread(products.check, storage, str(key), str(digest), mesh=mesh)
            verified_artifacts.append((fid, str(key), str(digest), int(size)))

        async with conn.transaction():
            # Re-check lease and cancellation fence before committing results!
            still_valid = await (
                await conn.execute(
                    """
                SELECT 1 FROM platform.ingest_batches b
                JOIN public.processing_jobs j ON j.id = %s
               WHERE b.id = %s AND b.state <> 'CANCELLED'
                 AND j.lease_token = %s AND j.status = 'RUNNING' AND j.lease_expires_at > now()
            """,
                    (job.id, batch_id, job.token),
                )
            ).fetchone()
            if still_valid is None:
                return
            for _fid, key, digest, size in verified_artifacts:
                art_id = uuid4()
                await conn.execute(
                    """
                    INSERT INTO platform.ingest_artifacts (
                        id, batch_id, incident_id, step_id, kind,
                        layer_revision, storage_key, sha256, size_bytes
                    ) VALUES (%s, %s, %s, %s, %s, 1, %s, %s, %s)
                """,
                    (art_id, batch_id, job.incident, step_id, stage, key, digest, size),
                )
                await _append_worker_event(
                    conn,
                    job.incident,
                    "ingest.artifact.ready",
                    {
                        "batch_id": str(batch_id),
                        "artifact_id": str(art_id),
                        "kind": stage,
                        "layer_revision": 1,
                    },
                )
            done = len(verified_artifacts)
            await conn.execute(
                """
                UPDATE platform.ingest_steps
                   SET state = 'SUCCEEDED', units_done = %s, units_total = %s,
                       reason_code = NULL, updated_at = now()
                 WHERE id = %s
            """,
                (done, done, step_id),
            )
            await _append_worker_event(
                conn,
                job.incident,
                "ingest.step.changed",
                {
                    "batch_id": str(batch_id),
                    "step_id": str(step_id),
                    "attempt": attempt,
                    "units_done": done,
                    "units_total": done,
                    "state": "SUCCEEDED",
                    "reason_code": None,
                },
            )
            await _sync_parent_state(conn, job.incident, batch_id)


async def reconcile_reclaimed_steps(conn: Connection) -> int:
    """Sync reclaimed or terminally failed processing_jobs back to ingest_steps (step 15)."""
    updated = 0
    async with conn.transaction():
        rows = await (
            await conn.execute("""
            SELECT s.id, s.batch_id, s.incident_id, j.status, j.error_code
              FROM platform.ingest_steps s
              JOIN public.processing_jobs j
                ON j.payload->>'ingest_step_id' = s.id::text
             WHERE s.state = 'RUNNING' AND j.status IN ('QUEUED', 'FAILED')
             FOR UPDATE OF s SKIP LOCKED
        """)
        ).fetchall()
        for step_id, batch_id, incident_id, job_status, err_code in rows:
            next_step = "PENDING" if job_status == "QUEUED" else "FAILED"
            await conn.execute(
                """
                UPDATE platform.ingest_steps
                   SET state = %s, reason_code = %s, updated_at = now()
                 WHERE id = %s
            """,
                (next_step, err_code if next_step == "FAILED" else None, step_id),
            )
            await _sync_parent_state(conn, incident_id, batch_id)
            updated += 1
    return updated


async def expire_draft_batches(conn: Connection) -> int:
    """Expire stale DRAFT/UPLOADING batches, queue object cleanup and release reserved bytes."""
    expired = 0
    async with conn.transaction():
        rows = await (
            await conn.execute("""
            SELECT id, incident_id, revision FROM platform.ingest_batches
             WHERE state IN ('DRAFT', 'UPLOADING') AND expires_at <= now()
             ORDER BY expires_at LIMIT 50 FOR UPDATE SKIP LOCKED
        """)
        ).fetchall()
        for batch_id, incident_id, rev in rows:
            await conn.execute(
                """
                INSERT INTO platform.deleted_objects (key, reason, s3_upload_id)
                SELECT quarantine_key, 'batch_expired', s3_upload_id
                  FROM platform.ingest_files
                 WHERE batch_id = %s
                ON CONFLICT (key) DO NOTHING
            """,
                (batch_id,),
            )
            await conn.execute(
                """
                UPDATE platform.ingest_batches
                   SET state = 'CANCELLED', declared_bytes = 0, uploaded_bytes = 0,
                       revision = revision + 1, updated_at = now()
                 WHERE id = %s
            """,
                (batch_id,),
            )
            await _append_worker_event(
                conn,
                incident_id,
                "ingest.batch.changed",
                {
                    "batch_id": str(batch_id),
                    "revision": int(rev) + 1,
                    "state": "CANCELLED",
                    "counts": {"total_files": 0},
                },
            )
            expired += 1
    return expired


async def process(pool: Pool, storage: Quarantine, stop: asyncio.Event) -> None:
    """Background loop for bulk ingest verification, scheduling and expiry."""
    while not stop.is_set():
        did_work = False
        async with pool.connection() as conn:
            if await verify_one_file(conn, storage):
                did_work = True
            if await schedule_pending_steps(conn):
                did_work = True
            await reconcile_reclaimed_steps(conn)
            await expire_draft_batches(conn)
        if did_work:
            continue
        try:
            await asyncio.wait_for(stop.wait(), 1)
        except TimeoutError:
            continue
