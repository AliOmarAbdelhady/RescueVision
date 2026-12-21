"""Bulk ingest worker: file verification, ZIP expansion, DAG scheduler and step execution.

Covers docs/ingest-plan/09-roadmap.md steps 11–18:
- Verifies uploaded quarantine bytes (size, SHA-256, real MIME, dimensions/CRS, EXIF/GPS)
  outside DB transactions, with retry/backoff and cancel fencing.
- Verifies archive containers before safe ZIP extraction, isolating bad leaves.
- Automatically groups verified files and freezes preflight for any batch whose files are final,
  recording a visible FAILED PREFLIGHT step if preflight cannot finish.
- Schedules ready DAG steps into processing_jobs + ingest_step_jobs + platform.outbox
  atomically while preserving queue headroom for interactive jobs.
- Executes ORTHOMOSAIC / MESH_3D_TILES via jobs/products.py into raster_products +
  layer.available; keeps unapproved AI stages WAITING_MODEL and unimplemented approved
  stages WAITING_CAPABILITY without ever fabricating detections.
- Fences late completions against cancellation, current_job_id and lease loss.
"""

from __future__ import annotations

import asyncio
import json
from dataclasses import dataclass
from pathlib import Path
from tempfile import TemporaryDirectory
from typing import TYPE_CHECKING
from uuid import UUID, uuid4

import psycopg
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
MAX_BULK_QUEUED_JOBS = 3  # Leave at least 2 of the 5 global queue slots for interactive jobs.
MAX_VERIFY_ATTEMPTS = 5
_MODEL_STAGES = frozenset({"PERSON_DETECTION", "BUILDING_DAMAGE", "HAZARD_DETECTION"})
_TASK_FOR_STAGE = {
    "PERSON_DETECTION": "PERSON_DETECTION",
    "BUILDING_DAMAGE": "DAMAGE_CLASSIFICATION",
    "HAZARD_DETECTION": "HAZARD_SEGMENTATION",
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


async def _queue_deleted_keys(conn: Connection, keys: Sequence[str], reason: str) -> None:
    for key in keys:
        await conn.execute(
            """
            INSERT INTO platform.deleted_objects (key, reason)
            VALUES (%s, %s)
            ON CONFLICT (key) DO NOTHING
        """,
            (key, reason),
        )


async def _record_preflight_failure(
    conn: Connection, incident_id: UUID, batch_id: UUID, rev: int, reason_code: str
) -> None:
    step_row = await (
        await conn.execute(
            """
        INSERT INTO platform.ingest_steps (
            batch_id, incident_id, logical_key, stage, state,
            units_done, units_total, blocker_codes, reason_code
        ) VALUES (
            %s, %s, 'preflight', 'PREFLIGHT', 'FAILED',
            0, 0, '{}', %s
        )
        ON CONFLICT (batch_id, logical_key) DO UPDATE
           SET state = 'FAILED',
               reason_code = EXCLUDED.reason_code,
               current_job_id = NULL,
               updated_at = now()
        RETURNING id, attempt
    """,
            (batch_id, incident_id, reason_code),
        )
    ).fetchone()
    new_rev = rev + 1
    await conn.execute(
        """
        UPDATE platform.ingest_batches
           SET state = 'FAILED', revision = %s, updated_at = now()
         WHERE id = %s
    """,
        (new_rev, batch_id),
    )
    if step_row is not None:
        await _append_worker_event(
            conn,
            incident_id,
            "ingest.step.changed",
            {
                "batch_id": str(batch_id),
                "step_id": str(step_row[0]),
                "attempt": int(step_row[1]),
                "units_done": 0,
                "units_total": 0,
                "state": "FAILED",
                "reason_code": reason_code,
            },
        )
    await _append_worker_event(
        conn,
        incident_id,
        "ingest.batch.changed",
        {
            "batch_id": str(batch_id),
            "revision": new_rev,
            "state": "FAILED",
            "counts": {"total_files": 0},
        },
    )


async def _maybe_auto_preflight(conn: Connection, incident_id: UUID, batch_id: UUID) -> bool:
    """Group verified files and auto-freeze batch to READY once all files are final."""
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
    rev = int(row[1])
    files = await (
        await conn.execute(
            """
        SELECT id, sha256, media_kind, product_target, state, skip_reason,
               altitude_m, metadata, lat, lon
          FROM platform.ingest_files
         WHERE batch_id = %s
    """,
            (batch_id,),
        )
    ).fetchall()
    if not files or any(f[4] in ("DECLARED", "UPLOADING", "UPLOADED") for f in files):
        return False
    try:
        plan_inputs: list[pipe.PlanInput] = []
        groupables: list[inspect.GroupableFile] = []
        for f in files:
            meta = f[7] if isinstance(f[7], dict) else {}
            captured_at = str(meta["captured_at"]) if meta.get("captured_at") else None
            camera_model = str(meta["camera_model"]) if meta.get("camera_model") else None
            plan_inputs.append(
                pipe.PlanInput(
                    file_id=str(f[0]),
                    sha256=str(f[1]),
                    media_kind=f[2],
                    product_target=f[3],
                    state=f[4],
                    skip_reason=f[5],
                    altitude_m=float(f[6]) if f[6] is not None else None,
                    captured_at=captured_at,
                )
            )
            if f[4] == "VERIFIED":
                missing_gps = (
                    (f[8] is None or f[9] is None)
                    if f[2] == "PHOTO"
                    else bool(meta.get("missing_gps", False))
                )
                groupables.append(
                    inspect.GroupableFile(
                        file_id=str(f[0]),
                        sha256=str(f[1]),
                        media_kind=f[2],
                        camera_model=camera_model,
                        captured_at=captured_at,
                        missing_gps=missing_gps,
                        conflicting_thermal=bool(meta.get("conflicting_thermal", False)),
                    )
                )
        digest = pipe.compute_plan_digest(plan_inputs)
        groups_json = json.dumps(inspect.serialize_groups(inspect.group_verified_files(groupables)))
    except Exception:
        log.exception("ingest_preflight_failed", batch_id=str(batch_id))
        await _record_preflight_failure(conn, incident_id, batch_id, rev, "preflight_failed")
        return True

    new_rev = rev + 1
    await conn.execute(
        """
        UPDATE platform.ingest_batches
           SET state = 'READY', plan_digest = %s, groups = %s::jsonb,
               revision = %s, updated_at = now()
         WHERE id = %s
    """,
        (digest, groups_json, new_rev, batch_id),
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


async def advance_ready_batches(conn: Connection) -> int:
    """Auto-preflight any UPLOADING batch whose files have all reached a final state."""
    advanced = 0
    rows = await (
        await conn.execute("""
        SELECT b.id, b.incident_id
          FROM platform.ingest_batches b
         WHERE b.state = 'UPLOADING'
           AND EXISTS (SELECT 1 FROM platform.ingest_files f WHERE f.batch_id = b.id)
           AND NOT EXISTS (
               SELECT 1 FROM platform.ingest_files f
                WHERE f.batch_id = b.id AND f.state IN ('DECLARED', 'UPLOADING', 'UPLOADED')
           )
         ORDER BY b.updated_at, b.id
         LIMIT 16
    """)
    ).fetchall()
    for batch_id, incident_id in rows:
        async with conn.transaction():
            if await _maybe_auto_preflight(conn, incident_id, batch_id):
                advanced += 1
    return advanced


@dataclass(frozen=True, slots=True)
class _ClaimedFile:
    file_id: UUID
    batch_id: UUID
    incident_id: UUID
    quarantine_key: str
    size_bytes: int
    sha256: str
    mime_type: str | None
    media_kind: m.IngestMediaKind
    product_target: m.ProductTarget | None
    verify_attempts: int


@dataclass(frozen=True, slots=True)
class _PromotedLeaf:
    leaf_id: UUID
    idx: int
    relative_path: str
    promoted_key: str | None
    state: m.FileState
    skip_reason: m.SkipReason | None
    inspected: inspect.InspectedFile | None


@dataclass(frozen=True, slots=True)
class _VerifyOutcome:
    rejected_reason: m.SkipReason | None = None
    promoted_key: str | None = None
    inspected: inspect.InspectedFile | None = None
    archive_leaves: tuple[_PromotedLeaf, ...] = ()
    uploaded_keys: tuple[str, ...] = ()


async def _claim_file_for_verify(conn: Connection) -> _ClaimedFile | None:
    async with conn.transaction():
        row = await (
            await conn.execute("""
            SELECT f.id, f.batch_id, f.incident_id, f.quarantine_key, f.size_bytes,
                   f.sha256, f.mime_type, f.media_kind, f.product_target, f.verify_attempts
              FROM platform.ingest_files f
              JOIN platform.ingest_batches b ON b.id = f.batch_id
             WHERE f.state = 'UPLOADED'
               AND b.state <> 'CANCELLED'
               AND f.verify_after <= now()
             ORDER BY f.verify_after, f.updated_at, f.id
             LIMIT 1 FOR UPDATE OF f SKIP LOCKED
        """)
        ).fetchone()
        if row is None:
            return None
        # Short in-flight lease so another worker does not download the same object concurrently.
        await conn.execute(
            """
            UPDATE platform.ingest_files
               SET verify_after = now() + interval '5 minutes'
             WHERE id = %s
        """,
            (row[0],),
        )
        return _ClaimedFile(
            file_id=row[0],
            batch_id=row[1],
            incident_id=row[2],
            quarantine_key=str(row[3]),
            size_bytes=int(row[4]),
            sha256=str(row[5]),
            mime_type=str(row[6]) if row[6] else None,
            media_kind=row[7],
            product_target=row[8],
            verify_attempts=int(row[9]),
        )


async def _record_verify_retry(
    conn: Connection, claimed: _ClaimedFile, uploaded_keys: Sequence[str]
) -> None:
    next_attempts = claimed.verify_attempts + 1
    async with conn.transaction():
        if uploaded_keys:
            await _queue_deleted_keys(conn, uploaded_keys, "ingest_retry_cleanup")
        state_row = await (
            await conn.execute(
                """
            SELECT b.state, f.state
              FROM platform.ingest_batches b
              JOIN platform.ingest_files f ON f.batch_id = b.id
             WHERE b.id = %s AND f.id = %s FOR UPDATE
        """,
                (claimed.batch_id, claimed.file_id),
            )
        ).fetchone()
        if state_row is None or state_row[0] == "CANCELLED" or state_row[1] != "UPLOADED":
            return
        if next_attempts >= MAX_VERIFY_ATTEMPTS:
            await conn.execute(
                """
                UPDATE platform.ingest_files
                   SET state = 'REJECTED',
                       skip_reason = 'corrupt_media',
                       verify_attempts = %s,
                       updated_at = now()
                 WHERE id = %s
            """,
                (next_attempts, claimed.file_id),
            )
            await _queue_deleted_keys(conn, (claimed.quarantine_key,), "ingest_rejected")
            await _maybe_auto_preflight(conn, claimed.incident_id, claimed.batch_id)
        else:
            backoff_s = min(300, 10 * (2 ** (next_attempts - 1)))
            await conn.execute(
                """
                UPDATE platform.ingest_files
                   SET verify_attempts = %s,
                       verify_after = now() + make_interval(secs => %s),
                       updated_at = now()
                 WHERE id = %s
            """,
                (next_attempts, backoff_s, claimed.file_id),
            )


def _inspect_and_upload_off_db(
    storage: Quarantine,
    claimed: _ClaimedFile,
    local_path: Path,
    work_dir: Path,
    uploaded_keys: list[str],
) -> _VerifyOutcome:
    """Run byte verification, ZIP extraction and S3 promotion with no DB transaction open."""
    if claimed.media_kind == "ARCHIVE":
        inspect.verify_archive_container(local_path, claimed.size_bytes, claimed.sha256)
        members = inspect.extract_zip_safely(
            local_path,
            work_dir,
            max_expanded_bytes=PROVISIONAL_MAX_EXPANDED_BYTES,
        )
        leaves: list[_PromotedLeaf] = []
        for idx, member in enumerate(members):
            leaf_id = uuid4()
            if member.state == "VERIFIED" and member.local_path and member.inspected:
                promoted_key = f"incidents/{claimed.incident_id}/media/{leaf_id}"
                _promote_object(
                    storage, member.local_path, promoted_key, member.inspected.real_mime
                )
                uploaded_keys.append(promoted_key)
                leaves.append(
                    _PromotedLeaf(
                        leaf_id=leaf_id,
                        idx=idx,
                        relative_path=member.relative_path[:512],
                        promoted_key=promoted_key,
                        state="VERIFIED",
                        skip_reason=None,
                        inspected=member.inspected,
                    )
                )
            else:
                leaves.append(
                    _PromotedLeaf(
                        leaf_id=leaf_id,
                        idx=idx,
                        relative_path=member.relative_path[:512],
                        promoted_key=None,
                        state=member.state,
                        skip_reason=member.skip_reason,
                        inspected=None,
                    )
                )
        return _VerifyOutcome(
            archive_leaves=tuple(leaves),
            uploaded_keys=tuple(uploaded_keys),
        )

    inspected = inspect.verify_ingest_file(
        local_path,
        inspect.VerifySpec(
            declared_size=claimed.size_bytes,
            expected_sha256=claimed.sha256,
            declared_mime=claimed.mime_type,
            media_kind=claimed.media_kind,
            product_target=claimed.product_target,
        ),
    )
    promoted_key = f"incidents/{claimed.incident_id}/media/{claimed.file_id}"
    _promote_object(storage, local_path, promoted_key, inspected.real_mime)
    uploaded_keys.append(promoted_key)
    return _VerifyOutcome(
        promoted_key=promoted_key,
        inspected=inspected,
        uploaded_keys=tuple(uploaded_keys),
    )


async def _commit_verify_outcome(
    conn: Connection, claimed: _ClaimedFile, outcome: _VerifyOutcome
) -> None:
    """Re-check batch & file state inside final transaction; clean up if cancelled meanwhile."""
    async with conn.transaction():
        state_row = await (
            await conn.execute(
                """
            SELECT b.state, f.state
              FROM platform.ingest_batches b
              JOIN platform.ingest_files f ON f.batch_id = b.id
             WHERE b.id = %s AND f.id = %s FOR UPDATE
        """,
                (claimed.batch_id, claimed.file_id),
            )
        ).fetchone()
        if state_row is None or state_row[0] == "CANCELLED" or state_row[1] != "UPLOADED":
            # A second verifier may have completed after our five-minute lease.
            # Both attempts use the same destination for a single file.
            if state_row is not None and state_row[1] == "VERIFIED" and outcome.promoted_key:
                return
            if outcome.uploaded_keys:
                await _queue_deleted_keys(conn, outcome.uploaded_keys, "batch_cancelled")
            return

        if outcome.rejected_reason is not None:
            await conn.execute(
                """
                UPDATE platform.ingest_files
                   SET state = 'REJECTED', skip_reason = %s, updated_at = now()
                 WHERE id = %s
            """,
                (outcome.rejected_reason, claimed.file_id),
            )
            await _queue_deleted_keys(conn, (claimed.quarantine_key,), "ingest_rejected")
            if outcome.uploaded_keys:
                await _queue_deleted_keys(conn, outcome.uploaded_keys, "ingest_rejected")
        elif claimed.media_kind == "ARCHIVE":
            for leaf in outcome.archive_leaves:
                if leaf.state == "VERIFIED" and leaf.promoted_key and leaf.inspected:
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
                            leaf.leaf_id,
                            claimed.batch_id,
                            claimed.incident_id,
                            f"zip:{claimed.file_id}:{leaf.idx}",
                            leaf.relative_path,
                            leaf.promoted_key,
                            leaf.inspected.size_bytes,
                            leaf.inspected.sha256,
                            leaf.inspected.real_mime,
                            leaf.inspected.media_kind,
                            json.dumps(leaf.inspected.metadata),
                            leaf.inspected.lat,
                            leaf.inspected.lon,
                            leaf.inspected.altitude_m,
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
                            leaf.leaf_id,
                            claimed.batch_id,
                            claimed.incident_id,
                            f"zip:{claimed.file_id}:{leaf.idx}",
                            leaf.relative_path,
                            f"quarantine/rejected/{leaf.leaf_id}",
                            leaf.state,
                            leaf.skip_reason,
                        ),
                    )
            await conn.execute(
                """
                UPDATE platform.ingest_files
                   SET state = 'VERIFIED', updated_at = now()
                 WHERE id = %s
            """,
                (claimed.file_id,),
            )
            await _queue_deleted_keys(conn, (claimed.quarantine_key,), "ingest_promoted")
        elif outcome.inspected is not None and outcome.promoted_key is not None:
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
                    outcome.promoted_key,
                    outcome.inspected.real_mime,
                    outcome.inspected.media_kind,
                    json.dumps(outcome.inspected.metadata),
                    outcome.inspected.lat,
                    outcome.inspected.lon,
                    outcome.inspected.altitude_m,
                    claimed.file_id,
                ),
            )
            await _queue_deleted_keys(conn, (claimed.quarantine_key,), "ingest_promoted")

        await _maybe_auto_preflight(conn, claimed.incident_id, claimed.batch_id)


async def verify_one_file(conn: Connection, storage: Quarantine) -> bool:
    """Verify one UPLOADED ingest file against real storage bytes (B7, steps 11–13)."""
    claimed = await _claim_file_for_verify(conn)
    if claimed is None:
        return False

    with TemporaryDirectory() as tmp:
        work_dir = Path(tmp)
        local_path = work_dir / "payload"
        uploaded_keys: list[str] = []
        try:
            await asyncio.to_thread(_download_object, storage, claimed.quarantine_key, local_path)
            outcome = await asyncio.to_thread(
                _inspect_and_upload_off_db, storage, claimed, local_path, work_dir, uploaded_keys
            )
        except RejectedFileError as exc:
            outcome = _VerifyOutcome(
                rejected_reason=inspect.map_skip_reason(str(exc)),
                uploaded_keys=tuple(uploaded_keys),
            )
        except (ClientError, BotoCoreError, OSError):
            log.warning(
                "ingest_storage_retry",
                file_id=str(claimed.file_id),
                attempt=claimed.verify_attempts + 1,
            )
            await _record_verify_retry(conn, claimed, uploaded_keys)
            return True
        except Exception:
            log.exception("ingest_file_verify_unexpected_error", file_id=str(claimed.file_id))
            outcome = _VerifyOutcome(
                rejected_reason="corrupt_media", uploaded_keys=tuple(uploaded_keys)
            )

    await _commit_verify_outcome(conn, claimed, outcome)
    return True


async def schedule_pending_steps(conn: Connection) -> int:
    """Create processing_jobs + ingest_step_jobs + outbox atomically within queue headroom."""
    async with conn.transaction():
        # Serialize the count with guard_job_capacity, including interactive inserts.
        # Each subsequent statement sees committed work after the lock wait.
        await conn.execute("SELECT pg_advisory_xact_lock(1247457911, 41)")
        return await _schedule_locked(conn)


async def _schedule_locked(conn: Connection) -> int:
    queued_row = await (
        await conn.execute(
            "SELECT count(*)::int FROM public.processing_jobs WHERE status = 'QUEUED'"
        )
    ).fetchone()
    queued_now = int(queued_row[0]) if queued_row else 0
    slots = max(0, MAX_BULK_QUEUED_JOBS - queued_now)
    if slots == 0:
        return 0

    candidates = await (
        await conn.execute(
            """
        SELECT s.id, s.batch_id, s.incident_id, s.stage, s.attempt,
               s.units_total, b.owner_user_id
          FROM platform.ingest_steps s
          JOIN platform.ingest_batches b ON b.id = s.batch_id
         WHERE s.state = 'PENDING'
           AND s.current_job_id IS NULL
           AND b.state = 'RUNNING'
           AND NOT EXISTS (
               SELECT 1 FROM platform.ingest_steps dep
                WHERE dep.id = ANY(s.depends_on) AND dep.state <> 'SUCCEEDED'
           )
         ORDER BY s.created_at, s.id
         LIMIT %s
    """,
            (slots,),
        )
    ).fetchall()

    scheduled = 0
    for step_id, batch_id, incident_id, stage, attempt, units_total, owner_id in candidates:
        job_type = "REGISTER_RASTER" if stage in ("ORTHOMOSAIC", "MESH_3D_TILES") else "ANALYZE"
        job_id = uuid4()
        correlation = uuid4()
        payload = {
            "ingest_batch_id": str(batch_id),
            "ingest_step_id": str(step_id),
            "stage": str(stage),
            "attempt": int(attempt),
        }
        try:
            async with conn.transaction():
                locked = await (
                    await conn.execute(
                        """
                    SELECT s.state, s.current_job_id, b.state
                      FROM platform.ingest_steps s
                      JOIN platform.ingest_batches b ON b.id = s.batch_id
                     WHERE s.id = %s AND s.attempt = %s FOR UPDATE OF s, b SKIP LOCKED
                """,
                        (step_id, attempt),
                    )
                ).fetchone()
                if (
                    locked is None
                    or locked[0] != "PENDING"
                    or locked[1] is not None
                    or locked[2] != "RUNNING"
                ):
                    continue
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
                    INSERT INTO platform.ingest_step_jobs (step_id, attempt, job_id)
                    VALUES (%s, %s, %s)
                """,
                    (step_id, int(attempt), job_id),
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
                       SET state = 'RUNNING', current_job_id = %s, updated_at = now()
                     WHERE id = %s
                """,
                    (job_id, step_id),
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
        except psycopg.Error as exc:
            if exc.sqlstate == "RV503":
                log.info("ingest_queue_full", scheduled=scheduled)
                break
            if exc.sqlstate == "23505":
                log.warning("ingest_step_job_duplicate", step_id=str(step_id), attempt=int(attempt))
                continue
            raise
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


async def _ensure_batch_session(
    conn: Connection, batch_id: UUID, incident_id: UUID, owner_user_id: UUID
) -> UUID:
    row = await (
        await conn.execute(
            "SELECT session_id FROM platform.ingest_batches WHERE id = %s FOR UPDATE",
            (batch_id,),
        )
    ).fetchone()
    if row is not None and row[0] is not None:
        return UUID(str(row[0]))
    created = await (
        await conn.execute(
            """
        INSERT INTO public.capture_sessions (
            incident_id, source_type, phase, provider, uploaded_by, status
        ) VALUES (%s, 'DRONE', 'POST_EVENT', 'Bulk Ingest', %s, 'READY')
        RETURNING id
    """,
            (incident_id, owner_user_id),
        )
    ).fetchone()
    if created is None:
        raise products.InvalidProductError
    session_id = UUID(str(created[0]))
    await conn.execute(
        "UPDATE platform.ingest_batches SET session_id = %s WHERE id = %s",
        (session_id, batch_id),
    )
    return session_id


@dataclass(frozen=True, slots=True)
class _ModelStepCtx:
    batch_id: UUID
    step_id: UUID
    stage: str
    attempt: int
    unit_count: int


async def _lock_current_step(
    conn: Connection, job: Job, batch_id: UUID, step_id: UUID, attempt: int
) -> bool:
    """Serialize publication with cancel and lease replacement after off-DB work."""
    row = await (
        await conn.execute(
            """
            SELECT 1
              FROM platform.ingest_batches b
              JOIN platform.ingest_steps s ON s.batch_id = b.id
              JOIN public.processing_jobs j ON j.id = %s
             WHERE b.id = %s AND b.state <> 'CANCELLED'
               AND s.id = %s AND s.state = 'RUNNING'
               AND s.current_job_id = j.id AND s.attempt = %s
               AND j.lease_token = %s AND j.status = 'RUNNING'
               AND j.lease_expires_at > clock_timestamp()
             FOR UPDATE OF b, s, j
            """,
            (job.id, batch_id, step_id, attempt, job.token),
        )
    ).fetchone()
    return row is not None


async def _handle_model_stage(conn: Connection, job: Job, ctx: _ModelStepCtx) -> None:
    task_name = _TASK_FOR_STAGE[ctx.stage]
    async with conn.transaction():
        if not await _lock_current_step(conn, job, ctx.batch_id, ctx.step_id, ctx.attempt):
            return
        approved = await (
            await conn.execute(
                """
            SELECT 1 FROM public.ai_models
             WHERE task = %s::model_task AND is_active = true
             LIMIT 1
        """,
                (task_name,),
            )
        ).fetchone()
        if approved is None:
            next_state: m.StepState = "WAITING_MODEL"
            reason = "model_unapproved"
        else:
            next_state = "WAITING_CAPABILITY"
            reason = "capability_disabled"
        await conn.execute(
            """
            UPDATE platform.ingest_steps
               SET state = %s,
                   blocker_codes = ARRAY[%s],
                   reason_code = %s,
                   current_job_id = NULL,
                   updated_at = now()
             WHERE id = %s AND current_job_id = %s AND state = 'RUNNING'
        """,
            (next_state, reason, reason, ctx.step_id, job.id),
        )
        await _append_worker_event(
            conn,
            job.incident,
            "ingest.step.changed",
            {
                "batch_id": str(ctx.batch_id),
                "step_id": str(ctx.step_id),
                "attempt": ctx.attempt,
                "units_done": 0,
                "units_total": ctx.unit_count,
                "state": next_state,
                "reason_code": reason,
            },
        )
        await _sync_parent_state(conn, job.incident, ctx.batch_id)


async def execute_step(conn: Connection, storage: Quarantine, job: Job) -> None:
    """Execute one claimed ingest step with current_job_id, lease and cancel fencing."""
    batch_id = UUID(str(job.payload["ingest_batch_id"]))
    step_id = UUID(str(job.payload["ingest_step_id"]))
    stage = str(job.payload["stage"])
    payload_attempt = int(job.payload.get("attempt", 1))

    async with conn.transaction():
        fence = await (
            await conn.execute(
                """
            SELECT b.state, s.attempt, s.input_file_ids, b.owner_user_id
              FROM platform.ingest_batches b
              JOIN platform.ingest_steps s ON s.batch_id = b.id
              JOIN public.processing_jobs j ON j.id = %s
             WHERE b.id = %s AND s.id = %s
               AND s.state = 'RUNNING' AND s.current_job_id = j.id AND s.attempt = %s
               AND j.lease_token = %s AND j.status = 'RUNNING' AND j.lease_expires_at > now()
        """,
                (job.id, batch_id, step_id, payload_attempt, job.token),
            )
        ).fetchone()
        if fence is None or fence[0] == "CANCELLED":
            return  # Late or superseded completion fenced off cleanly.
        attempt = int(fence[1])
        file_ids: list[UUID] = list(fence[2] or [])
        owner_user_id = UUID(str(fence[3]))

    if stage in _MODEL_STAGES:
        await _handle_model_stage(
            conn,
            job,
            _ModelStepCtx(
                batch_id=batch_id,
                step_id=step_id,
                stage=stage,
                attempt=attempt,
                unit_count=len(file_ids),
            ),
        )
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
        verified_artifacts: list[
            tuple[UUID, str, str, int, tuple[float, float, float, float] | None]
        ] = []
        for fid, key, digest, size in file_rows:
            bounds = await asyncio.to_thread(
                products.check, storage, str(key), str(digest), mesh=mesh
            )
            verified_artifacts.append((UUID(str(fid)), str(key), str(digest), int(size), bounds))

        async with conn.transaction():
            if not await _lock_current_step(conn, job, batch_id, step_id, attempt):
                return
            session_id = await _ensure_batch_session(conn, batch_id, job.incident, owner_user_id)
            for fid, key, digest, size, bounds in verified_artifacts:
                raster_id = await products.register_ingest_product(
                    conn,
                    job,
                    products.IngestProductSpec(
                        product_id=fid,
                        session_id=session_id,
                        product_type=stage,
                        storage_key=key,
                        bounds=bounds,
                    ),
                )
                art_id = uuid4()
                inserted = await conn.execute(
                    """
                    INSERT INTO platform.ingest_artifacts (
                        id, batch_id, incident_id, step_id, kind,
                        layer_revision, storage_key, sha256, size_bytes, raster_product_id
                    ) VALUES (%s, %s, %s, %s, %s, 1, %s, %s, %s, %s)
                    ON CONFLICT (step_id, kind, storage_key) DO NOTHING
                """,
                    (art_id, batch_id, job.incident, step_id, stage, key, digest, size, raster_id),
                )
                if inserted.rowcount == 1:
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
                 WHERE id = %s AND current_job_id = %s AND state = 'RUNNING'
            """,
                (done, done, step_id, job.id),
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
    """Sync terminally FAILED processing_jobs back to ingest_steps; leave QUEUED jobs alone."""
    updated = 0
    async with conn.transaction():
        rows = await (
            await conn.execute("""
            SELECT s.id, s.batch_id, s.incident_id, s.attempt, s.units_total, j.error_code
              FROM platform.ingest_steps s
              JOIN public.processing_jobs j ON j.id = s.current_job_id
             WHERE s.state = 'RUNNING' AND j.status = 'FAILED'
             FOR UPDATE OF s SKIP LOCKED
        """)
        ).fetchall()
        for step_id, batch_id, incident_id, attempt, units_total, err_code in rows:
            await conn.execute(
                """
                UPDATE platform.ingest_steps
                   SET state = 'FAILED',
                       reason_code = %s,
                       current_job_id = NULL,
                       updated_at = now()
                 WHERE id = %s
            """,
                (err_code, step_id),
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
                    "state": "FAILED",
                    "reason_code": err_code,
                },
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
                SELECT f.quarantine_key, 'batch_expired', f.s3_upload_id
                  FROM platform.ingest_files f
                 WHERE f.batch_id = %s
                   AND NOT EXISTS (
                       SELECT 1
                         FROM platform.ingest_artifacts a
                         JOIN platform.ingest_steps s ON s.id = a.step_id
                        WHERE a.batch_id = %s
                          AND s.state = 'SUCCEEDED'
                          AND a.storage_key = f.quarantine_key
                   )
                ON CONFLICT (key) DO NOTHING
            """,
                (batch_id, batch_id),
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


async def process_once(conn: Connection, storage: Quarantine) -> bool:
    """Run one complete pass of verification, auto-preflight, scheduling, reconcile and expiry."""
    did_work = False
    if await verify_one_file(conn, storage):
        did_work = True
    if await advance_ready_batches(conn):
        did_work = True
    if await schedule_pending_steps(conn):
        did_work = True
    if await reconcile_reclaimed_steps(conn):
        did_work = True
    if await expire_draft_batches(conn):
        did_work = True
    return did_work


async def process(pool: Pool, storage: Quarantine, stop: asyncio.Event) -> None:
    """Background loop for bulk ingest; transient/unexpected errors never kill the TaskGroup."""
    while not stop.is_set():
        try:
            async with pool.connection() as conn:
                did_work = await process_once(conn, storage)
        except (ClientError, BotoCoreError, OSError, psycopg.Error) as exc:
            log.warning("ingest_worker_loop_transient_error", error=type(exc).__name__)
            try:
                await asyncio.wait_for(stop.wait(), 3)
            except TimeoutError:
                continue
        except Exception:
            log.exception("ingest_worker_loop_unexpected_error")
            try:
                await asyncio.wait_for(stop.wait(), 3)
            except TimeoutError:
                continue
        else:
            if did_work:
                continue
            try:
                await asyncio.wait_for(stop.wait(), 1)
            except TimeoutError:
                continue
