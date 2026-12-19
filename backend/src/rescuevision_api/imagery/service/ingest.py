"""Bulk imagery ingest service (docs/ingest-plan/06-api-and-events.md, steps 10–18)."""

from __future__ import annotations

import json
import math
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import TYPE_CHECKING
from uuid import UUID, uuid4

from botocore.exceptions import BotoCoreError, ClientError

from rescuevision_api.core import access
from rescuevision_api.core.errors import (
    ConflictError,
    ForbiddenError,
    InvalidInputError,
    NotFoundError,
    UnavailableError,
)
from rescuevision_api.core.idempotency import Answer, claim, run_once
from rescuevision_api.core.logging import get_logger
from rescuevision_api.core.pagination import CursorCodec, Page, Position, page_of, position
from rescuevision_api.core.upload_models import PART_SIZE
from rescuevision_api.events.schemas import (
    IngestBatchChanged,
    IngestProposalChanged,
    IngestStepChanged,
    NewEvent,
    ToEveryone,
)
from rescuevision_api.events.service import append
from rescuevision_api.imagery import ingest_models as m
from rescuevision_api.imagery import ingest_pipeline as pipe
from rescuevision_api.imagery.repository import ingest as repo

if TYPE_CHECKING:
    from rescuevision_api.core.auth import Principal
    from rescuevision_api.core.storage import Quarantine
    from rescuevision_api.core.uow import Database

# Provisional I5 defaults (docs/ingest-plan/08-security-and-limits.md).
PROVISIONAL_MAX_LEAVES = 10_000
PROVISIONAL_MAX_INCOMING_BYTES = 50 * 1024 * 1024 * 1024
SIGN_EXPIRY_S = 600
DOWNLOAD_EXPIRY_S = 60
log = get_logger(__name__)


def _classify_disposition(
    sha256: str, kind: m.IngestMediaKind, seen: set[str]
) -> tuple[m.FileState, m.SkipReason | None]:
    if sha256 in seen:
        return "SKIPPED", "duplicate_file"
    if kind == "UNKNOWN":
        return "SKIPPED", "unsupported_type"
    seen.add(sha256)
    return "DECLARED", None


def _to_file(row: repo.FileRow) -> m.BatchFile:
    return m.BatchFile(
        id=row.id,
        client_id=row.client_id,
        relative_path=row.relative_path,
        size_bytes=row.size_bytes,
        sha256=row.sha256,
        mime_type=row.mime_type,
        media_kind=row.media_kind,
        state=row.state,
        skip_reason=row.skip_reason,
        upload_generation=row.upload_generation,
        product_target=row.product_target,
        created_at=row.created_at,
    )


def _parse_groups(raw: object) -> list[m.BatchGroup]:
    if not isinstance(raw, list):
        return []
    groups: list[m.BatchGroup] = []
    for item in raw:
        if isinstance(item, dict):
            groups.append(m.BatchGroup.model_validate(item))
    return groups


def _to_summary(row: repo.BatchRow, counts: m.BatchCounts, actor: Principal) -> m.BatchSummary:
    return m.BatchSummary(
        id=row.id,
        incident_id=row.incident_id,
        parent_id=row.parent_id,
        name=row.name,
        revision=row.revision,
        generation=row.generation,
        state=row.state,
        plan_digest=row.plan_digest,
        allowed_actions=pipe.allowed_actions(
            row.state,
            is_owner=row.owner_user_id == actor.user_id,
            can_upload=actor.can("imagery.upload"),
            can_analyze=actor.can("analysis.run"),
            has_files=counts.total_files > 0,
        ),
        counts=counts,
        groups=_parse_groups(row.groups),
        created_at=row.created_at,
        updated_at=row.updated_at,
        expires_at=row.expires_at,
    )


@dataclass(frozen=True, slots=True)
class Batches:
    db: Database
    actor: Principal
    incident: UUID
    correlation: UUID
    codec: CursorCodec
    storage: Quarantine
    vision_enabled: bool = False

    def _batch_url(self, batch_id: UUID) -> str:
        return f"/api/v1/incidents/{self.incident}/ingest-batches/{batch_id}"

    async def list_batches(self, query: m.BatchQuery) -> Page[m.BatchSummary]:
        scope = query.scope(
            "ingest.batches.list",
            actor=self.actor.user_id,
            path={"incident": self.incident},
        )
        async with self.db.as_user(self.actor.user_id) as session:
            await access.incident_member(session, self.actor, self.incident)
            rows = await repo.list_batches(
                session, self.incident, query, position(query, scope, self.codec)
            )
            counts = await repo.batch_counts_many(session, [r.id for r in rows[: query.limit]])
        items = [_to_summary(r, counts[r.id], self.actor) for r in rows[: query.limit]]
        return page_of(
            items + ([items[-1]] if len(rows) > query.limit else []),
            query=query,
            scope=scope,
            codec=self.codec,
            position_of=lambda item: Position(item.created_at, item.id),
        )

    async def create_batch(self, body: m.BatchCreate, key: str) -> Answer:
        request = claim("ingest.batches.create", key, path={"incident": self.incident}, body=body)
        async with self.db.as_user(self.actor.user_id) as session:
            await access.participating_agency(session, self.actor, self.incident)

            async def effect() -> tuple[int, m.BatchSummary]:
                row = await repo.create_batch(session, self.incident, self.actor.user_id, body.name)
                counts = await repo.batch_counts(session, row.id)
                await append(
                    session,
                    NewEvent(
                        incident_id=self.incident,
                        payload=IngestBatchChanged(
                            batch_id=row.id,
                            revision=row.revision,
                            state=row.state,
                            counts={"total_files": 0},
                        ),
                        audience=(ToEveryone(),),
                        correlation_id=self.correlation,
                    ),
                )
                return 201, _to_summary(row, counts, self.actor)

            return await run_once(session, request, effect)

    async def get_batch(self, batch_id: UUID) -> m.BatchSummary:
        async with self.db.as_user(self.actor.user_id) as session:
            await access.incident_member(session, self.actor, self.incident)
            row = await repo.get_batch(session, self.incident, batch_id)
            if row is None:
                raise NotFoundError("batch_not_found")
            counts = await repo.batch_counts(session, row.id)
            return _to_summary(row, counts, self.actor)

    async def edit_batch(self, batch_id: UUID, body: m.BatchEdit, key: str) -> Answer:
        request = claim(
            "ingest.batches.edit",
            key,
            path={"incident": self.incident, "batch": batch_id},
            body=body,
        )
        async with self.db.as_user(self.actor.user_id) as session:
            await access.participating_agency(session, self.actor, self.incident)

            async def effect() -> tuple[int, m.BatchSummary]:
                current = await repo.get_batch(session, self.incident, batch_id, lock=True)
                if current is None:
                    raise NotFoundError("batch_not_found")
                if current.owner_user_id != self.actor.user_id:
                    raise ForbiddenError("permission_denied")
                if current.state not in ("DRAFT", "UPLOADING", "READY"):
                    raise ConflictError("batch_state_invalid")
                updated = await repo.update_batch_name(session, batch_id, body.name, body.revision)
                if updated is None:
                    raise ConflictError("batch_revision_conflict")
                counts = await repo.batch_counts(session, batch_id)
                return 200, _to_summary(updated, counts, self.actor)

            return await run_once(session, request, effect)

    def _check_file_admission(
        self, batch: repo.BatchRow | None, body: m.BatchFilesAdd, total_files: int
    ) -> repo.BatchRow:
        if batch is None:
            raise NotFoundError("batch_not_found")
        if batch.owner_user_id != self.actor.user_id:
            raise ForbiddenError("permission_denied")
        if batch.state not in ("DRAFT", "UPLOADING", "WAITING") or (
            batch.state == "WAITING" and any(e.product_target is None for e in body.entries)
        ):
            raise ConflictError("batch_state_invalid")
        if batch.revision != body.revision:
            raise ConflictError("batch_revision_conflict")
        added_bytes = sum(e.size_bytes for e in body.entries)
        if (
            total_files + len(body.entries) > PROVISIONAL_MAX_LEAVES
            or batch.declared_bytes + added_bytes > PROVISIONAL_MAX_INCOMING_BYTES
        ):
            raise InvalidInputError("batch_limit_exceeded")
        return batch

    async def add_files(self, batch_id: UUID, body: m.BatchFilesAdd, key: str) -> Answer:
        request = claim(
            "ingest.files.add",
            key,
            path={"incident": self.incident, "batch": batch_id},
            body=body,
        )
        async with self.db.as_user(self.actor.user_id) as session:
            await access.participating_agency(session, self.actor, self.incident)

            async def effect() -> tuple[int, m.BatchFilesReceipt]:
                raw_batch = await repo.get_batch(session, self.incident, batch_id, lock=True)
                counts = await repo.batch_counts(session, batch_id)
                batch = self._check_file_admission(raw_batch, body, counts.total_files)
                seen = await repo.existing_sha256s(session, batch_id)
                created: list[m.BatchFile] = []
                for entry in body.entries:
                    kind = pipe.classify_media(
                        entry.relative_path, entry.mime_type, entry.product_target
                    )
                    state, skip = _classify_disposition(entry.sha256, kind, seen)
                    row = await repo.insert_file(
                        session,
                        repo.NewFile(
                            incident=self.incident,
                            batch_id=batch_id,
                            entry=entry,
                            quarantine_key=f"quarantine/{uuid4()}",
                            media_kind=kind,
                            state=state,
                            skip_reason=skip,
                        ),
                    )
                    created.append(_to_file(row))
                next_state: m.BatchState = "WAITING" if batch.state == "WAITING" else "UPLOADING"
                added_bytes = sum(e.size_bytes for e in body.entries)
                rev = await repo.bump_batch_files(session, batch_id, added_bytes, next_state)
                return 201, m.BatchFilesReceipt(batch_id=batch_id, revision=rev, items=created)

            return await run_once(session, request, effect)

    async def list_files(self, batch_id: UUID, query: m.BatchFileQuery) -> Page[m.BatchFile]:
        scope = query.scope(
            "ingest.files.list",
            actor=self.actor.user_id,
            path={"incident": self.incident, "batch": batch_id},
        )
        async with self.db.as_user(self.actor.user_id) as session:
            await access.incident_member(session, self.actor, self.incident)
            if await repo.get_batch(session, self.incident, batch_id) is None:
                raise NotFoundError("batch_not_found")
            rows = await repo.list_files(
                session, batch_id, query, position(query, scope, self.codec)
            )
        return page_of(
            [_to_file(r) for r in rows],
            query=query,
            scope=scope,
            codec=self.codec,
            position_of=lambda item: Position(item.created_at, item.id),
        )

    async def correct_file(
        self, batch_id: UUID, file_id: UUID, body: m.BatchFileCorrection, key: str
    ) -> Answer:
        request = claim(
            "ingest.files.correct",
            key,
            path={"incident": self.incident, "batch": batch_id, "file": file_id},
            body=body,
        )
        async with self.db.as_user(self.actor.user_id) as session:
            await access.participating_agency(session, self.actor, self.incident)

            async def effect() -> tuple[int, m.BatchFileCorrected]:
                batch = await repo.get_batch(session, self.incident, batch_id, lock=True)
                if batch is None:
                    raise NotFoundError("batch_not_found")
                if batch.owner_user_id != self.actor.user_id:
                    raise ForbiddenError("permission_denied")
                if batch.state not in ("DRAFT", "UPLOADING", "READY"):
                    raise ConflictError("batch_state_invalid")
                if batch.revision != body.revision:
                    raise ConflictError("batch_revision_conflict")
                row = await repo.correct_file(session, batch_id, file_id, body)
                if row is None:
                    raise NotFoundError("file_not_found")
                new_rev = await repo.set_batch_state(session, batch_id, "UPLOADING")
                return 200, m.BatchFileCorrected(
                    **_to_file(row).model_dump(), batch_revision=new_rev
                )

            return await run_once(session, request, effect)

    async def list_parts(self, batch_id: UUID, file_id: UUID) -> m.FileParts:
        async with self.db.as_user(self.actor.user_id) as session:
            await access.incident_member(session, self.actor, self.incident)
            batch = await repo.get_batch(session, self.incident, batch_id)
            if batch is None:
                raise NotFoundError("batch_not_found")
            if batch.owner_user_id != self.actor.user_id:
                raise ForbiddenError("permission_denied")
            file_row = await repo.get_file(session, batch_id, file_id)
            if file_row is None:
                raise NotFoundError("file_not_found")
            try:
                storage_parts = await self.storage.list_uploaded_parts(
                    file_row.quarantine_key, file_row.s3_upload_id, file_row.size_bytes
                )
            except (ClientError, BotoCoreError, OSError) as exc:
                raise UnavailableError("unavailable") from exc
            if storage_parts:
                await repo.sync_parts(session, file_id, file_row.upload_generation, storage_parts)
            total_parts = max(1, math.ceil(file_row.size_bytes / PART_SIZE))
            confirmed = [
                m.ConfirmedPart(part_number=num, size_bytes=size, etag=etag)
                for num, size, etag in storage_parts
            ]
            return m.FileParts(
                file_id=file_id,
                upload_generation=file_row.upload_generation,
                part_size=PART_SIZE,
                total_parts=total_parts,
                confirmed=confirmed,
            )

    async def sign_parts(
        self, batch_id: UUID, file_id: UUID, body: m.SignPartsRequest
    ) -> m.SignedParts:
        async with self.db.as_user(self.actor.user_id) as session:
            await access.participating_agency(session, self.actor, self.incident)
            batch = await repo.get_batch(session, self.incident, batch_id)
            if batch is None:
                raise NotFoundError("batch_not_found")
            if batch.owner_user_id != self.actor.user_id:
                raise ForbiddenError("permission_denied")
            file_row = await repo.get_file(session, batch_id, file_id, lock=True)
            if file_row is None:
                raise NotFoundError("file_not_found")
            if file_row.upload_generation != body.upload_generation:
                raise ConflictError("file_generation_mismatch")
            total_parts = max(1, math.ceil(file_row.size_bytes / PART_SIZE))
            if any(p > total_parts for p in body.part_numbers):
                raise InvalidInputError("batch_limit_exceeded")
            try:
                upload_id = file_row.s3_upload_id
                if total_parts > 1 and upload_id is None:
                    upload_id = await self.storage.begin(
                        file_row.quarantine_key, file_row.mime_type or "application/octet-stream"
                    )
                    await repo.set_file_multipart(session, file_id, upload_id)
                parts: list[m.SignedPart] = []
                for num in body.part_numbers:
                    url = self.storage.sign_put_part(
                        file_row.quarantine_key,
                        size_bytes=file_row.size_bytes,
                        upload_id=upload_id,
                        part_number=num,
                        lifetime=SIGN_EXPIRY_S,
                    )
                    parts.append(m.SignedPart(part_number=num, put_url=url))
            except (ClientError, BotoCoreError, OSError) as exc:
                raise UnavailableError("unavailable") from exc
            return m.SignedParts(
                file_id=file_id,
                upload_generation=file_row.upload_generation,
                expires_at=datetime.now(UTC) + timedelta(seconds=SIGN_EXPIRY_S),
                parts=parts,
            )

    async def complete_file(
        self, batch_id: UUID, file_id: UUID, body: m.CompleteFileRequest, key: str
    ) -> m.FileAccepted:
        request = claim(
            "ingest.files.complete",
            key,
            path={"incident": self.incident, "batch": batch_id, "file": file_id},
            body=body,
        )
        async with self.db.as_user(self.actor.user_id) as session:
            await access.participating_agency(session, self.actor, self.incident)

            async def effect() -> tuple[int, m.BatchFile]:
                batch = await repo.get_batch(session, self.incident, batch_id, lock=True)
                if batch is None:
                    raise NotFoundError("batch_not_found")
                if batch.owner_user_id != self.actor.user_id:
                    raise ForbiddenError("permission_denied")
                file_row = await repo.get_file(session, batch_id, file_id, lock=True)
                if file_row is None:
                    raise NotFoundError("file_not_found")
                if file_row.upload_generation != body.upload_generation:
                    raise ConflictError("file_generation_mismatch")
                if file_row.sha256 != body.manifest_sha256:
                    raise ConflictError("file_generation_mismatch")
                try:
                    await self.storage.complete_object(
                        file_row.quarantine_key,
                        declared_size=file_row.size_bytes,
                        upload_id=file_row.s3_upload_id,
                        multipart_etags=body.multipart_etags,
                    )
                except (ClientError, BotoCoreError, OSError) as exc:
                    raise UnavailableError("unavailable") from exc
                await repo.mark_file_uploaded(session, file_id, batch_id, file_row.size_bytes)
                updated = await repo.get_file(session, batch_id, file_id)
                if updated is None:
                    raise NotFoundError("file_not_found")
                return 202, _to_file(updated)

            await run_once(session, request, effect)
        return m.FileAccepted(
            file_id=file_id,
            state="UPLOADED",
            status_url=f"{self._batch_url(batch_id)}/files",
        )

    async def download_file(self, batch_id: UUID, file_id: UUID) -> m.FileDownload:
        """Issue a short-lived presigned download URL for a verified batch file."""
        async with self.db.as_user(self.actor.user_id) as session:
            await access.incident_member(session, self.actor, self.incident)
            if await repo.get_batch(session, self.incident, batch_id) is None:
                raise NotFoundError("batch_not_found")
            file_row = await repo.get_file(session, batch_id, file_id)
            if file_row is None or file_row.state != "VERIFIED":
                raise NotFoundError("file_not_found")
        expires = datetime.now(UTC) + timedelta(seconds=DOWNLOAD_EXPIRY_S)
        url = self.storage.download(file_row.quarantine_key, DOWNLOAD_EXPIRY_S)
        return m.FileDownload(
            file_id=file_row.id,
            relative_path=file_row.relative_path,
            mime_type=file_row.mime_type,
            download_url=url,
            expires_at=expires,
        )

    async def preflight(
        self, batch_id: UUID, body: m.PreflightRequest, key: str
    ) -> m.PreflightAccepted:
        request = claim(
            "ingest.batches.preflight",
            key,
            path={"incident": self.incident, "batch": batch_id},
            body=body,
        )
        async with self.db.as_user(self.actor.user_id) as session:
            await access.participating_agency(session, self.actor, self.incident)

            async def effect() -> tuple[int, m.BatchSummary]:
                batch = await repo.get_batch(session, self.incident, batch_id, lock=True)
                if batch is None:
                    raise NotFoundError("batch_not_found")
                if batch.owner_user_id != self.actor.user_id:
                    raise ForbiddenError("permission_denied")
                if batch.state not in ("DRAFT", "UPLOADING", "FAILED"):
                    raise ConflictError("batch_state_invalid")
                files = await repo.all_batch_files(session, batch_id)
                if any(f.state in ("DECLARED", "UPLOADING", "UPLOADED") for f in files):
                    raise ConflictError("batch_state_invalid")
                digest = pipe.compute_plan_digest(
                    [
                        pipe.PlanInput(
                            file_id=str(f.id),
                            sha256=f.sha256,
                            media_kind=f.media_kind,
                            product_target=f.product_target,
                            state=f.state,
                            skip_reason=f.skip_reason,
                            altitude_m=f.altitude_m,
                            captured_at=(
                                str(f.metadata["captured_at"])
                                if isinstance(f.metadata, dict) and f.metadata.get("captured_at")
                                else None
                            ),
                        )
                        for f in files
                    ]
                )
                groupables = [
                    pipe.GroupableFile(
                        file_id=str(f.id),
                        sha256=f.sha256,
                        media_kind=f.media_kind,
                        camera_model=(
                            str(f.metadata["camera_model"])
                            if isinstance(f.metadata, dict) and f.metadata.get("camera_model")
                            else None
                        ),
                        captured_at=(
                            str(f.metadata["captured_at"])
                            if isinstance(f.metadata, dict) and f.metadata.get("captured_at")
                            else None
                        ),
                        missing_gps=(
                            (f.lat is None or f.lon is None)
                            if f.media_kind == "PHOTO"
                            else bool(
                                isinstance(f.metadata, dict) and f.metadata.get("missing_gps")
                            )
                        ),
                        conflicting_thermal=bool(
                            isinstance(f.metadata, dict) and f.metadata.get("conflicting_thermal")
                        ),
                    )
                    for f in files
                    if f.state == "VERIFIED"
                ]
                groups_json = json.dumps(
                    pipe.serialize_groups(pipe.group_verified_files(groupables))
                )
                rev = await repo.set_preflight_ready(
                    session, batch_id, body.revision, digest, groups_json
                )
                if rev is None:
                    raise ConflictError("batch_revision_conflict")
                updated = await repo.get_batch(session, self.incident, batch_id)
                if updated is None:
                    raise NotFoundError("batch_not_found")
                counts = await repo.batch_counts(session, batch_id)
                await append(
                    session,
                    NewEvent(
                        incident_id=self.incident,
                        payload=IngestBatchChanged(
                            batch_id=batch_id,
                            revision=rev,
                            state="READY",
                            counts={"total_files": counts.total_files},
                        ),
                        audience=(ToEveryone(),),
                        correlation_id=self.correlation,
                    ),
                )
                return 202, _to_summary(updated, counts, self.actor)

            answer = await run_once(session, request, effect)
        return m.PreflightAccepted(
            batch_id=batch_id,
            revision=int(answer.body["revision"]),
            status_url=self._batch_url(batch_id),
        )

    async def analyze(self, batch_id: UUID, body: m.AnalyzeRequest, key: str) -> m.AnalyzeAccepted:
        request = claim(
            "ingest.batches.analyze",
            key,
            path={"incident": self.incident, "batch": batch_id},
            body=body,
        )
        async with self.db.as_user(self.actor.user_id) as session:
            await access.participating_agency(session, self.actor, self.incident)

            async def effect() -> tuple[int, m.BatchSummary]:
                batch = await repo.get_batch(session, self.incident, batch_id, lock=True)
                if batch is None:
                    raise NotFoundError("batch_not_found")
                if batch.state != "READY":
                    raise ConflictError("batch_state_invalid")
                if batch.revision != body.revision or batch.plan_digest != body.plan_digest:
                    raise ConflictError("batch_revision_conflict")
                files = await repo.all_batch_files(session, batch_id)
                planned = pipe.build_execution_plan(
                    [
                        pipe.PlanInput(
                            file_id=str(f.id),
                            sha256=f.sha256,
                            media_kind=f.media_kind,
                            product_target=f.product_target,
                            state=f.state,
                            skip_reason=f.skip_reason,
                            altitude_m=f.altitude_m,
                        )
                        for f in files
                    ],
                    vision_enabled=self.vision_enabled,
                )
                steps = await repo.install_steps(session, self.incident, batch_id, planned)
                has_waiting = any(s.state.startswith("WAITING_") for s in steps)
                has_pending = any(s.state == "PENDING" for s in steps)
                next_state: m.BatchState = (
                    "RUNNING" if has_pending else "WAITING" if has_waiting else "COMPLETED"
                )
                rev = await repo.set_batch_state(session, batch_id, next_state)
                for step in steps:
                    await append(
                        session,
                        NewEvent(
                            incident_id=self.incident,
                            payload=IngestStepChanged(
                                batch_id=batch_id,
                                step_id=step.id,
                                attempt=step.attempt,
                                units_done=step.units_done,
                                units_total=step.units_total,
                                state=step.state,
                                reason_code=step.reason_code,
                            ),
                            audience=(ToEveryone(),),
                            correlation_id=self.correlation,
                        ),
                    )
                updated = await repo.get_batch(session, self.incident, batch_id)
                if updated is None:
                    raise NotFoundError("batch_not_found")
                counts = await repo.batch_counts(session, batch_id)
                await append(
                    session,
                    NewEvent(
                        incident_id=self.incident,
                        payload=IngestBatchChanged(
                            batch_id=batch_id,
                            revision=rev,
                            state=next_state,
                            counts={"total_files": counts.total_files},
                        ),
                        audience=(ToEveryone(),),
                        correlation_id=self.correlation,
                    ),
                )
                return 202, _to_summary(updated, counts, self.actor)

            answer = await run_once(session, request, effect)
        return m.AnalyzeAccepted(
            batch_id=batch_id,
            revision=int(answer.body["revision"]),
            status_url=f"{self._batch_url(batch_id)}/steps",
        )

    async def list_steps(self, batch_id: UUID, query: m.BatchStepQuery) -> Page[m.BatchStep]:
        scope = query.scope(
            "ingest.steps.list",
            actor=self.actor.user_id,
            path={"incident": self.incident, "batch": batch_id},
        )
        async with self.db.as_user(self.actor.user_id) as session:
            await access.incident_member(session, self.actor, self.incident)
            if await repo.get_batch(session, self.incident, batch_id) is None:
                raise NotFoundError("batch_not_found")
            rows = await repo.list_steps(
                session, batch_id, query, position(query, scope, self.codec)
            )
        return page_of(
            rows,
            query=query,
            scope=scope,
            codec=self.codec,
            position_of=lambda item: Position(item.created_at, item.id),
        )

    async def list_artifacts(
        self, batch_id: UUID, query: m.BatchArtifactQuery
    ) -> Page[m.BatchArtifact]:
        scope = query.scope(
            "ingest.artifacts.list",
            actor=self.actor.user_id,
            path={"incident": self.incident, "batch": batch_id},
        )
        async with self.db.as_user(self.actor.user_id) as session:
            await access.incident_member(session, self.actor, self.incident)
            if await repo.get_batch(session, self.incident, batch_id) is None:
                raise NotFoundError("batch_not_found")
            rows = await repo.list_artifacts(
                session, batch_id, query, position(query, scope, self.codec)
            )
        expires = datetime.now(UTC) + timedelta(seconds=DOWNLOAD_EXPIRY_S)
        items: list[m.BatchArtifact] = []
        for row in rows:
            url = self.storage.download(row.storage_key, DOWNLOAD_EXPIRY_S)
            items.append(
                m.BatchArtifact(
                    id=row.id,
                    kind=row.kind,
                    layer_revision=row.layer_revision,
                    step_id=row.step_id,
                    sha256=row.sha256,
                    size_bytes=row.size_bytes,
                    download_url=url,
                    expires_at=expires,
                    created_at=row.created_at,
                )
            )
        return page_of(
            items,
            query=query,
            scope=scope,
            codec=self.codec,
            position_of=lambda item: Position(item.created_at, item.id),
        )

    async def retry_step(
        self, batch_id: UUID, step_id: UUID, body: m.StepRetryRequest, key: str
    ) -> m.StepAccepted:
        request = claim(
            "ingest.steps.retry",
            key,
            path={"incident": self.incident, "batch": batch_id, "step": step_id},
            body=body,
        )
        async with self.db.as_user(self.actor.user_id) as session:
            await access.participating_agency(session, self.actor, self.incident)

            async def effect() -> tuple[int, m.BatchSummary]:
                batch = await repo.get_batch(session, self.incident, batch_id, lock=True)
                if batch is None:
                    raise NotFoundError("batch_not_found")
                retried = await repo.retry_step(session, batch_id, step_id, body.attempt)
                if retried is None:
                    raise ConflictError("step_not_retryable")
                await repo.set_batch_state(session, batch_id, "RUNNING")
                updated = await repo.get_batch(session, self.incident, batch_id)
                if updated is None:
                    raise NotFoundError("batch_not_found")
                counts = await repo.batch_counts(session, batch_id)
                return 202, _to_summary(updated, counts, self.actor)

            await run_once(session, request, effect)
        return m.StepAccepted(
            step_id=step_id,
            attempt=body.attempt + 1,
            status_url=f"{self._batch_url(batch_id)}/steps",
        )

    async def resume(
        self, batch_id: UUID, body: m.BatchResumeRequest, key: str
    ) -> m.BatchActionReceipt:
        request = claim(
            "ingest.batches.resume",
            key,
            path={"incident": self.incident, "batch": batch_id},
            body=body,
        )
        async with self.db.as_user(self.actor.user_id) as session:
            await access.participating_agency(session, self.actor, self.incident)

            async def effect() -> tuple[int, m.BatchSummary]:
                batch = await repo.get_batch(session, self.incident, batch_id, lock=True)
                if batch is None:
                    raise NotFoundError("batch_not_found")
                if batch.state != "WAITING":
                    raise ConflictError("batch_state_invalid")
                if batch.revision != body.revision:
                    raise ConflictError("batch_revision_conflict")
                unblocked = await repo.unblock_waiting_steps(
                    session, batch_id, vision_enabled=self.vision_enabled
                )
                if not unblocked:
                    raise ConflictError("batch_resume_blocked")
                rev = await repo.set_batch_state(session, batch_id, "RUNNING")
                for step in unblocked:
                    await append(
                        session,
                        NewEvent(
                            incident_id=self.incident,
                            payload=IngestStepChanged(
                                batch_id=batch_id,
                                step_id=step.id,
                                attempt=step.attempt,
                                units_done=step.units_done,
                                units_total=step.units_total,
                                state=step.state,
                                reason_code=step.reason_code,
                            ),
                            audience=(ToEveryone(),),
                            correlation_id=self.correlation,
                        ),
                    )
                updated = await repo.get_batch(session, self.incident, batch_id)
                if updated is None:
                    raise NotFoundError("batch_not_found")
                counts = await repo.batch_counts(session, batch_id)
                await append(
                    session,
                    NewEvent(
                        incident_id=self.incident,
                        payload=IngestBatchChanged(
                            batch_id=batch_id,
                            revision=rev,
                            state="RUNNING",
                            counts={"total_files": counts.total_files},
                        ),
                        audience=(ToEveryone(),),
                        correlation_id=self.correlation,
                    ),
                )
                return 202, _to_summary(updated, counts, self.actor)

            await run_once(session, request, effect)
        return m.BatchActionReceipt(
            batch_id=batch_id, state="RUNNING", status_url=self._batch_url(batch_id)
        )

    async def cancel(
        self, batch_id: UUID, body: m.BatchCancelRequest, key: str
    ) -> m.BatchActionReceipt:
        request = claim(
            "ingest.batches.cancel",
            key,
            path={"incident": self.incident, "batch": batch_id},
            body=body,
        )
        async with self.db.as_user(self.actor.user_id) as session:
            await access.participating_agency(session, self.actor, self.incident)

            async def effect() -> tuple[int, m.BatchSummary]:
                batch = await repo.get_batch(session, self.incident, batch_id, lock=True)
                if batch is None:
                    raise NotFoundError("batch_not_found")
                if batch.owner_user_id != self.actor.user_id:
                    raise ForbiddenError("permission_denied")
                if batch.state in ("COMPLETED", "CANCELLED"):
                    raise ConflictError("batch_state_invalid")
                if batch.generation != body.generation:
                    raise ConflictError("batch_revision_conflict")
                await repo.cancel_steps(session, batch_id)
                open_multiparts = await repo.queue_batch_cleanup(
                    session, batch_id, "batch_cancelled"
                )
                for obj_key, upload_id in open_multiparts:
                    try:
                        await self.storage.abort_multipart(obj_key, upload_id)
                    except (ClientError, BotoCoreError, OSError):
                        log.warning("ingest_multipart_abort_deferred", batch_id=str(batch_id))
                rev = await repo.set_batch_state(
                    session, batch_id, "CANCELLED", bump_generation=True
                )
                updated = await repo.get_batch(session, self.incident, batch_id)
                if updated is None:
                    raise NotFoundError("batch_not_found")
                counts = await repo.batch_counts(session, batch_id)
                await append(
                    session,
                    NewEvent(
                        incident_id=self.incident,
                        payload=IngestBatchChanged(
                            batch_id=batch_id,
                            revision=rev,
                            state="CANCELLED",
                            counts={"total_files": counts.total_files},
                        ),
                        audience=(ToEveryone(),),
                        correlation_id=self.correlation,
                    ),
                )
                return 202, _to_summary(updated, counts, self.actor)

            await run_once(session, request, effect)
        return m.BatchActionReceipt(
            batch_id=batch_id, state="CANCELLED", status_url=self._batch_url(batch_id)
        )

    async def list_proposals(
        self, batch_id: UUID, query: m.BatchProposalQuery
    ) -> Page[m.BatchProposal]:
        scope = query.scope(
            "ingest.proposals.list",
            actor=self.actor.user_id,
            path={"incident": self.incident, "batch": batch_id},
        )
        async with self.db.as_user(self.actor.user_id) as session:
            await access.incident_member(session, self.actor, self.incident)
            if await repo.get_batch(session, self.incident, batch_id) is None:
                raise NotFoundError("batch_not_found")
            rows = await repo.list_proposals(
                session, batch_id, query, position(query, scope, self.codec)
            )
        return page_of(
            rows,
            query=query,
            scope=scope,
            codec=self.codec,
            position_of=lambda item: Position(item.created_at, item.id),
        )

    async def review_proposal(
        self, batch_id: UUID, proposal_id: UUID, body: m.ProposalReviewRequest, key: str
    ) -> Answer:
        request = claim(
            "ingest.proposals.review",
            key,
            path={"incident": self.incident, "batch": batch_id, "proposal": proposal_id},
            body=body,
        )
        async with self.db.as_user(self.actor.user_id) as session:
            await access.participating_agency(session, self.actor, self.incident)

            async def effect() -> tuple[int, m.ProposalReviewed]:
                if await repo.get_batch(session, self.incident, batch_id) is None:
                    raise NotFoundError("batch_not_found")
                reviewed = await repo.review_proposal(
                    session, batch_id, proposal_id, self.actor.user_id, body
                )
                if reviewed is None:
                    if not await repo.proposal_exists(session, batch_id, proposal_id):
                        raise NotFoundError("proposal_not_found")
                    raise ConflictError("proposal_version_conflict")
                await append(
                    session,
                    NewEvent(
                        incident_id=self.incident,
                        payload=IngestProposalChanged(
                            batch_id=batch_id,
                            proposal_id=proposal_id,
                            review_state=reviewed.review_state,
                        ),
                        audience=(ToEveryone(),),
                        correlation_id=self.correlation,
                    ),
                )
                return 200, reviewed

            return await run_once(session, request, effect)
