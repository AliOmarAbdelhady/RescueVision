"""Parameterised SQLAlchemy queries for bulk ingest batches; never commits (B1)."""

from __future__ import annotations

import json
from dataclasses import dataclass
from datetime import datetime
from typing import TYPE_CHECKING, cast
from uuid import UUID

from sqlalchemy import text

from rescuevision_api.imagery import ingest_models as m

if TYPE_CHECKING:
    from sqlalchemy.ext.asyncio import AsyncSession

    from rescuevision_api.core.pagination import Position
    from rescuevision_api.imagery.ingest_pipeline import PlannedStep


@dataclass(frozen=True, slots=True)
class BatchRow:
    id: UUID
    incident_id: UUID
    parent_id: UUID | None
    owner_user_id: UUID
    name: str
    revision: int
    generation: int
    state: m.BatchState
    plan_digest: str | None
    declared_bytes: int
    uploaded_bytes: int
    groups: list[dict[str, object]]
    created_at: datetime
    updated_at: datetime
    expires_at: datetime | None


@dataclass(frozen=True, slots=True)
class FileRow:
    id: UUID
    batch_id: UUID
    client_id: str
    relative_path: str
    quarantine_key: str
    size_bytes: int
    sha256: str
    mime_type: str | None
    media_kind: m.IngestMediaKind
    product_target: m.ProductTarget | None
    state: m.FileState
    skip_reason: m.SkipReason | None
    upload_generation: int
    s3_upload_id: str | None
    altitude_m: float | None
    metadata: dict[str, object]
    lat: float | None
    lon: float | None
    created_at: datetime


@dataclass(frozen=True, slots=True)
class ArtifactRow:
    id: UUID
    kind: m.ArtifactKind
    layer_revision: int
    step_id: UUID
    storage_key: str
    sha256: str
    size_bytes: int
    created_at: datetime


async def create_batch(session: AsyncSession, incident: UUID, owner: UUID, name: str) -> BatchRow:
    row = (
        await session.execute(
            text("""
            INSERT INTO platform.ingest_batches (incident_id, owner_user_id, name)
            VALUES (:incident, :owner, :name)
            RETURNING id, incident_id, parent_id, owner_user_id, name, revision, generation,
                      state, plan_digest, declared_bytes, uploaded_bytes, groups,
                      created_at, updated_at, expires_at
        """),
            {"incident": incident, "owner": owner, "name": name},
        )
    ).one()
    return BatchRow(*row)


_BATCH_SELECT = text("""
    SELECT id, incident_id, parent_id, owner_user_id, name, revision, generation,
           state, plan_digest, declared_bytes, uploaded_bytes, groups,
           created_at, updated_at, expires_at
      FROM platform.ingest_batches
     WHERE incident_id = :incident AND id = :batch
""")
_BATCH_LOCK = text("""
    SELECT id, incident_id, parent_id, owner_user_id, name, revision, generation,
           state, plan_digest, declared_bytes, uploaded_bytes, groups,
           created_at, updated_at, expires_at
      FROM platform.ingest_batches
     WHERE incident_id = :incident AND id = :batch
       FOR UPDATE
""")


async def get_batch(
    session: AsyncSession, incident: UUID, batch_id: UUID, *, lock: bool = False
) -> BatchRow | None:
    stmt = _BATCH_LOCK if lock else _BATCH_SELECT
    row = (await session.execute(stmt, {"incident": incident, "batch": batch_id})).one_or_none()
    return BatchRow(*row) if row else None


async def list_batches(
    session: AsyncSession, incident: UUID, query: m.BatchQuery, after: Position | None
) -> list[BatchRow]:
    rows = (
        await session.execute(
            text("""
            SELECT id, incident_id, parent_id, owner_user_id, name, revision, generation,
                   state, plan_digest, declared_bytes, uploaded_bytes, groups,
                   created_at, updated_at, expires_at
              FROM platform.ingest_batches
            WHERE incident_id = :incident
              AND (CAST(:state AS text) IS NULL OR state = CAST(:state AS text))
              AND (
                  CAST(:ts AS timestamptz) IS NULL
                  OR (created_at, id) < (CAST(:ts AS timestamptz), CAST(:after_id AS uuid))
              )
             ORDER BY created_at DESC, id DESC
             LIMIT :limit
        """),
            {
                "incident": incident,
                "state": query.state,
                "ts": after.sort_value if after else None,
                "after_id": after.last_id if after else None,
                "limit": query.limit + 1,
            },
        )
    ).all()
    return [BatchRow(*r) for r in rows]


async def update_batch_name(
    session: AsyncSession, batch_id: UUID, name: str, revision: int
) -> BatchRow | None:
    row = (
        await session.execute(
            text("""
            UPDATE platform.ingest_batches
               SET name = :name, revision = revision + 1, updated_at = now()
             WHERE id = :batch AND revision = :rev
            RETURNING id, incident_id, parent_id, owner_user_id, name, revision, generation,
                      state, plan_digest, declared_bytes, uploaded_bytes, groups,
                      created_at, updated_at, expires_at
        """),
            {"batch": batch_id, "name": name, "rev": revision},
        )
    ).one_or_none()
    return BatchRow(*row) if row else None


async def batch_counts(session: AsyncSession, batch_id: UUID) -> m.BatchCounts:
    file_row = (
        await session.execute(
            text("""
            SELECT count(*)::bigint AS total_files,
                   count(*) FILTER (WHERE state IN ('UPLOADED', 'VERIFIED'))::bigint AS uploaded,
                   count(*) FILTER (WHERE state = 'VERIFIED')::bigint AS verified,
                   count(*) FILTER (WHERE state IN ('SKIPPED', 'REJECTED'))::bigint AS skipped,
                   coalesce(sum(size_bytes), 0)::bigint AS declared_bytes,
                   coalesce(sum(size_bytes) FILTER (
                       WHERE state IN ('UPLOADED', 'VERIFIED')
                   ), 0)::bigint AS uploaded_bytes
              FROM platform.ingest_files
             WHERE batch_id = :batch
        """),
            {"batch": batch_id},
        )
    ).one()
    step_rows = (
        await session.execute(
            text("""
            SELECT stage, state, count(*)::bigint
              FROM platform.ingest_steps
             WHERE batch_id = :batch
             GROUP BY stage, state
        """),
            {"batch": batch_id},
        )
    ).all()
    by_stage: dict[str, int] = {}
    by_state: dict[str, int] = {}
    for stage, state, count in step_rows:
        by_stage[str(stage)] = by_stage.get(str(stage), 0) + int(count)
        by_state[str(state)] = by_state.get(str(state), 0) + int(count)
    media_rows = (
        await session.execute(
            text("""
            SELECT media_kind, skip_reason, count(*)::bigint
              FROM platform.ingest_files
             WHERE batch_id = :batch
             GROUP BY media_kind, skip_reason
        """),
            {"batch": batch_id},
        )
    ).all()
    by_media_kind: dict[str, int] = {}
    by_skip_reason: dict[str, int] = {}
    for mk, sr, count in media_rows:
        by_media_kind[str(mk)] = by_media_kind.get(str(mk), 0) + int(count)
        if sr is not None:
            by_skip_reason[str(sr)] = by_skip_reason.get(str(sr), 0) + int(count)
    return m.BatchCounts(
        total_files=int(file_row.total_files),
        uploaded_files=int(file_row.uploaded),
        verified_files=int(file_row.verified),
        skipped_files=int(file_row.skipped),
        declared_bytes=int(file_row.declared_bytes),
        uploaded_bytes=int(file_row.uploaded_bytes),
        by_stage=by_stage,
        by_state=by_state,
        by_media_kind=by_media_kind,
        by_skip_reason=by_skip_reason,
    )


async def batch_counts_many(
    session: AsyncSession, batch_ids: list[UUID]
) -> dict[UUID, m.BatchCounts]:
    if not batch_ids:
        return {}
    file_rows = (
        await session.execute(
            text("""
            SELECT batch_id,
                   count(*)::bigint AS total_files,
                   count(*) FILTER (WHERE state IN ('UPLOADED', 'VERIFIED'))::bigint AS uploaded,
                   count(*) FILTER (WHERE state = 'VERIFIED')::bigint AS verified,
                   count(*) FILTER (WHERE state IN ('SKIPPED', 'REJECTED'))::bigint AS skipped,
                   coalesce(sum(size_bytes), 0)::bigint AS declared_bytes,
                   coalesce(sum(size_bytes) FILTER (
                       WHERE state IN ('UPLOADED', 'VERIFIED')
                   ), 0)::bigint AS uploaded_bytes
              FROM platform.ingest_files
             WHERE batch_id = ANY(:ids)
             GROUP BY batch_id
        """),
            {"ids": batch_ids},
        )
    ).all()
    step_rows = (
        await session.execute(
            text("""
            SELECT batch_id, stage, state, count(*)::bigint
              FROM platform.ingest_steps
             WHERE batch_id = ANY(:ids)
             GROUP BY batch_id, stage, state
        """),
            {"ids": batch_ids},
        )
    ).all()
    files_by_id = {cast("UUID", r.batch_id): r for r in file_rows}
    stages_by_id: dict[UUID, dict[str, int]] = {}
    states_by_id: dict[UUID, dict[str, int]] = {}
    for bid, stage, state, count in step_rows:
        bid_u = cast("UUID", bid)
        stages_by_id.setdefault(bid_u, {})[str(stage)] = stages_by_id.get(bid_u, {}).get(
            str(stage), 0
        ) + int(count)
        states_by_id.setdefault(bid_u, {})[str(state)] = states_by_id.get(bid_u, {}).get(
            str(state), 0
        ) + int(count)
    media_rows = (
        await session.execute(
            text("""
            SELECT batch_id, media_kind, skip_reason, count(*)::bigint
              FROM platform.ingest_files
             WHERE batch_id = ANY(:ids)
             GROUP BY batch_id, media_kind, skip_reason
        """),
            {"ids": batch_ids},
        )
    ).all()
    media_by_id: dict[UUID, dict[str, int]] = {}
    skip_by_id: dict[UUID, dict[str, int]] = {}
    for bid, mk, sr, count in media_rows:
        bid_u = cast("UUID", bid)
        media_by_id.setdefault(bid_u, {})[str(mk)] = media_by_id.get(bid_u, {}).get(
            str(mk), 0
        ) + int(count)
        if sr is not None:
            skip_by_id.setdefault(bid_u, {})[str(sr)] = skip_by_id.get(bid_u, {}).get(
                str(sr), 0
            ) + int(count)
    result: dict[UUID, m.BatchCounts] = {}
    for bid in batch_ids:
        fr = files_by_id.get(bid)
        result[bid] = m.BatchCounts(
            total_files=int(fr.total_files) if fr else 0,
            uploaded_files=int(fr.uploaded) if fr else 0,
            verified_files=int(fr.verified) if fr else 0,
            skipped_files=int(fr.skipped) if fr else 0,
            declared_bytes=int(fr.declared_bytes) if fr else 0,
            uploaded_bytes=int(fr.uploaded_bytes) if fr else 0,
            by_stage=stages_by_id.get(bid, {}),
            by_state=states_by_id.get(bid, {}),
            by_media_kind=media_by_id.get(bid, {}),
            by_skip_reason=skip_by_id.get(bid, {}),
        )
    return result


async def existing_sha256s(session: AsyncSession, batch_id: UUID) -> set[str]:
    rows = await session.scalars(
        text("SELECT sha256 FROM platform.ingest_files WHERE batch_id = :batch"),
        {"batch": batch_id},
    )
    return set(rows.all())


@dataclass(frozen=True, slots=True)
class NewFile:
    incident: UUID
    batch_id: UUID
    entry: m.BatchFileInput
    quarantine_key: str
    media_kind: m.IngestMediaKind
    state: m.FileState
    skip_reason: m.SkipReason | None


async def insert_file(session: AsyncSession, item: NewFile) -> FileRow:
    row = (
        await session.execute(
            text("""
            INSERT INTO platform.ingest_files (
                batch_id, incident_id, client_id, relative_path, quarantine_key,
                size_bytes, sha256, mime_type, media_kind, product_target,
                state, skip_reason
            ) VALUES (
                :batch, :incident, :client_id, :path, :key,
                :size, :sha256, :mime, :kind, :target,
                :state, :skip_reason
            )
            ON CONFLICT (batch_id, client_id) DO UPDATE
               SET updated_at = platform.ingest_files.updated_at
            RETURNING id, batch_id, client_id, relative_path, quarantine_key,
                      size_bytes, sha256, mime_type, media_kind, product_target,
                      state, skip_reason, upload_generation, s3_upload_id,
                      altitude_m, metadata, lat, lon, created_at
        """),
            {
                "batch": item.batch_id,
                "incident": item.incident,
                "client_id": item.entry.client_id,
                "path": item.entry.relative_path,
                "key": item.quarantine_key,
                "size": item.entry.size_bytes,
                "sha256": item.entry.sha256,
                "mime": item.entry.mime_type,
                "kind": item.media_kind,
                "target": item.entry.product_target,
                "state": item.state,
                "skip_reason": item.skip_reason,
            },
        )
    ).one()
    return FileRow(*row)


async def bump_batch_files(
    session: AsyncSession, batch_id: UUID, added_bytes: int, new_state: m.BatchState
) -> int:
    rev = await session.scalar(
        text("""
        UPDATE platform.ingest_batches
           SET declared_bytes = declared_bytes + :added,
               state = :state,
               revision = revision + 1,
               updated_at = now()
         WHERE id = :batch
        RETURNING revision
    """),
        {"batch": batch_id, "added": added_bytes, "state": new_state},
    )
    return int(rev or 1)


async def list_files(
    session: AsyncSession, batch_id: UUID, query: m.BatchFileQuery, after: Position | None
) -> list[FileRow]:
    rows = (
        await session.execute(
            text("""
            SELECT id, batch_id, client_id, relative_path, quarantine_key,
                   size_bytes, sha256, mime_type, media_kind, product_target,
                   state, skip_reason, upload_generation, s3_upload_id,
                   altitude_m, metadata, lat, lon, created_at
              FROM platform.ingest_files
            WHERE batch_id = :batch
              AND (CAST(:state AS text) IS NULL OR state = CAST(:state AS text))
              AND (CAST(:skip AS text) IS NULL OR skip_reason = CAST(:skip AS text))
              AND (NOT :exc OR skip_reason IS NOT NULL OR state IN ('SKIPPED', 'REJECTED'))
              AND (
                  CAST(:ts AS timestamptz) IS NULL
                  OR (created_at, id) < (CAST(:ts AS timestamptz), CAST(:after_id AS uuid))
              )
             ORDER BY created_at DESC, id DESC
             LIMIT :limit
        """),
            {
                "batch": batch_id,
                "state": query.state,
                "skip": query.skip_reason,
                "exc": query.exceptions_only,
                "ts": after.sort_value if after else None,
                "after_id": after.last_id if after else None,
                "limit": query.limit + 1,
            },
        )
    ).all()
    return [FileRow(*r) for r in rows]


async def all_batch_files(session: AsyncSession, batch_id: UUID) -> list[FileRow]:
    rows = (
        await session.execute(
            text("""
            SELECT id, batch_id, client_id, relative_path, quarantine_key,
                   size_bytes, sha256, mime_type, media_kind, product_target,
                   state, skip_reason, upload_generation, s3_upload_id,
                   altitude_m, metadata, lat, lon, created_at
              FROM platform.ingest_files
             WHERE batch_id = :batch
             ORDER BY created_at, id
        """),
            {"batch": batch_id},
        )
    ).all()
    return [FileRow(*r) for r in rows]


_FILE_SELECT = text("""
    SELECT id, batch_id, client_id, relative_path, quarantine_key,
           size_bytes, sha256, mime_type, media_kind, product_target,
           state, skip_reason, upload_generation, s3_upload_id,
           altitude_m, metadata, lat, lon, created_at
      FROM platform.ingest_files
     WHERE batch_id = :batch AND id = :file
""")
_FILE_LOCK = text("""
    SELECT id, batch_id, client_id, relative_path, quarantine_key,
           size_bytes, sha256, mime_type, media_kind, product_target,
           state, skip_reason, upload_generation, s3_upload_id,
           altitude_m, metadata, lat, lon, created_at
      FROM platform.ingest_files
     WHERE batch_id = :batch AND id = :file
       FOR UPDATE
""")


async def get_file(
    session: AsyncSession, batch_id: UUID, file_id: UUID, *, lock: bool = False
) -> FileRow | None:
    stmt = _FILE_LOCK if lock else _FILE_SELECT
    row = (await session.execute(stmt, {"batch": batch_id, "file": file_id})).one_or_none()
    return FileRow(*row) if row else None


async def correct_file(
    session: AsyncSession, batch_id: UUID, file_id: UUID, body: m.BatchFileCorrection
) -> FileRow | None:
    row = (
        await session.execute(
            text("""
            UPDATE platform.ingest_files
               SET state = CASE WHEN :exclude IS TRUE THEN 'SKIPPED' ELSE state END,
                   skip_reason = CASE
                       WHEN :exclude IS TRUE THEN 'excluded_by_user' ELSE skip_reason
                   END,
                   lat = coalesce(:lat, lat),
                   lon = coalesce(:lon, lon),
                   altitude_m = coalesce(:alt, altitude_m),
                   updated_at = now()
             WHERE batch_id = :batch AND id = :file
            RETURNING id, batch_id, client_id, relative_path, quarantine_key,
                      size_bytes, sha256, mime_type, media_kind, product_target,
                      state, skip_reason, upload_generation, s3_upload_id,
                      altitude_m, metadata, lat, lon, created_at
        """),
            {
                "batch": batch_id,
                "file": file_id,
                "exclude": body.exclude,
                "lat": body.lat,
                "lon": body.lon,
                "alt": body.altitude_m,
            },
        )
    ).one_or_none()
    return FileRow(*row) if row else None


async def list_parts(
    session: AsyncSession, file_id: UUID, upload_generation: int
) -> list[m.ConfirmedPart]:
    rows = (
        await session.execute(
            text("""
            SELECT part_number, size_bytes, etag
              FROM platform.ingest_file_parts
             WHERE file_id = :file AND upload_generation = :gen
             ORDER BY part_number
        """),
            {"file": file_id, "gen": upload_generation},
        )
    ).all()
    return [
        m.ConfirmedPart(part_number=int(r.part_number), size_bytes=int(r.size_bytes), etag=r.etag)
        for r in rows
    ]


async def set_file_multipart(session: AsyncSession, file_id: UUID, upload_id: str) -> None:
    await session.execute(
        text("""
        UPDATE platform.ingest_files
           SET s3_upload_id = :uid, state = 'UPLOADING', updated_at = now()
         WHERE id = :file
    """),
        {"file": file_id, "uid": upload_id},
    )


async def sync_parts(
    session: AsyncSession,
    file_id: UUID,
    upload_generation: int,
    parts: list[tuple[int, int, str]],
) -> None:
    for number, size_bytes, etag in parts:
        await session.execute(
            text("""
            INSERT INTO platform.ingest_file_parts (
                file_id, upload_generation, part_number, size_bytes, etag
            ) VALUES (:file, :gen, :num, :size, :etag)
            ON CONFLICT (file_id, upload_generation, part_number) DO UPDATE
               SET size_bytes = EXCLUDED.size_bytes,
                   etag = EXCLUDED.etag,
                   confirmed_at = now()
        """),
            {
                "file": file_id,
                "gen": upload_generation,
                "num": number,
                "size": size_bytes,
                "etag": etag,
            },
        )


async def mark_file_uploaded(
    session: AsyncSession, file_id: UUID, batch_id: UUID, size_bytes: int
) -> None:
    """Move file to UPLOADED; only the worker may set VERIFIED after inspecting real bytes (B7)."""
    await session.execute(
        text("""
        UPDATE platform.ingest_files
           SET state = 'UPLOADED', updated_at = now()
         WHERE id = :file
    """),
        {"file": file_id},
    )
    await session.execute(
        text("""
        UPDATE platform.ingest_batches
           SET uploaded_bytes = uploaded_bytes + :size, updated_at = now()
         WHERE id = :batch
    """),
        {"batch": batch_id, "size": size_bytes},
    )


async def queue_batch_cleanup(
    session: AsyncSession, batch_id: UUID, reason: str
) -> list[tuple[str, str]]:
    """Queue non-output quarantine objects for deletion, keeping SUCCEEDED step outputs."""
    rows = (
        await session.execute(
            text("""
            SELECT f.quarantine_key, f.s3_upload_id
              FROM platform.ingest_files f
             WHERE f.batch_id = :batch
               AND NOT EXISTS (
                   SELECT 1
                     FROM platform.ingest_artifacts a
                     JOIN platform.ingest_steps s ON s.id = a.step_id
                    WHERE a.batch_id = :batch
                      AND s.state = 'SUCCEEDED'
                      AND a.storage_key = f.quarantine_key
               )
        """),
            {"batch": batch_id},
        )
    ).all()
    open_multiparts: list[tuple[str, str]] = []
    for key, upload_id in rows:
        await session.execute(
            text("""
            INSERT INTO platform.deleted_objects (key, reason, s3_upload_id)
            VALUES (:key, :reason, :uid)
            ON CONFLICT (key) DO NOTHING
        """),
            {"key": str(key), "reason": reason, "uid": upload_id},
        )
        if upload_id:
            open_multiparts.append((str(key), str(upload_id)))
    await session.execute(
        text("""
        UPDATE platform.ingest_batches
           SET declared_bytes = 0, uploaded_bytes = 0, updated_at = now()
         WHERE id = :batch
    """),
        {"batch": batch_id},
    )
    return open_multiparts


async def set_preflight_ready(
    session: AsyncSession,
    batch_id: UUID,
    revision: int,
    plan_digest: str,
    groups_json: str,
) -> int | None:
    rev = await session.scalar(
        text("""
        UPDATE platform.ingest_batches
           SET state = 'READY',
               plan_digest = :digest,
               groups = CAST(:groups AS jsonb),
               revision = revision + 1,
               updated_at = now()
         WHERE id = :batch AND revision = :rev
        RETURNING revision
    """),
        {"batch": batch_id, "rev": revision, "digest": plan_digest, "groups": groups_json},
    )
    if rev is not None:
        await session.execute(
            text("""
            UPDATE platform.ingest_steps
               SET state = 'SUCCEEDED', reason_code = NULL, updated_at = now()
             WHERE batch_id = :batch AND stage = 'PREFLIGHT' AND state = 'FAILED'
        """),
            {"batch": batch_id},
        )
    return int(rev) if rev is not None else None


async def install_steps(
    session: AsyncSession,
    incident: UUID,
    batch_id: UUID,
    planned: list[PlannedStep],
) -> list[m.BatchStep]:
    key_to_id: dict[str, UUID] = {}
    installed: list[m.BatchStep] = []
    for step in planned:
        dep_ids = [key_to_id[k] for k in step.depends_on if k in key_to_id]
        row = (
            await session.execute(
                text("""
                INSERT INTO platform.ingest_steps (
                    batch_id, incident_id, logical_key, stage, state,
                    units_done, units_total, blocker_codes, reason_code,
                    depends_on, input_file_ids
                ) VALUES (
                    :batch, :incident, :key, :stage, :state,
                    :done, :total, :blockers, :reason,
                    :deps, :inputs
                )
                ON CONFLICT (batch_id, logical_key) DO UPDATE
                   SET state = EXCLUDED.state,
                       blocker_codes = EXCLUDED.blocker_codes,
                       reason_code = EXCLUDED.reason_code,
                       updated_at = now()
                RETURNING id, stage, state, attempt, units_done, units_total,
                          blocker_codes, reason_code, created_at, updated_at
            """),
                {
                    "batch": batch_id,
                    "incident": incident,
                    "key": step.logical_key,
                    "stage": step.stage,
                    "state": step.state,
                    "done": len(step.input_file_ids) if step.state == "SUCCEEDED" else 0,
                    "total": len(step.input_file_ids),
                    "blockers": list(step.blocker_codes),
                    "reason": step.reason_code,
                    "deps": dep_ids,
                    "inputs": [UUID(fid) for fid in step.input_file_ids],
                },
            )
        ).one()
        key_to_id[step.logical_key] = cast("UUID", row.id)
        installed.append(
            m.BatchStep(
                id=row.id,
                stage=row.stage,
                state=row.state,
                attempt=int(row.attempt),
                units_done=int(row.units_done),
                units_total=int(row.units_total),
                blocker_codes=list(row.blocker_codes),
                reason_code=row.reason_code,
                created_at=row.created_at,
                updated_at=row.updated_at,
            )
        )
    return installed


_SET_STATE = text("""
    UPDATE platform.ingest_batches
       SET state = :state, revision = revision + 1, updated_at = now()
     WHERE id = :batch
    RETURNING revision
""")
_SET_STATE_BUMP_GEN = text("""
    UPDATE platform.ingest_batches
       SET state = :state, revision = revision + 1, generation = generation + 1, updated_at = now()
     WHERE id = :batch
    RETURNING revision
""")


async def set_batch_state(
    session: AsyncSession, batch_id: UUID, state: m.BatchState, *, bump_generation: bool = False
) -> int:
    stmt = _SET_STATE_BUMP_GEN if bump_generation else _SET_STATE
    rev = await session.scalar(stmt, {"batch": batch_id, "state": state})
    return int(rev or 1)


async def list_steps(
    session: AsyncSession, batch_id: UUID, query: m.BatchStepQuery, after: Position | None
) -> list[m.BatchStep]:
    rows = (
        await session.execute(
            text("""
            SELECT id, stage, state, attempt, units_done, units_total,
                   blocker_codes, reason_code, created_at, updated_at
              FROM platform.ingest_steps
            WHERE batch_id = :batch
              AND (CAST(:stage AS text) IS NULL OR stage = CAST(:stage AS text))
              AND (CAST(:state AS text) IS NULL OR state = CAST(:state AS text))
              AND (
                  CAST(:ts AS timestamptz) IS NULL
                  OR (created_at, id) < (CAST(:ts AS timestamptz), CAST(:after_id AS uuid))
              )
             ORDER BY created_at DESC, id DESC
             LIMIT :limit
        """),
            {
                "batch": batch_id,
                "stage": query.stage,
                "state": query.state,
                "ts": after.sort_value if after else None,
                "after_id": after.last_id if after else None,
                "limit": query.limit + 1,
            },
        )
    ).all()
    return [
        m.BatchStep(
            id=r.id,
            stage=r.stage,
            state=r.state,
            attempt=int(r.attempt),
            units_done=int(r.units_done),
            units_total=int(r.units_total),
            blocker_codes=list(r.blocker_codes),
            reason_code=r.reason_code,
            created_at=r.created_at,
            updated_at=r.updated_at,
        )
        for r in rows
    ]


async def list_artifacts(
    session: AsyncSession, batch_id: UUID, query: m.BatchArtifactQuery, after: Position | None
) -> list[ArtifactRow]:
    rows = (
        await session.execute(
            text("""
            SELECT id, kind, layer_revision, step_id, storage_key, sha256, size_bytes, created_at
              FROM platform.ingest_artifacts
            WHERE batch_id = :batch
              AND (CAST(:kind AS text) IS NULL OR kind = CAST(:kind AS text))
              AND (
                  CAST(:ts AS timestamptz) IS NULL
                  OR (created_at, id) < (CAST(:ts AS timestamptz), CAST(:after_id AS uuid))
              )
             ORDER BY created_at DESC, id DESC
             LIMIT :limit
        """),
            {
                "batch": batch_id,
                "kind": query.kind,
                "ts": after.sort_value if after else None,
                "after_id": after.last_id if after else None,
                "limit": query.limit + 1,
            },
        )
    ).all()
    return [ArtifactRow(*r) for r in rows]


async def retry_step(
    session: AsyncSession, batch_id: UUID, step_id: UUID, attempt: int
) -> tuple[UUID, int] | None:
    row = (
        await session.execute(
            text("""
            UPDATE platform.ingest_steps
               SET state = 'PENDING',
                   attempt = attempt + 1,
                   current_job_id = NULL,
                   reason_code = NULL,
                   updated_at = now()
             WHERE batch_id = :batch AND id = :step AND attempt = :attempt AND state = 'FAILED'
            RETURNING id, attempt
        """),
            {"batch": batch_id, "step": step_id, "attempt": attempt},
        )
    ).one_or_none()
    return (cast("UUID", row.id), int(row.attempt)) if row else None


async def unblock_waiting_steps(
    session: AsyncSession, batch_id: UUID, *, vision_enabled: bool
) -> list[m.BatchStep]:
    """Re-check approved active models and release only unblocked WAITING_MODEL steps."""
    active_tasks = set(
        (
            await session.scalars(
                text("SELECT task::text FROM public.ai_models WHERE is_active = true")
            )
        ).all()
    )
    allowed_stages: list[str] = []
    if vision_enabled and "PERSON_DETECTION" in active_tasks:
        allowed_stages.append("PERSON_DETECTION")
    if "DAMAGE_CLASSIFICATION" in active_tasks:
        allowed_stages.append("BUILDING_DAMAGE")
    if "HAZARD_SEGMENTATION" in active_tasks:
        allowed_stages.append("HAZARD_DETECTION")
    if not allowed_stages:
        return []
    rows = (
        await session.execute(
            text("""
            UPDATE platform.ingest_steps
               SET state = 'PENDING',
                   blocker_codes = '{}',
                   reason_code = NULL,
                   updated_at = now()
             WHERE batch_id = :batch
               AND state = 'WAITING_MODEL'
               AND stage = ANY(:stages)
            RETURNING id, stage, state, attempt, units_done, units_total,
                      blocker_codes, reason_code, created_at, updated_at
        """),
            {"batch": batch_id, "stages": allowed_stages},
        )
    ).all()
    return [
        m.BatchStep(
            id=r.id,
            stage=r.stage,
            state=r.state,
            attempt=int(r.attempt),
            units_done=int(r.units_done),
            units_total=int(r.units_total),
            blocker_codes=list(r.blocker_codes),
            reason_code=r.reason_code,
            created_at=r.created_at,
            updated_at=r.updated_at,
        )
        for r in rows
    ]


async def cancel_steps(session: AsyncSession, batch_id: UUID) -> None:
    await session.execute(
        text("""
        UPDATE platform.ingest_steps
           SET state = 'CANCELLED', current_job_id = NULL, updated_at = now()
         WHERE batch_id = :batch
           AND state IN (
               'PENDING', 'RUNNING', 'WAITING_MODEL', 'WAITING_CAPABILITY', 'WAITING_INPUT'
           )
    """),
        {"batch": batch_id},
    )


async def list_proposals(
    session: AsyncSession,
    batch_id: UUID,
    query: m.BatchProposalQuery,
    after: Position | None,
) -> list[m.BatchProposal]:
    rows = (
        await session.execute(
            text("""
            SELECT id, version, proposal_kind, review_state, payload, created_at
              FROM platform.ingest_proposals
             WHERE batch_id = :batch
               AND (CAST(:review_state AS text) IS NULL
                    OR review_state = CAST(:review_state AS text))
               AND (CAST(:kind AS text) IS NULL OR proposal_kind = CAST(:kind AS text))
               AND (
                   CAST(:ts AS timestamptz) IS NULL
                   OR (created_at, id) < (CAST(:ts AS timestamptz), CAST(:after_id AS uuid))
               )
             ORDER BY created_at DESC, id DESC
             LIMIT :limit
        """),
            {
                "batch": batch_id,
                "review_state": query.review_state,
                "kind": query.kind,
                "ts": after.sort_value if after else None,
                "after_id": after.last_id if after else None,
                "limit": query.limit + 1,
            },
        )
    ).all()
    items: list[m.BatchProposal] = []
    for r in rows:
        payload = r.payload if isinstance(r.payload, dict) else {}
        src_raw = payload.get("source_file_id")
        loc_raw = payload.get("location")
        loc = (
            m.ProposalLocation(lat=float(loc_raw["lat"]), lon=float(loc_raw["lon"]))
            if isinstance(loc_raw, dict) and "lat" in loc_raw and "lon" in loc_raw
            else None
        )
        items.append(
            m.BatchProposal(
                id=r.id,
                version=int(r.version),
                kind=str(r.proposal_kind),
                review_state=r.review_state,
                source_file_id=UUID(str(src_raw)) if src_raw else None,
                frame_index=(
                    int(payload["frame_index"]) if payload.get("frame_index") is not None else None
                ),
                model_name=(
                    str(payload["model_name"]) if payload.get("model_name") is not None else None
                ),
                model_version=(
                    str(payload["model_version"])
                    if payload.get("model_version") is not None
                    else None
                ),
                confidence=(
                    float(payload["confidence"]) if payload.get("confidence") is not None else None
                ),
                location=loc,
                created_at=r.created_at,
            )
        )
    return items


async def review_proposal(
    session: AsyncSession,
    batch_id: UUID,
    proposal_id: UUID,
    actor: UUID,
    body: m.ProposalReviewRequest,
) -> m.ProposalReviewed | None:
    row = (
        await session.execute(
            text("""
            UPDATE platform.ingest_proposals
               SET review_state = :decision,
                   correction = CAST(:correction AS jsonb),
                   review_reason = :reason,
                   reviewed_by = :actor,
                   reviewed_at = now(),
                   version = version + 1
             WHERE batch_id = :batch AND id = :proposal AND version = :version
            RETURNING id, review_state, version
        """),
            {
                "batch": batch_id,
                "proposal": proposal_id,
                "version": body.version,
                "decision": body.decision,
                "correction": None if body.correction is None else json.dumps(body.correction),
                "reason": body.reason,
                "actor": actor,
            },
        )
    ).one_or_none()
    if row is None:
        return None
    return m.ProposalReviewed(
        proposal_id=row.id, review_state=row.review_state, version=int(row.version)
    )


async def proposal_exists(session: AsyncSession, batch_id: UUID, proposal_id: UUID) -> bool:
    found = await session.scalar(
        text("SELECT 1 FROM platform.ingest_proposals WHERE batch_id = :batch AND id = :p"),
        {"batch": batch_id, "p": proposal_id},
    )
    return found is not None
