"""Incident commands, participation and zone changes with transactional events."""

from dataclasses import dataclass
from typing import Literal
from uuid import UUID, uuid4

from sqlalchemy.ext.asyncio import AsyncSession

from rescuevision_api.core import access
from rescuevision_api.core.auth import AuthServices, Principal
from rescuevision_api.core.errors import (
    ConflictError,
    ForbiddenError,
    InvalidInputError,
    NotFoundError,
)
from rescuevision_api.core.pagination import (
    CursorCodec,
    Page,
    PageQuery,
    Position,
    page_of,
    position,
)
from rescuevision_api.core.refusals import refusals
from rescuevision_api.events.schemas import (
    EventPayload,
    IncidentUpdated,
    NewEvent,
    ParticipationChanged,
    ToEveryone,
    ZoneChanged,
)
from rescuevision_api.events.service import append
from rescuevision_api.incidents import repository as repo
from rescuevision_api.incidents import schemas as m
from rescuevision_api.incidents.repository.roster import answer_agency


async def _writable(
    session: AsyncSession, actor: Principal, incident: UUID, *, lead: bool
) -> access.IncidentScope:
    await repo.serialize(session, incident)
    scope = await access.participating_agency(session, actor, incident)
    if lead and not scope.is_lead:
        raise ForbiddenError("incident_lead_required")
    if scope.status == "CLOSED":
        raise ConflictError("incident_closed")
    return scope


async def _snapshot(session: AsyncSession, incident: UUID) -> m.Summary:
    data = await repo.detail(session, incident)
    if data is None:
        raise NotFoundError("incident_not_found")
    return m.Summary.model_validate(data)


@dataclass(frozen=True, slots=True)
class Operations:
    services: AuthServices
    actor: Principal
    correlation: UUID
    codec: CursorCodec

    async def publish(self, session: AsyncSession, incident: UUID, payload: EventPayload) -> None:
        await append(
            session,
            NewEvent(
                incident_id=incident,
                payload=payload,
                audience=(ToEveryone(),),
                correlation_id=self.correlation,
            ),
        )

    async def incidents(self, query: m.IncidentQuery) -> Page[m.Summary]:
        scope = query.scope("incidents", actor=self.actor.user_id)
        async with self.services.db.as_user(self.actor.user_id) as session:
            rows = await repo.list_incidents(session, query, position(query, scope, self.codec))
        return page_of(
            rows,
            query=query,
            scope=scope,
            codec=self.codec,
            position_of=lambda row: Position(row.id, row.id),
        )

    async def read(self, incident: UUID, query: PageQuery) -> m.Detail:
        scope = query.scope("participants", actor=self.actor.user_id, path={"incident": incident})
        async with self.services.db.as_user(self.actor.user_id) as session:
            data = await repo.detail(session, incident)
            if data is None:
                raise NotFoundError("incident_not_found")
            rows = await repo.participants(
                session, incident, position(query, scope, self.codec), query.limit
            )
        page = page_of(
            rows,
            query=query,
            scope=scope,
            codec=self.codec,
            position_of=lambda row: Position(row.agency_id, row.agency_id),
        )
        return m.Detail(**data, agencies=page.items, next_cursor=page.next_cursor)

    async def declare(self, body: m.IncidentCreate) -> m.Summary:
        agency = self.actor.agency_id
        if agency is None:
            raise ForbiddenError("incident_lead_required")
        async with self.services.db.as_user(self.actor.user_id) as session:
            await repo.serialize(session, None)
            if not await repo.valid_area(session, body.area.geojson()):
                raise InvalidInputError("invalid_geometry")
            found = await repo.overlap(session, body.area.geojson())
            if not body.confirm_overlap and found == "VISIBLE":
                raise ConflictError("incident_overlap")
            if not body.confirm_overlap and found == "HIDDEN":
                raise ConflictError("incident_overlap_undisclosed")
            with refusals():
                incident = await repo.declare(session, body, "INC-" + uuid4().hex.upper())
            await access.participating_agency(session, self.actor, incident)
            result = await _snapshot(session, incident)
            await self.publish(session, incident, IncidentUpdated(status="ACTIVE"))
            await self.publish(
                session, incident, ParticipationChanged(agency_id=agency, status="ACTIVE")
            )
            return result

    async def update(self, incident: UUID, body: m.IncidentEdit | m.Transition) -> m.Summary:
        async with self.services.db.as_user(self.actor.user_id) as session:
            scope = await _writable(session, self.actor, incident, lead=True)
            if isinstance(body, m.Transition):
                if scope.status == body.status:
                    raise ConflictError("incident_status_unchanged")
                await repo.transition(session, incident, body.status)
            else:
                if body.area and not await repo.valid_area(session, body.area.geojson()):
                    raise InvalidInputError("invalid_geometry")
                await repo.edit(session, incident, body)
            result = await _snapshot(session, incident)
            await self.publish(session, incident, IncidentUpdated(status=result.status))
            return result

    async def invite(self, incident: UUID, agency: UUID) -> m.Participant:
        async with self.services.db.as_user(self.actor.user_id) as session:
            await _writable(session, self.actor, incident, lead=True)
            participant = await repo.invite(session, incident, agency, self.correlation)
            if participant is None:
                raise ConflictError("agency_not_invitable")
            await self.publish(
                session, incident, ParticipationChanged(agency_id=agency, status="INVITED")
            )
            return participant

    async def answer(self, incident: UUID, *, accept: bool) -> m.Participant:
        async with self.services.db.as_user(self.actor.user_id) as session:
            await repo.serialize(session, incident)
            with refusals():
                _, result = await answer_agency(
                    session, invitation=None, incident=incident, version=None, accept=accept
                )
            if accept:
                await self.publish(
                    session,
                    incident,
                    ParticipationChanged(agency_id=result.agency_id, status="ACTIVE"),
                )
            return result

    async def withdraw(self, incident: UUID, agency: UUID) -> m.Participant:
        async with self.services.db.as_user(self.actor.user_id) as session:
            # Either the lead ends a support agency's part, or a support agency
            # leaves by itself (OD-11). The event comes first: afterwards the
            # leaving agency can no longer write to the incident.
            own = agency == self.actor.agency_id
            await _writable(session, self.actor, incident, lead=not own)
            await self.publish(
                session, incident, ParticipationChanged(agency_id=agency, status="WITHDRAWN")
            )
            if own:
                with refusals():
                    return await repo.leave(session, incident)
            result = await repo.withdraw(session, incident, agency)
            if result is None:
                raise ConflictError("support_not_participating")
            return result

    async def zones(self, incident: UUID, query: m.ZoneQuery) -> Page[m.Zone]:
        scope = query.scope("zones", actor=self.actor.user_id, path={"incident": incident})
        async with self.services.db.as_user(self.actor.user_id) as session:
            await access.incident_member(session, self.actor, incident)
            rows = await repo.list_zones(
                session, incident, query, position(query, scope, self.codec)
            )
        return page_of(
            rows,
            query=query,
            scope=scope,
            codec=self.codec,
            position_of=lambda row: Position(row.id, row.id),
        )

    async def change_zone(
        self, incident: UUID, zone: UUID | None, body: m.ZoneCreate | m.ZoneEdit | None
    ) -> m.Zone:
        async with self.services.db.as_user(self.actor.user_id) as session:
            await _writable(session, self.actor, incident, lead=False)
            if (
                body
                and body.geom
                and not await repo.covered(session, incident, body.geom.model_dump_json())
            ):
                raise InvalidInputError("zone_outside_incident")
            result = await repo.save_zone(session, incident, zone, body)
            if result is None:
                raise NotFoundError("zone_not_found")
            action: Literal["created", "updated", "deleted"] = (
                "created" if zone is None else "deleted" if body is None else "updated"
            )
            await self.publish(session, incident, ZoneChanged(zone_id=result.id, action=action))
            return result
