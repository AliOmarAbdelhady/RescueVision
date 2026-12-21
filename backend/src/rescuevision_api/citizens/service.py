"""Single-use SMS proofs and isolated citizen bearer sessions."""

import asyncio
import secrets
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from dataclasses import dataclass
from typing import Protocol
from uuid import UUID, uuid4

from botocore.exceptions import BotoCoreError, ClientError
from sqlalchemy.ext.asyncio import AsyncSession

from rescuevision_api.citizens import repository as repo
from rescuevision_api.citizens import schemas as m
from rescuevision_api.core import access, tokens
from rescuevision_api.core import upload_models as uploads
from rescuevision_api.core.auth import Principal
from rescuevision_api.core.errors import (
    ConflictError,
    ForbiddenError,
    NotFoundError,
    RateLimitedError,
    UnauthenticatedError,
    UnavailableError,
)
from rescuevision_api.core.idempotency import Answer, claim, run_once
from rescuevision_api.core.pagination import (
    CursorCodec,
    Page,
    PageQuery,
    Position,
    page_of,
    position,
)
from rescuevision_api.core.refusals import refusals
from rescuevision_api.core.storage import Quarantine
from rescuevision_api.core.uow import Database
from rescuevision_api.events.schemas import (
    CaseCreated,
    CaseUpdated,
    CitizenRequestUpdated,
    NewEvent,
    ToEveryone,
    ToPermission,
)
from rescuevision_api.events.service import append


class SmsSender(Protocol):
    async def send_code(self, phone: str, code: str, language: m.Language) -> None: ...


@dataclass(frozen=True, slots=True)
class Actor:
    citizen: UUID
    session: UUID


@dataclass(frozen=True, slots=True)
class Citizens:
    db: Database
    proofs: tokens.TokenHasher
    credentials: tokens.TokenHasher
    sms: SmsSender | None
    storage: Quarantine

    def _proof(self, identifier: UUID, phone: str, code: str) -> bytes:
        return bytes.fromhex(self.proofs.hash(f"{identifier}.{phone}.{code}"))

    async def send(self, body: m.Send, address: str) -> m.Challenge:
        if self.sms is None:
            raise UnavailableError("otp_unavailable")
        identifier = uuid4()
        code = f"{secrets.randbelow(1_000_000):06d}"
        proof = self._proof(identifier, body.phone, code)
        async with self.db.citizen_login() as session:
            if not await repo.issue(session, body, identifier, address, proof):
                raise RateLimitedError(900)
        try:
            async with asyncio.timeout(5):
                await self.sms.send_code(body.phone, code, body.preferred_language)
        except (TimeoutError, OSError):
            raise UnavailableError("otp_unavailable") from None
        return m.Challenge(challenge_id=identifier)

    async def verify(self, body: m.CitizenVerify) -> m.Session:
        proof = self._proof(body.challenge_id, body.phone, body.code)
        secret = tokens.new_secret()
        async with self.db.citizen_login() as session:
            result = await repo.verify(session, body, proof, self.credentials.hash(secret))
        # Failures are raised after commit so the attempt counter cannot roll back.
        if result.outcome == "blocked":
            raise ForbiddenError("citizen_blocked")
        if result.outcome != "ok" or not result.session_id or not result.valid_until:
            raise UnauthenticatedError("invalid_token")
        return m.Session(
            access_token=tokens.compose(result.session_id, secret), expires_at=result.valid_until
        )

    async def authenticate(self, header: str | None) -> Actor:
        scheme, _, value = (header or "").partition(" ")
        presented = tokens.parse(value)
        if scheme.lower() != "bearer" or not presented:
            raise UnauthenticatedError
        async with self.db.citizen_login() as session:
            identifier = await repo.resolve(
                session, presented.row_id, self.credentials.hash(presented.secret)
            )
        if not identifier:
            raise UnauthenticatedError
        return Actor(identifier, presented.row_id)

    @asynccontextmanager
    async def unit(self, actor: Actor) -> AsyncIterator[tuple[AsyncSession, m.CitizenProfile]]:
        async with self.db.as_citizen(actor.citizen) as session:
            profile = await repo.profile(session, actor.session)
            if not profile:
                raise UnauthenticatedError
            yield session, profile

    async def profile(self, actor: Actor) -> m.CitizenProfile:
        async with self.unit(actor) as (_, profile):
            return profile

    async def update(self, actor: Actor, body: m.Preference) -> m.CitizenProfile:
        async with self.unit(actor) as (session, _):
            return await repo.set_language(session, body.preferred_language)

    async def logout(self, actor: Actor) -> m.LoggedOut:
        async with self.unit(actor) as (session, _):
            await repo.logout(session, actor.session)
        return m.LoggedOut()

    async def request_help(self, actor: Actor, body: m.Help, key: str) -> Answer:
        request = claim("citizens.submit", key, body=body)
        async with self.unit(actor) as (session, _):

            async def effect() -> tuple[int, m.HelpReceipt]:
                identifier = await repo.submit(session, body)
                if body.media_ids and not await repo.attach(session, identifier, body.media_ids):
                    raise NotFoundError("upload_not_found")
                return 201, m.HelpReceipt(request_id=identifier)

            return await run_once(session, request, effect)

    async def requests(
        self, actor: Actor, query: m.Query, codec: CursorCodec
    ) -> Page[m.HelpRequest]:
        scope = query.scope("citizens.requests", actor=actor.citizen)
        async with self.unit(actor) as (session, _):
            rows = await repo.requests(session, query, position(query, scope, codec))
        return page_of(
            rows,
            query=query,
            scope=scope,
            codec=codec,
            position_of=lambda r: Position(r.created_at, r.id),
        )

    async def detail(self, actor: Actor, identifier: UUID) -> m.HelpRequest:
        async with self.unit(actor) as (session, _):
            row = await repo.detail(session, identifier)
            if row is None:
                raise NotFoundError("citizen_request_missing")
            return row

    async def _intent(self, session: AsyncSession, identifier: UUID) -> uploads.CitizenIntent:
        row = await repo.intent(session, identifier)
        if row is None:
            raise NotFoundError("upload_not_found")
        if row.status == "PENDING" and row.remaining < 1:
            row.status = "EXPIRED"
        return row

    async def photo(self, actor: Actor, body: m.HelpPhoto, key: str) -> Answer:
        request = claim("citizens.photo", key, body=body)
        async with self.unit(actor) as (session, _):

            async def effect() -> tuple[int, uploads.Receipt]:
                return 201, uploads.Receipt(intent_id=await repo.photo(session, body))

            answer = await run_once(session, request, effect)
            row = await self._intent(session, UUID(answer.body["intent_id"]))
            if row.status != "PENDING":
                raise ConflictError("upload_closed")
            try:
                if body.multipart and not row.s3_upload_id:
                    row.s3_upload_id = await self.storage.begin(
                        row.quarantine_key, row.declared_mime
                    )
                    if not await repo.advance(session, row.intent_id, row.s3_upload_id):
                        raise ConflictError("upload_closed")
                result = self.storage.sign(row)
            except (ClientError, BotoCoreError, OSError) as exc:
                raise UnavailableError from exc
            return Answer(201, result.model_dump(mode="json"), answer.replayed)

    async def status(self, actor: Actor, identifier: UUID) -> uploads.Status:
        async with self.unit(actor) as (session, _):
            row = await self._intent(session, identifier)
            return uploads.Status.model_validate(row.model_dump())

    async def complete(
        self, actor: Actor, identifier: UUID, body: uploads.Complete, key: str
    ) -> uploads.Accepted:
        request = claim("citizens.complete", key, path={"intent": identifier}, body=body)
        async with self.unit(actor) as (session, _):
            row = await self._intent(session, identifier)

            async def effect() -> tuple[int, uploads.Receipt]:
                if row.status != "PENDING":
                    raise ConflictError("upload_closed")
                try:
                    await self.storage.complete(row, body)
                except (ClientError, BotoCoreError, OSError) as exc:
                    raise UnavailableError from exc
                if not await repo.advance(session, identifier, None):
                    raise ConflictError("upload_closed")
                return 202, uploads.Receipt(intent_id=identifier)

            await run_once(session, request, effect)
            return uploads.Accepted(
                intent_id=identifier,
                status_url=f"/api/v1/citizen/media/upload-intents/{identifier}",
            )


@dataclass(frozen=True, slots=True)
class Intake:
    db: Database
    actor: Principal
    correlation: UUID
    codec: CursorCodec

    storage: Quarantine

    async def download(self, media: UUID) -> m.MediaDownload:
        async with self.db.as_user(self.actor.user_id) as session:
            key = await repo.media_key(session, media)
            if key is None:
                raise NotFoundError("media_missing")
        lifetime = 60
        try:
            return m.MediaDownload(url=self.storage.download(key, lifetime), expires_in=lifetime)
        except (ClientError, BotoCoreError, OSError) as exc:
            raise UnavailableError from exc

    def _platform(self) -> None:
        if not self.actor.is_platform_admin:
            raise ForbiddenError("permission_denied")

    async def unmatched(self, query: m.UnmatchedQuery) -> Page[m.Unmatched]:
        """Requests outside every incident area, for the platform admin only (OD-04)."""
        self._platform()
        scope = query.scope("citizens.unmatched", actor=self.actor.user_id)
        async with self.db.as_user(self.actor.user_id) as session:
            rows = await repo.unmatched(session, query, position(query, scope, self.codec))
        return page_of(
            rows,
            query=query,
            scope=scope,
            codec=self.codec,
            position_of=lambda r: Position(r.created_at, r.id),
        )

    async def triage(self, request: UUID, body: m.AssignIncident | m.RejectUnmatched) -> m.Triaged:
        self._platform()
        incident = body.incident_id if isinstance(body, m.AssignIncident) else None
        reason = body.reason if isinstance(body, m.RejectUnmatched) else None
        async with self.db.as_user(self.actor.user_id) as session:
            with refusals():
                status = await repo.triage(session, request, incident, reason, self.correlation)
        return m.Triaged(request_id=request, status=status, incident_id=incident)

    async def requests(self, incident: UUID, query: m.StaffQuery) -> Page[m.Intake]:
        scope = query.scope(
            "citizens.intake", actor=self.actor.user_id, path={"incident": incident}
        )
        async with self.db.as_user(self.actor.user_id) as session:
            await access.incident_member(session, self.actor, incident)
            rows = await repo.intake(session, incident, query, position(query, scope, self.codec))
        return page_of(
            rows,
            query=query,
            scope=scope,
            codec=self.codec,
            position_of=lambda r: Position(r.created_at, r.id),
        )

    async def detail(self, incident: UUID, request: UUID) -> m.IntakeDetail:
        async with self.db.as_user(self.actor.user_id) as session:
            await access.incident_member(session, self.actor, incident)
            row = await repo.inspect_request(session, incident, request)
            if row is None:
                raise NotFoundError("citizen_request_missing")
            return row

    async def decide(
        self,
        incident: UUID,
        request: UUID,
        body: m.Reject | m.Duplicate | m.NewCase | m.LinkCase | m.AsHazard | m.AsRoadObservation,
    ) -> m.Decision:
        async with self.db.as_user(self.actor.user_id) as session:
            scope = await access.participating_agency(session, self.actor, incident)
            if scope.status == "CLOSED":
                raise ConflictError("incident_closed")
            current = await repo.lock_request(session, incident, request)
            if current is None:
                raise NotFoundError("citizen_request_missing")
            if current not in ("RECEIVED", "VERIFYING"):
                raise ConflictError("citizen_request_decided")
            if isinstance(body, m.AsHazard | m.AsRoadObservation):
                # One step in the database: the target, its effects and the
                # decision; no staff role may write a citizen's source (OD-31).
                with refusals():
                    result = await repo.convert_to_target(session, request, body, self.correlation)
                await self._decided(session, incident, result)
                return result
            if isinstance(body, m.Reject):
                result = m.Decision(request_id=request, status="REJECTED")
            elif isinstance(body, m.Duplicate):
                result = m.Decision(request_id=request, status="DUPLICATE")
            else:
                case = await repo.convert(session, incident, request, body)
                if not case:
                    raise ConflictError("citizen_link_invalid")
                result = m.Decision(
                    request_id=request,
                    status="CONVERTED" if isinstance(body, m.NewCase) else "VERIFIED",
                    case_id=case,
                )
                event = (
                    CaseCreated(case_id=case)
                    if isinstance(body, m.NewCase)
                    else CaseUpdated(case_id=case)
                )
                await append(
                    session,
                    NewEvent(
                        incident_id=incident,
                        payload=event,
                        audience=(ToEveryone(),),
                        correlation_id=self.correlation,
                    ),
                )
            if not await repo.decide(session, result, body):
                raise ConflictError("citizen_link_invalid")
            await self._decided(session, incident, result)
            return result

    async def _decided(self, session: AsyncSession, incident: UUID, result: m.Decision) -> None:
        await append(
            session,
            NewEvent(
                incident_id=incident,
                payload=CitizenRequestUpdated(
                    citizen_request_id=result.request_id, status=result.status
                ),
                audience=(ToPermission(permission="case.verify"),),
                correlation_id=self.correlation,
            ),
        )

    async def history(self, citizen: UUID, query: PageQuery) -> Page[m.HelpRequest]:
        """What a citizen asked and how it ended; no place, text or photos (OD-05)."""
        scope = query.scope("citizens.history", actor=self.actor.user_id, path={"citizen": citizen})
        async with self.db.as_user(self.actor.user_id) as session:
            with refusals():
                rows = await repo.history(
                    session, citizen, position(query, scope, self.codec), query.limit + 1
                )
        return page_of(
            rows,
            query=query,
            scope=scope,
            codec=self.codec,
            position_of=lambda r: Position(r.created_at, r.id),
        )

    async def set_blocked(self, citizen: UUID, reason: str | None, *, blocked: bool) -> m.Standing:
        async with self.db.as_user(self.actor.user_id) as session:
            with refusals():
                since = await repo.set_blocked(session, citizen, reason, blocked=blocked)
        return m.Standing(citizen_id=citizen, is_blocked=blocked, blocked_at=since)
