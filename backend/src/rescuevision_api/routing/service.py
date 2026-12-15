"""Plan for the caller's vehicle. Recompute and lock the chosen edges on save."""

from dataclasses import dataclass
from uuid import UUID

from sqlalchemy.exc import DBAPIError
from sqlalchemy.ext.asyncio import AsyncSession

from rescuevision_api.core import access
from rescuevision_api.core.auth import AuthServices, Principal
from rescuevision_api.core.errors import ConflictError, NotFoundError, UnavailableError
from rescuevision_api.core.pagination import CursorCodec, Page, Position, page_of, position
from rescuevision_api.events.schemas import NewEvent, RoutePlanned, ToAgency
from rescuevision_api.events.service import append
from rescuevision_api.routing import repository as repo
from rescuevision_api.routing import schemas as m


async def _plan(
    session: AsyncSession, incident: UUID, body: m.Request
) -> tuple[m.Endpoints, list[m.Option]]:
    pair = await repo.endpoints(session, incident, body)
    if pair is None:
        raise NotFoundError("route_context_missing")
    try:
        return pair, await repo.options(session, incident, pair, body.algorithm)
    except DBAPIError as exc:
        if getattr(exc.orig, "sqlstate", None) == "57014":
            raise UnavailableError("routing_busy") from exc
        raise


async def _detail(session: AsyncSession, incident: UUID, route: UUID) -> m.Detail:
    row = await repo.detail(session, incident, route)
    if row is None:
        raise NotFoundError("route_not_found")
    return row


@dataclass(frozen=True, slots=True)
class Operations:
    services: AuthServices
    actor: Principal
    correlation: UUID
    codec: CursorCodec

    async def _active(self, session: AsyncSession, incident: UUID) -> None:
        scope = await access.participating_agency(session, self.actor, incident)
        if scope.status == "CLOSED":
            raise ConflictError("incident_closed")

    async def plan(self, incident: UUID, body: m.Request) -> m.Plan:
        async with self.services.db.as_user(self.actor.user_id) as session:
            await self._active(session, incident)
            pair, options = await _plan(session, incident, body)
            blocks = [] if options else await repo.blockers(session, incident, pair.max_depth)
            return m.Plan(options=options, blocking_segments=blocks)

    async def save(self, incident: UUID, body: m.Save) -> m.Detail:
        async with self.services.db.as_user(self.actor.user_id) as session:
            await self._active(session, incident)
            if (
                not self.actor.agency_id
                or not body.mission_id
                or not await repo.lock(session, incident, body)
            ):
                raise ConflictError("route_changed")
            pair, options = await _plan(session, incident, body)
            choice = next(
                (o for o in options if o.rank == body.rank and o.segment_ids == body.segment_ids),
                None,
            )
            if choice is None:
                raise ConflictError("route_changed")
            identifier = await repo.save(session, incident, body, pair, choice)
            await append(
                session,
                NewEvent(
                    incident_id=incident,
                    correlation_id=self.correlation,
                    audience=(ToAgency(agency=self.actor.agency_id),),
                    payload=RoutePlanned(mission_id=body.mission_id, route_id=identifier),
                ),
            )
            return await _detail(session, incident, identifier)

    async def list_routes(self, incident: UUID, query: m.RouteQuery) -> Page[m.Summary]:
        scope = query.scope("routes.list", actor=self.actor.user_id, path={"incident": incident})
        async with self.services.db.as_user(self.actor.user_id) as session:
            await access.incident_member(session, self.actor, incident)
            rows = await repo.routes(session, incident, query, position(query, scope, self.codec))
        return page_of(
            rows,
            query=query,
            scope=scope,
            codec=self.codec,
            position_of=lambda r: Position(r.id, r.id),
        )

    async def detail(self, incident: UUID, route: UUID) -> m.Detail:
        async with self.services.db.as_user(self.actor.user_id) as session:
            await access.incident_member(session, self.actor, incident)
            return await _detail(session, incident, route)

    async def mine(self, mission: UUID) -> m.Detail:
        async with self.services.db.as_user(self.actor.user_id) as session:
            pair = await repo.mission_route(session, mission)
            if pair is None:
                raise NotFoundError("route_not_found")
            incident, route = pair
            await access.own_mission(session, self.actor, incident, mission)
            return await _detail(session, incident, route)
