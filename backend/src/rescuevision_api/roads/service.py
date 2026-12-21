"""Read and change incident roads under the calling principal."""

from dataclasses import dataclass
from uuid import UUID

from sqlalchemy.ext.asyncio import AsyncSession

from rescuevision_api.core import access
from rescuevision_api.core.auth import AuthServices, Principal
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
from rescuevision_api.core.refusals import refusals
from rescuevision_api.jobs.service import Submission, submit
from rescuevision_api.roads import repository as repo
from rescuevision_api.roads import schemas as m


@dataclass(frozen=True, slots=True)
class Operations:
    services: AuthServices
    actor: Principal
    correlation: UUID
    codec: CursorCodec


@dataclass(frozen=True, slots=True)
class Roads:
    ops: Operations
    incident: UUID

    async def _active(self, session: AsyncSession) -> None:
        scope = await access.participating_agency(session, self.ops.actor, self.incident)
        if scope.status == "CLOSED":
            raise ConflictError("incident_closed")

    async def segments(self, query: m.RoadQuery) -> Page[m.Segment]:
        scope = query.scope(
            "roads.list", actor=self.ops.actor.user_id, path={"incident": self.incident}
        )
        async with self.ops.services.db.as_user(self.ops.actor.user_id) as session:
            await access.incident_member(session, self.ops.actor, self.incident)
            rows = await repo.segments(
                session, self.incident, query, position(query, scope, self.ops.codec)
            )
        return page_of(
            rows,
            query=query,
            scope=scope,
            codec=self.ops.codec,
            position_of=lambda r: Position(r.distance_m or 0.0, r.id),
        )

    async def detail(self, segment: int) -> m.Detail:
        async with self.ops.services.db.as_user(self.ops.actor.user_id) as session:
            await access.incident_member(session, self.ops.actor, self.incident)
            road = await repo.detail(session, self.incident, segment)
            if road is None:
                raise NotFoundError("road_not_found")
            return road

    async def history(self, segment: int, query: PageQuery) -> Page[m.Observation]:
        scope = query.scope(
            "roads.history",
            actor=self.ops.actor.user_id,
            path={"incident": self.incident, "segment": str(segment)},
        )
        async with self.ops.services.db.as_user(self.ops.actor.user_id) as session:
            await access.incident_member(session, self.ops.actor, self.incident)
            rows = await repo.history(
                session, self.incident, segment, position(query, scope, self.ops.codec), query.limit
            )
            if rows is None:
                raise NotFoundError("road_not_found")
        return page_of(
            rows,
            query=query,
            scope=scope,
            codec=self.ops.codec,
            position_of=lambda r: Position(r.observed_at, r.id),
        )

    async def report(self, segment: int, body: m.ObservationInput, key: str) -> Answer:
        request = claim(
            "roads.report", key, path={"incident": self.incident, "segment": segment}, body=body
        )
        async with self.ops.services.db.as_user(self.ops.actor.user_id) as session:
            await self._active(session)

            async def effect() -> tuple[int, m.Reported]:
                state = await repo.state(session, self.incident, segment)
                if state is None:
                    raise NotFoundError("road_not_found")
                if state == "HAZARD_CLOSED":
                    raise ConflictError("road_hazard_closed")
                identifier = await repo.record(session, segment, body)
                if identifier is None:
                    raise InvalidInputError
                # Routing, route warnings and events, as the owner (OD-30).
                with refusals():
                    await repo.apply(session, identifier, self.ops.correlation)
                return 201, m.Reported(observation_id=identifier)

            return await run_once(session, request, effect)

    async def enqueue(self, body: m.ImportInput, key: str) -> m.Accepted:
        request = claim("roads.import", key, path={"incident": self.incident}, body=body)
        async with self.ops.services.db.as_user(self.ops.actor.user_id) as session:
            await self._active(session)

            async def effect() -> tuple[int, m.JobReceipt]:
                source = await repo.source(session, self.incident, body.intent_id)
                if source is None:
                    raise ConflictError("road_import_missing")
                job = await submit(
                    session,
                    Submission(
                        self.incident,
                        self.ops.correlation,
                        "IMPORT_ROADS",
                        {"source": body.source, "media_id": str(source)},
                    ),
                )
                return 202, m.JobReceipt(job_id=job)

            result = await run_once(session, request, effect)
            receipt = m.JobReceipt.model_validate(result.body)
            return m.Accepted(
                job_id=receipt.job_id,
                status_url=f"/api/v1/incidents/{self.incident}/jobs/{receipt.job_id}",
            )
