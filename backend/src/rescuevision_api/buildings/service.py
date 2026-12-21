"""Business rules and the transaction; the only module other domains may import (B1)."""

from dataclasses import dataclass
from uuid import UUID

from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from rescuevision_api.buildings import repository as repo
from rescuevision_api.buildings import schemas as m
from rescuevision_api.core import access
from rescuevision_api.core.auth import Principal
from rescuevision_api.core.errors import (
    ConflictError,
    InvalidInputError,
    NotFoundError,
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
from rescuevision_api.core.uow import Database
from rescuevision_api.events.schemas import (
    AssessmentCreated,
    AssessmentReviewed,
    CostEstimated,
    NewEvent,
    ToEveryone,
)
from rescuevision_api.events.service import append
from rescuevision_api.jobs import service as jobs


@dataclass(frozen=True, slots=True)
class Inventory:
    db: Database
    actor: Principal
    correlation: UUID
    codec: CursorCodec

    async def _write(self, session: AsyncSession, incident: UUID) -> None:
        scope = await access.participating_agency(session, self.actor, incident)
        if scope.status == "CLOSED":
            raise ConflictError("incident_closed")

    async def listing(self, incident: UUID, q: m.Query) -> Page[m.Building]:
        scope = q.scope("buildings.list", actor=self.actor.user_id, path={"incident": incident})
        async with self.db.as_user(self.actor.user_id) as session:
            await access.incident_member(session, self.actor, incident)
            rows = await repo.listing(session, incident, q, position(q, scope, self.codec))
        return page_of(
            rows,
            query=q,
            scope=scope,
            codec=self.codec,
            position_of=lambda row: Position(row.created_at, row.id),
        )

    async def detail(self, incident: UUID, identifier: UUID) -> m.Building:
        async with self.db.as_user(self.actor.user_id) as session:
            await access.incident_member(session, self.actor, incident)
            return await _building(session, incident, identifier)

    async def save(
        self, incident: UUID, body: m.BuildingEdit, identifier: UUID | None = None
    ) -> m.Building:
        if not body.model_dump(exclude_none=True):
            raise InvalidInputError
        async with self.db.as_user(self.actor.user_id) as session:
            await self._write(session, incident)
            saved = await repo.save(session, incident, identifier, body)
            if not saved:
                if identifier:
                    raise NotFoundError("building_missing")
                raise InvalidInputError("invalid_footprint")
            return await _building(session, incident, saved)

    async def imagery(self, incident: UUID, identifier: UUID) -> list[m.BuildingImage]:
        async with self.db.as_user(self.actor.user_id) as session:
            await access.incident_member(session, self.actor, incident)
            await _building(session, incident, identifier)
            return await repo.imagery(session, identifier)

    async def import_map(
        self, incident: UUID, body: m.BuildingImport, key: str
    ) -> m.BuildingAccepted:
        request = claim("buildings.import", key, path={"incident": incident}, body=body)
        async with self.db.as_user(self.actor.user_id) as session:
            await self._write(session, incident)

            async def effect() -> tuple[int, m.Receipt]:
                media = await repo.import_source(session, incident, body.intent_id)
                if not media:
                    raise NotFoundError("upload_not_found")
                job = await jobs.submit(
                    session,
                    jobs.Submission(
                        incident,
                        self.correlation,
                        "IMPORT_BUILDINGS",
                        {"source": body.source, "media_id": str(media)},
                    ),
                )
                return 202, m.Receipt(job_id=job)

            answer = await run_once(session, request, effect)
            job_id = m.Receipt.model_validate(answer.body).job_id
            return m.BuildingAccepted(
                job_id=job_id, status_url=f"/api/v1/incidents/{incident}/jobs/{job_id}"
            )

    async def assessments(
        self, incident: UUID, identifier: UUID, q: PageQuery
    ) -> Page[m.Assessment]:
        scope = q.scope(
            "buildings.assessments",
            actor=self.actor.user_id,
            path={"incident": incident, "building": identifier},
        )
        async with self.db.as_user(self.actor.user_id) as session:
            await access.incident_member(session, self.actor, incident)
            rows = await repo.assessments(
                session, incident, identifier, q, position(q, scope, self.codec)
            )
            if rows is None:
                raise NotFoundError("building_missing")
        return page_of(
            rows,
            query=q,
            scope=scope,
            codec=self.codec,
            position_of=lambda row: Position(row.created_at, row.id),
        )

    async def _emit(
        self,
        session: AsyncSession,
        incident: UUID,
        event: AssessmentCreated | AssessmentReviewed | CostEstimated,
    ) -> None:
        await append(
            session,
            NewEvent(
                incident_id=incident,
                payload=event,
                audience=(ToEveryone(),),
                correlation_id=self.correlation,
            ),
        )

    async def review(
        self, incident: UUID, identifier: UUID, assessment: UUID, body: m.AssessmentReview
    ) -> m.ReviewResult:
        async with self.db.as_user(self.actor.user_id) as session:
            await self._write(session, incident)
            await _building(session, incident, identifier, lock=True)
            row = await repo.review(session, identifier, assessment, body)
            if not row:
                raise ConflictError("assessment_not_pending")
            await self._emit(
                session,
                incident,
                AssessmentReviewed(building_id=identifier, assessment_id=assessment),
            )
            estimate = None
            if body.cost_profile_id:
                estimate = await repo.compute(
                    session, identifier, m.Compute(cost_profile_id=body.cost_profile_id)
                )
                if estimate:
                    await self._emit(
                        session,
                        incident,
                        CostEstimated(building_id=identifier, estimate_id=estimate.id),
                    )
            return m.ReviewResult(assessment=row, estimate=estimate)

    async def propose(self, incident: UUID, identifier: UUID, body: m.Proposal, key: str) -> Answer:
        """A responder's grade waits for a reviewer and is never current by itself (OD-26)."""
        request = claim(
            "buildings.propose", key, path={"incident": incident, "building": identifier}, body=body
        )
        async with self.db.as_user(self.actor.user_id) as session:
            await self._write(session, incident)

            async def effect() -> tuple[int, m.Proposed]:
                await _building(session, incident, identifier)
                assessment = await repo.propose(session, identifier, body)
                await self._emit(
                    session,
                    incident,
                    AssessmentCreated(building_id=identifier, assessment_id=assessment),
                )
                return 201, m.Proposed(assessment_id=assessment)

            return await run_once(session, request, effect)

    async def costs(self, incident: UUID, identifier: UUID, q: PageQuery) -> Page[m.Cost]:
        scope = q.scope(
            "buildings.costs",
            actor=self.actor.user_id,
            path={"incident": incident, "building": identifier},
        )
        async with self.db.as_user(self.actor.user_id) as session:
            await access.incident_member(session, self.actor, incident)
            rows = await repo.costs(
                session, incident, identifier, q, position(q, scope, self.codec)
            )
            if rows is None:
                raise NotFoundError("building_missing")
        return page_of(
            rows,
            query=q,
            scope=scope,
            codec=self.codec,
            position_of=lambda row: Position(row.computed_at, row.id),
        )

    async def compute(self, incident: UUID, identifier: UUID, body: m.Compute) -> m.Cost:
        async with self.db.as_user(self.actor.user_id) as session:
            await self._write(session, incident)
            await _building(session, incident, identifier, lock=True)
            row = await repo.compute(session, identifier, body)
            if not row:
                raise ConflictError("estimate_unavailable")
            await self._emit(
                session, incident, CostEstimated(building_id=identifier, estimate_id=row.id)
            )
            return row

    async def summary(self, incident: UUID, zone: UUID | None) -> list[m.DamageSummary]:
        async with self.db.as_user(self.actor.user_id) as session:
            await access.incident_member(session, self.actor, incident)
            return await repo.summary(session, incident, zone)

    async def profiles(self, q: m.ProfileQuery) -> Page[m.CostProfile]:
        scope = q.scope("buildings.profiles", actor=self.actor.user_id)
        async with self.db.as_user(self.actor.user_id) as session:
            rows = await repo.profiles(session, q, position(q, scope, self.codec))
        return page_of(
            rows,
            query=q,
            scope=scope,
            codec=self.codec,
            position_of=lambda row: Position(row.valid_from, row.id),
        )

    async def profile(self, identifier: UUID) -> m.ProfileDetail:
        async with self.db.as_user(self.actor.user_id) as session:
            return await _profile(session, identifier)

    async def prices(
        self, body: m.NewProfile | m.UpdateProfile, identifier: UUID | None = None
    ) -> m.ProfileDetail:
        if not body.model_dump(exclude_none=True, exclude_defaults=True):
            raise InvalidInputError
        async with self.db.as_user(self.actor.user_id) as session:
            try:
                saved = await repo.prices(session, body, identifier)
            except IntegrityError as exc:
                if getattr(exc.orig, "sqlstate", None) == "23505":
                    raise ConflictError("profile_exists") from exc
                raise
            if not saved:
                if identifier:
                    raise NotFoundError("profile_missing")
                raise ConflictError("profile_exists")
            return await _profile(session, saved)


async def _profile(session: AsyncSession, identifier: UUID) -> m.ProfileDetail:
    result = await repo.profile(session, identifier)
    if not result:
        raise NotFoundError("profile_missing")
    return result


async def _building(
    session: AsyncSession, incident: UUID, identifier: UUID, *, lock: bool = False
) -> m.Building:
    result = await repo.building(session, incident, identifier, lock=lock)
    if not result:
        raise NotFoundError("building_missing")
    return result
