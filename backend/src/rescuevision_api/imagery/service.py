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
    NotFoundError,
    UnavailableError,
)
from rescuevision_api.core.idempotency import Answer, claim, run_once
from rescuevision_api.core.storage import Quarantine
from rescuevision_api.imagery import repository as repo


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
