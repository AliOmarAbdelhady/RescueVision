"""Business rules and the transaction; the only module other domains may import (B1)."""

from dataclasses import dataclass
from typing import Literal
from uuid import UUID

from botocore.exceptions import BotoCoreError, ClientError
from sqlalchemy.ext.asyncio import AsyncSession

from rescuevision_api.core import access
from rescuevision_api.core import upload_models as m
from rescuevision_api.core.auth import AuthServices, Principal
from rescuevision_api.core.errors import (
    ConflictError,
    ForbiddenError,
    InvalidInputError,
    NotFoundError,
    UnavailableError,
)
from rescuevision_api.core.idempotency import Answer, claim, run_once
from rescuevision_api.core.pagination import (
    CursorCodec,
    Page,
    Position,
    page_of,
    position,
)
from rescuevision_api.core.storage import Quarantine
from rescuevision_api.imagery import repository as repo
from rescuevision_api.imagery import schemas as c
from rescuevision_api.jobs import service as jobs


@dataclass(frozen=True, slots=True)
class Scope:
    kind: Literal["media", "capture", "import"]
    incident: UUID | None = None
    capture: UUID | None = None

    def matches(self, row: m.Intent) -> bool:
        if self.kind == "media":
            return row.purpose in ("CASE_PHOTO", "SOS_PHOTO", "HAZARD_PHOTO")
        if self.incident != row.incident_id:
            return False
        if self.kind == "capture":
            return self.capture == row.session_id and row.purpose == "CAPTURE_IMAGE"
        return row.purpose in ("BASE_MAP_IMPORT", "RASTER_PRODUCT")


@dataclass(frozen=True, slots=True)
class Uploads:
    services: AuthServices
    actor: Principal
    storage: Quarantine

    async def _admit(self, session: AsyncSession, incident: UUID, purpose: str) -> None:
        scope = await access.participating_agency(session, self.actor, incident)
        if scope.status == "CLOSED":
            raise ConflictError("incident_closed")
        allowed = {
            "HAZARD_PHOTO": self.actor.can("hazard.report"),
            "CASE_PHOTO": self.actor.can("case.update") or self.actor.can("case.verify"),
            "SOS_PHOTO": self.actor.can("sos.raise"),
            "CAPTURE_IMAGE": self.actor.can("imagery.upload"),
            "RASTER_PRODUCT": self.actor.can("analysis.run"),
            "BASE_MAP_IMPORT": self.actor.can("analysis.run"),
        }
        if not allowed.get(purpose):
            raise ForbiddenError("forbidden")

    async def _load(self, session: AsyncSession, scope: Scope, identifier: UUID) -> m.Intent:
        row = await repo.lookup(session, identifier)
        if not row or not scope.matches(row):
            raise NotFoundError("upload_not_found")
        return row

    async def create(self, scope: Scope, body: m.Photo | m.Capture | m.Import, key: str) -> Answer:
        incident = body.incident_id if isinstance(body, m.Photo) else scope.incident
        if incident is None:
            raise NotFoundError("incident_not_found")
        purpose = "CAPTURE_IMAGE" if isinstance(body, m.Capture) else body.purpose
        request = claim(
            "uploads.create", key, path={"incident": incident, "session": scope.capture}, body=body
        )
        async with self.services.db.as_user(self.actor.user_id) as session:
            await self._admit(session, incident, purpose)
            if scope.capture and not await repo.capture_open(session, incident, scope.capture):
                raise NotFoundError("upload_not_found")

            async def effect() -> tuple[int, m.Receipt]:
                identifier = await repo.create(session, incident, scope.capture, body)
                return 201, m.Receipt(intent_id=identifier)

            answer = await run_once(session, request, effect)
            identifier = UUID(answer.body["intent_id"])
            await repo.lock(session, identifier)
            row = await self._load(session, scope, identifier)
            if row.status != "PENDING" or row.remaining < 1:
                raise ConflictError("upload_closed")
            try:
                if (
                    body.multipart or body.size_bytes > m.MULTIPART_THRESHOLD
                ) and not row.s3_upload_id:
                    row.s3_upload_id = await self.storage.begin(
                        row.quarantine_key, row.declared_mime
                    )
                    await repo.multipart(session, identifier, row.s3_upload_id)
                result = self.storage.sign(row)
            except (ClientError, BotoCoreError, OSError) as exc:
                raise UnavailableError("unavailable") from exc
            return Answer(201, result.model_dump(mode="json"), answer.replayed)

    async def status(self, scope: Scope, identifier: UUID) -> m.Status:
        async with self.services.db.as_user(self.actor.user_id) as session:
            row = await self._load(session, scope, identifier)
            await access.incident_member(session, self.actor, row.incident_id)
            if row.status == "PENDING" and row.remaining < 1:
                row.status = "EXPIRED"
            return m.Status.model_validate(row.model_dump())

    async def complete(self, scope: Scope, identifier: UUID, body: m.Complete, key: str) -> Answer:
        request = claim("uploads.complete", key, path={"intent": identifier}, body=body)
        async with self.services.db.as_user(self.actor.user_id) as session:
            await repo.lock(session, identifier)
            row = await self._load(session, scope, identifier)
            await self._admit(session, row.incident_id, row.purpose)

            async def effect() -> tuple[int, m.Receipt]:
                if row.status != "PENDING" or row.remaining < 1:
                    raise ConflictError("upload_closed")
                if row.session_id and not await repo.capture_open(
                    session, row.incident_id, row.session_id
                ):
                    raise ConflictError("upload_closed")
                try:
                    await self.storage.complete(row, body)
                except (ClientError, BotoCoreError, OSError) as exc:
                    raise UnavailableError("unavailable") from exc
                if not await repo.complete(session, identifier):
                    raise ConflictError("upload_closed")
                return 202, m.Receipt(intent_id=identifier)

            return await run_once(session, request, effect)


@dataclass(frozen=True, slots=True)
class Inventory:
    services: AuthServices
    actor: Principal
    storage: Quarantine
    codec: CursorCodec

    async def captures(self, incident: UUID, q: c.CaptureQuery) -> Page[c.CaptureSession]:
        scope = q.scope("imagery.captures", actor=self.actor.user_id, path={"incident": incident})
        async with self.services.db.as_user(self.actor.user_id) as session:
            await access.incident_member(session, self.actor, incident)
            rows = await repo.captures(session, incident, q, position(q, scope, self.codec))
        return page_of(
            rows,
            query=q,
            scope=scope,
            codec=self.codec,
            position_of=lambda row: Position(row.created_at, row.id),
        )

    async def create(self, incident: UUID, body: c.CaptureIn) -> c.CaptureSession:
        async with self.services.db.as_user(self.actor.user_id) as session:
            membership = await access.participating_agency(session, self.actor, incident)
            if membership.status == "CLOSED":
                raise ConflictError("incident_closed")
            result = await repo.create_capture(session, incident, body)
            if not result:
                raise NotFoundError("mission_not_found")
            return result

    async def summary(self, incident: UUID, capture: UUID) -> c.CaptureSummary:
        async with self.services.db.as_user(self.actor.user_id) as session:
            await access.incident_member(session, self.actor, incident)
            row = await repo.summary(session, incident, capture)
            if not row:
                raise NotFoundError("capture_missing")
            return row

    async def images(self, incident: UUID, capture: UUID, q: c.ImageQuery) -> Page[c.CaptureImage]:
        scope = q.scope(
            "imagery.images",
            actor=self.actor.user_id,
            path={"incident": incident, "capture": capture},
        )
        async with self.services.db.as_user(self.actor.user_id) as session:
            await access.incident_member(session, self.actor, incident)
            rows = await repo.images(session, incident, capture, q, position(q, scope, self.codec))
            if not rows and not await repo.summary(session, incident, capture):
                raise NotFoundError("capture_missing")
        return page_of(
            rows,
            query=q,
            scope=scope,
            codec=self.codec,
            position_of=lambda row: Position(row.id, row.id),
        )

    async def image(self, incident: UUID, identifier: UUID, *, download: bool) -> c.ImageDetail:
        async with self.services.db.as_user(self.actor.user_id) as session:
            await access.incident_member(session, self.actor, incident)
            result = await repo.image(session, incident, identifier)
            if not result:
                raise NotFoundError("image_missing")
        image, key = result
        url = None
        if download:
            if key != f"incidents/{incident}/captures/{image.session_id}/raw/{image.id}":
                raise NotFoundError("image_missing")
            try:
                url = self.storage.download(key, 60)
            except (ClientError, BotoCoreError, OSError) as exc:
                raise UnavailableError from exc
        return c.ImageDetail(**image.model_dump(), download_url=url)

    async def correct(
        self, incident: UUID, identifier: UUID, body: c.Correction | None
    ) -> c.CaptureImage:
        """Supply a missing position, or leave the image out (None), before analysis (OD-25)."""
        async with self.services.db.as_user(self.actor.user_id) as session:
            scope = await access.participating_agency(session, self.actor, incident)
            if scope.status == "CLOSED":
                raise ConflictError("incident_closed")
            state = await repo.lock_image(session, incident, identifier)
            if state is None:
                raise NotFoundError("image_missing")
            if state.analyzed:
                raise ConflictError("image_in_analysis")
            if state.excluded:
                raise ConflictError("image_excluded")
            if body is None:
                await repo.exclude_image(session, identifier)
            elif state.located:
                raise ConflictError("image_position_known")
            else:
                await repo.locate_image(session, identifier, body)
            result = await repo.image(session, incident, identifier)
            if result is None:
                raise NotFoundError("image_missing")
            return result[0]

    async def models(self, q: c.ModelQuery) -> Page[c.Model]:
        scope = q.scope("imagery.models", actor=self.actor.user_id)
        async with self.services.db.as_user(self.actor.user_id) as session:
            rows = await repo.models(session, q, position(q, scope, self.codec))
        return page_of(
            rows,
            query=q,
            scope=scope,
            codec=self.codec,
            position_of=lambda row: Position(row.created_at, row.id),
        )

    def _admin(self) -> None:
        if not self.actor.is_platform_admin:
            raise ForbiddenError("permission_denied")

    async def register(self, body: c.Register) -> c.Model:
        self._admin()
        async with self.services.db.as_user(self.actor.user_id) as session:
            identifier = await repo.register(session, body)
            if not identifier:
                raise ConflictError("model_version_exists")
            return await _model(session, identifier)

    async def edit_model(self, identifier: UUID, body: c.Evidence) -> c.Model:
        self._admin()
        if not body.model_dump(exclude_none=True):
            raise InvalidInputError
        async with self.services.db.as_user(self.actor.user_id) as session:
            await _model(session, identifier)
            if not await repo.edit_model(session, identifier, body):
                raise ConflictError("model_active")
            return await _model(session, identifier)

    async def activate(self, identifier: UUID, revision: str | None = None) -> c.Model:
        self._admin()
        async with self.services.db.as_user(self.actor.user_id) as session:
            candidate = await _model(session, identifier)
            locked = await repo.lock_candidate(session, candidate)
            if locked is None:
                raise NotFoundError("model_missing")
            if revision is not None and locked.revision != revision:
                raise ConflictError
            if not await repo.activate(session, locked):
                raise ConflictError("model_incomplete")
            return await _model(session, identifier)


async def _model(session: AsyncSession, identifier: UUID) -> c.Model:
    row = await repo.model(session, identifier)
    if not row:
        raise NotFoundError("model_missing")
    return row


@dataclass(frozen=True, slots=True)
class Analysis:
    inventory: Inventory
    incident: UUID
    correlation: UUID
    embeddings: bool
    vision: bool

    async def listing(self, q: c.JobQuery) -> Page[c.Job]:
        actor = self.inventory.actor
        codec = self.inventory.codec
        scope = q.scope("imagery.jobs", actor=actor.user_id, path={"incident": self.incident})
        async with self.inventory.services.db.as_user(actor.user_id) as session:
            await access.incident_member(session, actor, self.incident)
            rows = await repo.jobs(session, self.incident, q, position(q, scope, codec))
        return page_of(
            rows,
            query=q,
            scope=scope,
            codec=codec,
            position_of=lambda row: Position(row.queued_at, row.id),
        )

    async def detail(self, identifier: UUID) -> c.JobDetail:
        actor = self.inventory.actor
        async with self.inventory.services.db.as_user(actor.user_id) as session:
            await access.incident_member(session, actor, self.incident)
            row = await repo.job(session, self.incident, identifier)
            if not row:
                raise NotFoundError("job_missing")
            return row

    async def _embed(self, session: AsyncSession, body: c.Analyze) -> UUID:
        if not self.embeddings or body.tasks != ["IMAGE_EMBEDDING"] or body.pre_session_id:
            raise ConflictError("task_disabled")
        if body.building_id is not None:
            selected = await repo.crop_input(
                session, self.incident, body.session_id, body.building_id
            )
            if not selected:
                raise ConflictError("analysis_input_missing")
            raster, model_id = selected
            return await jobs.submit(
                session,
                jobs.Submission(
                    self.incident,
                    self.correlation,
                    "EMBED",
                    {
                        "model_id": str(model_id),
                        "raster_id": str(raster),
                        "building_id": str(body.building_id),
                        "tasks": ["IMAGE_EMBEDDING"],
                    },
                    body.session_id,
                ),
            )
        model, count = await repo.embedding_input(session, self.incident, body.session_id)
        if not model or not 1 <= count <= 512:
            raise ConflictError("analysis_input_missing")
        return await jobs.submit(
            session,
            jobs.Submission(
                self.incident,
                self.correlation,
                "EMBED",
                {"model_id": str(model), "tasks": ["IMAGE_EMBEDDING"]},
                body.session_id,
            ),
        )

    async def _detect(self, session: AsyncSession, body: c.Analyze) -> UUID:
        if not self.vision:
            raise ConflictError("task_disabled")
        model, count, skipped = await repo.vision_input(session, self.incident, body.session_id)
        if not model:
            raise ConflictError("task_disabled")
        if not 1 <= count <= 512:
            raise ConflictError("vision_input_missing")
        return await jobs.submit(
            session,
            jobs.Submission(
                self.incident,
                self.correlation,
                "ANALYZE",
                {
                    "model_id": str(model),
                    "tasks": ["PERSON_DETECTION"],
                    "skipped_low_resolution": skipped,
                },
                body.session_id,
            ),
        )

    async def _submit(self, session: AsyncSession, body: c.Analyze) -> UUID:
        if body.building_id is not None and body.job_type != "EMBED":
            raise ConflictError("task_disabled")
        if (
            body.job_type == "ANALYZE"
            and body.tasks == ["PERSON_DETECTION"]
            and not body.pre_session_id
        ):
            return await self._detect(session, body)
        if body.job_type == "EMBED":
            return await self._embed(session, body)
        if body.job_type == "STITCH":
            raise ConflictError("job_type_disabled")
        if (
            body.job_type != "ANALYZE"
            or body.tasks != ["DAMAGE_CLASSIFICATION"]
            or body.pre_session_id
        ):
            raise ConflictError("task_disabled")
        selected = await repo.damage_input(session, self.incident, body.session_id)
        if not selected:
            raise ConflictError("analysis_input_missing")
        raster, model = selected
        if not model:
            raise ConflictError("task_disabled")
        return await jobs.submit(
            session,
            jobs.Submission(
                self.incident,
                self.correlation,
                "ANALYZE",
                {
                    "raster_id": str(raster),
                    "model_id": str(model),
                    "tasks": ["DAMAGE_CLASSIFICATION"],
                },
                body.session_id,
            ),
        )

    async def queue(self, key: str, command: c.Analyze | UUID) -> c.AnalysisAccepted:
        actor = self.inventory.actor
        source = command if isinstance(command, UUID) else None
        request = claim(
            "jobs.retry" if source else "jobs.analyze",
            key,
            path={"incident": self.incident, "source": source},
            body=command if isinstance(command, c.Analyze) else None,
        )
        async with self.inventory.services.db.as_user(actor.user_id) as session:
            scope = await access.participating_agency(session, actor, self.incident)
            if scope.status == "CLOSED":
                raise ConflictError("incident_closed")

            async def effect() -> tuple[int, c.JobReceipt]:
                if isinstance(command, UUID):
                    row = await repo.job(session, self.incident, command)
                    if not row:
                        raise NotFoundError("job_missing")
                    if row.job_type == "EMBED" and not self.embeddings:
                        raise ConflictError("task_disabled")
                    if row.job_type not in {
                        "EMBED",
                        "ANALYZE",
                        "IMPORT_ROADS",
                        "IMPORT_BUILDINGS",
                        "REGISTER_RASTER",
                    }:
                        raise ConflictError("job_type_disabled")
                    identifier = await jobs.retry(session, self.incident, command, self.correlation)
                else:
                    identifier = await self._submit(session, command)
                return 202, c.JobReceipt(job_id=identifier)

            result = await run_once(session, request, effect)
            receipt = c.JobReceipt.model_validate(result.body)
            return c.AnalysisAccepted(
                job_id=receipt.job_id,
                status_url=f"/api/v1/incidents/{self.incident}/jobs/{receipt.job_id}",
            )
