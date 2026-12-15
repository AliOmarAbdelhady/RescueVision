"""Detection and track reads in the authenticated staff context."""

from dataclasses import dataclass
from uuid import UUID

from rescuevision_api.cases import repository as repo
from rescuevision_api.cases import schemas as m
from rescuevision_api.core import access
from rescuevision_api.core.auth import AuthServices, Principal
from rescuevision_api.core.errors import ForbiddenError, NotFoundError
from rescuevision_api.core.pagination import CursorCodec, Page, Position, page_of, position


@dataclass(frozen=True, slots=True)
class Operations:
    services: AuthServices
    actor: Principal
    correlation: UUID
    codec: CursorCodec

    async def detections(self, incident: UUID, query: m.DetectionQuery) -> Page[m.Detection]:
        scope = query.scope(
            "detections.list", actor=self.actor.user_id, path={"incident": incident}
        )
        async with self.services.db.as_user(self.actor.user_id) as session:
            await access.incident_member(session, self.actor, incident)
            rows = await repo.detections(
                session, incident, query, position(query, scope, self.codec)
            )
        return page_of(
            rows,
            query=query,
            scope=scope,
            codec=self.codec,
            position_of=lambda r: Position(r.detected_at, r.id),
        )

    async def detection(self, incident: UUID, identifier: int) -> m.Detail:
        async with self.services.db.as_user(self.actor.user_id) as session:
            await access.incident_member(session, self.actor, incident)
            row = await repo.detection(session, incident, identifier)
            if not row:
                raise NotFoundError("detection_not_found")
            return row

    async def review(self, incident: UUID, identifier: int, _body: m.Review) -> None:
        async with self.services.db.as_user(self.actor.user_id) as session:
            await access.participating_agency(session, self.actor, incident)
            if not await repo.detection(session, incident, identifier):
                raise NotFoundError("detection_not_found")
            raise ForbiddenError("detection_review_owner_required")

    async def tracks(self, incident: UUID, query: m.TrackQuery) -> Page[m.Track]:
        scope = query.scope("tracks.list", actor=self.actor.user_id, path={"incident": incident})
        async with self.services.db.as_user(self.actor.user_id) as session:
            await access.incident_member(session, self.actor, incident)
            rows = await repo.tracks(session, incident, query, position(query, scope, self.codec))

        def key(row: m.Track) -> Position:
            first = int(query.sort == "priority" and row.movement_state == "STATIONARY")
            return Position(f"{first}|{row.last_seen_at.isoformat()}", row.id)

        return page_of(rows, query=query, scope=scope, codec=self.codec, position_of=key)

    async def track(self, incident: UUID, identifier: UUID) -> m.TrackDetail:
        async with self.services.db.as_user(self.actor.user_id) as session:
            await access.incident_member(session, self.actor, incident)
            row = await repo.track(session, incident, identifier)
            if not row:
                raise NotFoundError("track_not_found")
            return row
