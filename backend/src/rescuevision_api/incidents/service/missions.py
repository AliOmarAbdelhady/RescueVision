"""Mission state transitions and assignment rules. Commands serialize per incident."""

from dataclasses import dataclass
from uuid import UUID, uuid4

from sqlalchemy.ext.asyncio import AsyncSession

from rescuevision_api.core import access
from rescuevision_api.core.errors import (
    ConflictError,
    ForbiddenError,
    InvalidInputError,
    NotFoundError,
)
from rescuevision_api.core.idempotency import Answer, claim, run_once
from rescuevision_api.core.pagination import Page, PageQuery, Position, page_of, position
from rescuevision_api.core.refusals import refusals
from rescuevision_api.events.schemas import (
    AssignmentCreated,
    AssignmentResponded,
    EventPayload,
    MissionCreated,
    MissionUpdated,
    NewEvent,
    ToAgency,
)
from rescuevision_api.events.service import append
from rescuevision_api.incidents import mission_models as m
from rescuevision_api.incidents import repository as incidents
from rescuevision_api.incidents.repository import missions as repo
from rescuevision_api.incidents.repository import roster
from rescuevision_api.incidents.service import Operations, _writable


@dataclass(frozen=True, slots=True)
class Target:
    incident: UUID
    mission: UUID

    async def load(self, session: AsyncSession) -> m.Mission:
        found = await repo.one(session, self.incident, self.mission)
        if found is None:
            raise NotFoundError("mission_not_found")
        return found


async def _validate_target(session: AsyncSession, incident: UUID, body: m.Create | m.Edit) -> None:
    if body.target_zone_id and not await repo.has_zone(session, incident, body.target_zone_id):
        raise InvalidInputError("mission_target_invalid")
    if body.target_geom and not await incidents.covered(
        session, incident, body.target_geom.model_dump_json()
    ):
        raise InvalidInputError("mission_target_invalid")


async def _publish(
    session: AsyncSession, ops: Operations, item: m.Mission, payload: EventPayload
) -> None:
    await append(
        session,
        NewEvent(
            incident_id=item.incident_id,
            payload=payload,
            audience=(ToAgency(agency=item.agency_id),),
            correlation_id=ops.correlation,
        ),
    )


async def _status(
    session: AsyncSession, ops: Operations, item: m.Mission, state: m.State, note: str | None = None
) -> None:
    await repo.change_status(session, item.id, state, note)
    await _publish(session, ops, item, MissionUpdated(mission_id=item.id, status=state))


def _transition(item: m.Mission, body: m.StatusChange, *, commander: bool) -> None:
    if body.status == "CANCELLED":
        if not commander:
            raise ForbiddenError("mission_cancel_forbidden")
        if item.status == "IN_PROGRESS" and not body.note:
            raise InvalidInputError("cancellation_note_required")
        if item.status in ("PLANNED", "ASSIGNED", "IN_PROGRESS"):
            return
    if (item.status, body.status) not in {
        ("ASSIGNED", "IN_PROGRESS"),
        ("IN_PROGRESS", "COMPLETED"),
    }:
        raise ConflictError("mission_transition")


@dataclass(frozen=True, slots=True)
class Missions:
    ops: Operations

    async def listing(
        self, incident: UUID | None, query: m.MissionQuery, *, personal: bool = False
    ) -> Page[m.Mission]:
        actor = self.ops.actor
        scope = query.scope(
            "mine" if personal else "missions", actor=actor.user_id, path={"incident": incident}
        )
        async with self.ops.services.db.as_user(actor.user_id) as session:
            if incident:
                await access.incident_member(session, actor, incident)
            rows = await repo.listed(
                session, incident, query, position(query, scope, self.ops.codec)
            )
        return page_of(
            rows,
            query=query,
            scope=scope,
            codec=self.ops.codec,
            position_of=lambda r: Position(r.id, r.id),
        )

    async def read(self, target: Target, query: PageQuery) -> m.Detail:
        actor = self.ops.actor
        scope = query.scope("assignments", actor=actor.user_id, path={"mission": target.mission})
        async with self.ops.services.db.as_user(actor.user_id) as session:
            await access.incident_member(session, actor, target.incident)
            item = await repo.detail(
                session,
                target.incident,
                target.mission,
                position(query, scope, self.ops.codec),
                query.limit,
            )
            if item is None:
                raise NotFoundError("mission_not_found")
        page = page_of(
            item.assignments,
            query=query,
            scope=scope,
            codec=self.ops.codec,
            position_of=lambda r: Position(r.id, r.id),
        )
        return item.model_copy(update={"assignments": page.items, "next_cursor": page.next_cursor})

    async def history(self, target: Target, query: PageQuery) -> Page[m.History]:
        actor = self.ops.actor
        scope = query.scope("history", actor=actor.user_id, path={"mission": target.mission})
        async with self.ops.services.db.as_user(actor.user_id) as session:
            await access.incident_member(session, actor, target.incident)
            rows = await repo.history(
                session,
                target.incident,
                target.mission,
                position(query, scope, self.ops.codec),
                query.limit,
            )
            if not rows:
                await target.load(session)
        return page_of(
            rows,
            query=query,
            scope=scope,
            codec=self.ops.codec,
            position_of=lambda r: Position(r.id, r.id),
        )

    async def _owned(self, session: AsyncSession, target: Target) -> m.Mission:
        await _writable(session, self.ops.actor, target.incident, lead=False)
        item = await target.load(session)
        access.authoring_agency(self.ops.actor, item.agency_id)
        if item.status in ("COMPLETED", "CANCELLED"):
            raise ConflictError("mission_transition")
        return item

    async def save(
        self, incident: UUID, body: m.Create | m.Edit, mission: UUID | None = None
    ) -> m.Mission:
        target = Target(incident, mission or uuid4())
        async with self.ops.services.db.as_user(self.ops.actor.user_id) as session:
            if mission:
                await self._owned(session, target)
            else:
                await _writable(session, self.ops.actor, incident, lead=False)
            await _validate_target(session, incident, body)
            await repo.save(session, incident, target.mission, body)
            item = await target.load(session)
            payload = (
                MissionUpdated(mission_id=item.id, status=item.status)
                if mission
                else MissionCreated(mission_id=item.id)
            )
            await _publish(session, self.ops, item, payload)
            return item

    async def assign(self, target: Target, body: m.Assign) -> m.Assignment:
        async with self.ops.services.db.as_user(self.ops.actor.user_id) as session:
            item = await self._owned(session, target)
            if item.status not in ("PLANNED", "ASSIGNED"):
                raise ConflictError("mission_transition")
            missing = await roster.without_access(
                session, target.incident, body.team_id, body.user_id
            )
            if missing and not body.grant_access:
                raise ConflictError("assignee_access_missing")
            with refusals():
                if missing:
                    await roster.grant_all(session, target.incident, missing)
                added = await repo.assign(session, item.id, body)
            if added is None:
                raise ConflictError("assignment_unavailable")
            await repo.notify(session, added.id, self.ops.correlation, declined=False)
            await _publish(
                session,
                self.ops,
                item,
                AssignmentCreated(mission_id=item.id, assignment_id=added.id),
            )
            if item.status == "PLANNED":
                await _status(session, self.ops, item, "ASSIGNED")
            return added

    async def release(self, target: Target, assignment: UUID) -> m.Receipt:
        async with self.ops.services.db.as_user(self.ops.actor.user_id) as session:
            item = await self._owned(session, target)
            if not await repo.release(session, item.id, assignment):
                raise ConflictError("assignment_unavailable")
            if item.status == "ASSIGNED" and not await repo.remaining(session, item.id):
                await _status(session, self.ops, item, "PLANNED")
                item.status = "PLANNED"
            else:
                await _publish(
                    session, self.ops, item, MissionUpdated(mission_id=item.id, status=item.status)
                )
            return m.Receipt(mission_id=item.id, status=item.status, assignment_id=assignment)

    async def change_status(self, target: Target, body: m.StatusChange, key: str) -> Answer:
        actor = self.ops.actor
        request = claim(
            "missions.status",
            key,
            path={"incident": target.incident, "mission": target.mission},
            body=body,
        )
        async with self.ops.services.db.as_user(actor.user_id) as session:
            await _writable(session, actor, target.incident, lead=False)
            item = await target.load(session)
            commander = actor.can("mission.create") and actor.agency_id == item.agency_id
            if not commander:
                await access.own_mission(session, actor, target.incident, target.mission)

            async def effect() -> tuple[int, m.Receipt]:
                _transition(item, body, commander=commander)
                if body.status == "CANCELLED":
                    await repo.release(session, item.id, None)
                await _status(session, self.ops, item, body.status, body.note)
                return 200, m.Receipt(mission_id=item.id, status=body.status)

            return await run_once(session, request, effect)

    async def answer(self, target: Target, assignment: UUID, body: m.Response, key: str) -> Answer:
        actor = self.ops.actor
        request = claim(
            "assignments.respond",
            key,
            path={"incident": target.incident, "mission": target.mission, "assignment": assignment},
            body=body,
        )
        async with self.ops.services.db.as_user(actor.user_id) as session:
            await _writable(session, actor, target.incident, lead=False)
            item = await target.load(session)

            async def effect() -> tuple[int, m.Receipt]:
                await access.own_mission(session, actor, target.incident, item.id)
                if item.status != "ASSIGNED" or not await repo.respond(
                    session, item.id, assignment, body
                ):
                    raise ConflictError("assignment_not_pending")
                if body.response == "DECLINED":
                    await repo.notify(session, assignment, self.ops.correlation, declined=True)
                    # The person who declined no longer reaches the mission (OD-43).
                    if await repo.reopen_declined(session, assignment):
                        item.status = "PLANNED"
                        await _publish(
                            session,
                            self.ops,
                            item,
                            MissionUpdated(mission_id=item.id, status="PLANNED"),
                        )
                await _publish(
                    session,
                    self.ops,
                    item,
                    AssignmentResponded(
                        mission_id=item.id, assignment_id=assignment, response=body.response
                    ),
                )
                return 200, m.Receipt(
                    mission_id=item.id,
                    status=item.status,
                    assignment_id=assignment,
                    response=body.response,
                )

            return await run_once(session, request, effect)
