"""Detection and track reads in the authenticated staff context."""

from dataclasses import dataclass
from uuid import UUID

from sqlalchemy.ext.asyncio import AsyncSession

from rescuevision_api.cases import repository as repo
from rescuevision_api.cases import schemas as m
from rescuevision_api.core import access
from rescuevision_api.core.auth import AuthServices, Principal
from rescuevision_api.core.errors import (
    ConflictError,
    ForbiddenError,
    InvalidInputError,
    NotFoundError,
)
from rescuevision_api.core.idempotency import Answer, claim, run_once
from rescuevision_api.core.inputs import Point
from rescuevision_api.core.pagination import CursorCodec, Page, Position, page_of, position
from rescuevision_api.events.schemas import (
    CaseClosed,
    CaseCreated,
    CaseUpdated,
    DetectionReviewed,
    NewEvent,
    ToEveryone,
)
from rescuevision_api.events.service import append


@dataclass(frozen=True, slots=True)
class Target:
    incident: UUID
    identifier: UUID

    @property
    def path(self) -> dict[str, UUID]:
        return {"incident": self.incident, "case": self.identifier}

    async def load(self, session: AsyncSession, *, lock: bool = False) -> m.Case:
        row = await repo.case(session, self.incident, self.identifier, lock=lock)
        if row is None:
            raise NotFoundError("case_missing")
        return row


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

    async def detection(self, incident: UUID, identifier: int) -> m.DetectionDetail:
        async with self.services.db.as_user(self.actor.user_id) as session:
            await access.incident_member(session, self.actor, incident)
            row = await repo.detection(session, incident, identifier)
            if not row:
                raise NotFoundError("detection_not_found")
            return row

    async def review(
        self, incident: UUID, identifier: int, body: m.DetectionReview
    ) -> m.DetectionDetail:
        """Record a person's decision. What the model saw is never changed (A6, OD-07)."""
        async with self.services.db.as_user(self.actor.user_id) as session:
            scope = await access.participating_agency(session, self.actor, incident)
            if scope.status == "CLOSED":
                raise ConflictError("incident_closed")
            if not await repo.review(session, incident, identifier, body):
                raise NotFoundError("detection_not_found")
            await append(
                session,
                NewEvent(
                    incident_id=incident,
                    payload=DetectionReviewed(detection_id=identifier, status=body.decision),
                    audience=(ToEveryone(),),
                    correlation_id=self.correlation,
                ),
            )
            row = await repo.detection(session, incident, identifier)
            if row is None:
                raise NotFoundError("detection_not_found")
            return row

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

    async def cases(self, incident: UUID | None, q: m.CaseQuery | m.Mine) -> Page[m.Case]:
        scope = q.scope(
            "cases.mine" if incident is None else "cases.list",
            actor=self.actor.user_id,
            path={"incident": incident},
        )
        async with self.services.db.as_user(self.actor.user_id) as session:
            if incident is not None:
                await access.incident_member(session, self.actor, incident)
            rows = await repo.cases(
                session,
                q.incident_id if isinstance(q, m.Mine) else incident,
                q,
                position(q, scope, self.codec),
            )
        return page_of(
            rows,
            query=q,
            scope=scope,
            codec=self.codec,
            position_of=lambda row: Position(row.created_at, row.id),
        )

    async def detail(self, target: Target) -> m.Case:
        async with self.services.db.as_user(self.actor.user_id) as session:
            await access.incident_member(session, self.actor, target.incident)
            return await target.load(session)

    async def history(self, target: Target, q: m.EventQuery) -> Page[m.Event]:
        scope = q.scope("cases.history", actor=self.actor.user_id, path=target.path)
        async with self.services.db.as_user(self.actor.user_id) as session:
            await access.incident_member(session, self.actor, target.incident)
            rows = await repo.history(
                session, target.incident, target.identifier, q, position(q, scope, self.codec)
            )
            if rows is None:
                raise NotFoundError("case_missing")
        return page_of(
            rows,
            query=q,
            scope=scope,
            codec=self.codec,
            position_of=lambda row: Position(row.created_at, row.id),
        )

    async def _live(self, session: AsyncSession, incident: UUID) -> None:
        scope = await access.participating_agency(session, self.actor, incident)
        if scope.status == "CLOSED":
            raise ConflictError("incident_closed")

    async def _publish(
        self, session: AsyncSession, incident: UUID, payload: CaseCreated | CaseUpdated | CaseClosed
    ) -> None:
        await append(
            session,
            NewEvent(
                incident_id=incident,
                payload=payload,
                audience=(ToEveryone(),),
                correlation_id=self.correlation,
            ),
        )

    async def _create(
        self,
        session: AsyncSession,
        incident: UUID,
        body: m.CaseReport | m.Convert,
        track: UUID | None,
    ) -> m.CaseReceipt:
        if body.triage and not self.actor.can("case.triage"):
            raise ForbiddenError("permission_denied")
        if body.building_id and not await repo.references(
            session, incident, body.building_id, None
        ):
            raise NotFoundError("case_reference_missing")
        if isinstance(body, m.CaseReport):
            await repo.note(session, body.note)
        identifier = await repo.create_case(session, incident, body, track)
        if not identifier:
            raise ConflictError("case_track_conflict")
        await self._publish(session, incident, CaseCreated(case_id=identifier))
        return m.CaseReceipt(case_id=identifier)

    async def convert(self, incident: UUID, track: UUID, body: m.Convert) -> m.CaseReceipt:
        async with self.services.db.as_user(self.actor.user_id) as session:
            await self._live(session, incident)
            if await repo.track(session, incident, track) is None:
                raise NotFoundError("track_not_found")
            return await self._create(session, incident, body, track)

    async def report(self, incident: UUID, body: m.CaseReport, key: str) -> Answer:
        request = claim("cases.report", key, path={"incident": incident}, body=body)
        async with self.services.db.as_user(self.actor.user_id) as session:
            await self._live(session, incident)

            async def effect() -> tuple[int, m.CaseReceipt]:
                return 201, await self._create(session, incident, body, None)

            return await run_once(session, request, effect)

    async def _access(self, session: AsyncSession, target: Target) -> m.Case:
        await self._live(session, target.incident)
        current = await target.load(session, lock=True)
        if not self.actor.can("case.verify"):
            if not self.actor.can("case.update") or not current.assigned_mission_id:
                raise ForbiddenError("permission_denied")
            await access.own_mission(
                session, self.actor, target.incident, current.assigned_mission_id
            )
        return current

    async def _change(
        self, session: AsyncSession, current: m.Case, body: m.Change
    ) -> m.CaseReceipt:
        identifier = current.id
        _validate(current, body, self.actor)
        event_id = None
        if isinstance(body, (m.NoteEvent, m.PhotoEvent, m.LocationEvent)):
            event_id = await repo.record(session, current, body)
            if event_id is None:
                raise NotFoundError("media_missing")
        else:
            await _references(session, current, body)
            if isinstance(body, (m.CaseVerify, m.SetTriage, m.Progress)):
                await repo.note(session, body.note)
            if not await repo.update_case(session, identifier, body):
                raise ForbiddenError("permission_denied")
            if isinstance(body, m.Patch):
                await repo.record(
                    session, current, m.NoteEvent(event_type="NOTE", note="case.details_updated")
                )
        closed = isinstance(body, m.Progress) and body.status in CLOSED
        payload = CaseClosed(case_id=identifier) if closed else CaseUpdated(case_id=identifier)
        await self._publish(session, current.incident_id, payload)
        return m.CaseReceipt(case_id=identifier, event_id=event_id)

    async def decide(self, target: Target, body: m.CaseVerify | m.CaseAssign) -> m.CaseReceipt:
        async with self.services.db.as_user(self.actor.user_id) as session:
            current = await self._access(session, target)
            return await self._change(session, current, body)

    async def change(self, target: Target, body: m.Change, key: str) -> Answer:
        request = claim("cases." + type(body).__name__.lower(), key, path=target.path, body=body)
        async with self.services.db.as_user(self.actor.user_id) as session:
            current = await self._access(session, target)

            async def effect() -> tuple[int, m.CaseReceipt]:
                receipt = await self._change(session, current, body)
                return 201 if receipt.event_id else 200, receipt

            return await run_once(session, request, effect)

    async def facilities(self, q: m.FacilityQuery) -> Page[m.Facility]:
        scope = q.scope("cases.facilities", actor=self.actor.user_id)
        near = None
        if q.near:
            lon, lat = map(float, q.near.split(","))
            if not (-180 <= lon <= 180 and -90 <= lat <= 90):
                raise InvalidInputError
            near = Point(lon=lon, lat=lat)
        async with self.services.db.as_user(self.actor.user_id) as session:
            rows = await repo.facilities(session, q, position(q, scope, self.codec), near)
        return page_of(
            rows,
            query=q,
            scope=scope,
            codec=self.codec,
            position_of=lambda row: Position(row.distance_m or 0.0, row.id),
        )

    async def save_facility(
        self, body: m.CreateFacility | m.EditFacility, identifier: UUID | None = None
    ) -> m.Facility:
        async with self.services.db.as_user(self.actor.user_id) as session:
            agency = self.actor.agency_id
            if isinstance(body, m.CreateFacility):
                if body.agency_id and body.agency_id != agency and not self.actor.is_platform_admin:
                    raise ForbiddenError("permission_denied")
                agency = body.agency_id or agency
                _capacity(body, None)
            elif identifier:
                existing = await repo.facility(session, identifier, lock=True)
                if not existing:
                    raise NotFoundError("facility_missing")
                if not self.actor.is_platform_admin and existing.agency_id != agency:
                    raise ForbiddenError("permission_denied")
                _capacity(body, existing)
            saved = await repo.save_facility(session, body, agency, identifier)
            result = await repo.facility(session, saved) if saved else None
            if result is None:
                raise NotFoundError("facility_missing")
            return result


CLOSED = {"RESCUED", "DECEASED", "TRANSPORTED", "FALSE_ALARM"}
TRANSITIONS = {
    "DETECTED": {"FALSE_ALARM"},
    "ASSIGNED": {"EN_ROUTE", "ON_SCENE"},
    "EN_ROUTE": {"ON_SCENE"},
    "ON_SCENE": {"RESCUED", "DECEASED"},
    "RESCUED": {"TRANSPORTED"},
}


def _capacity(body: m.CreateFacility | m.EditFacility, existing: m.Facility | None) -> None:
    total, available = body.capacity_total, body.capacity_available
    if existing:
        if not body.model_dump(exclude_none=True):
            raise InvalidInputError
        if total is None:
            total = existing.capacity_total
        if available is None:
            available = existing.capacity_available
    if total is not None and available is not None and available > total:
        raise InvalidInputError("facility_capacity_invalid")


def _validate(current: m.Case, body: m.Change, actor: Principal) -> None:
    if isinstance(body, m.Progress):
        _progress(current, body, actor)
        return
    if current.closed_at:
        raise ConflictError("case_transition_invalid")
    if isinstance(body, m.CaseAssign):
        if not actor.can("mission.assign"):
            raise ForbiddenError("permission_denied")
        if current.status != "VERIFIED":
            raise ConflictError("case_transition_invalid")
    if isinstance(body, m.CaseVerify) and current.status != "DETECTED":
        raise ConflictError("case_transition_invalid")
    if isinstance(body, m.SetTriage) and body.triage == current.triage:
        raise ConflictError("case_transition_invalid")
    if isinstance(body, m.Patch):
        _validate_patch(body, actor)


def _validate_patch(body: m.Patch, actor: Principal) -> None:
    if not body.model_dump(exclude_none=True):
        raise InvalidInputError
    if body.building_id and not actor.can("case.verify"):
        raise ForbiddenError("permission_denied")


def _progress(current: m.Case, body: m.Progress, actor: Principal) -> None:
    if body.status == "FALSE_ALARM" and not actor.can("case.verify"):
        raise ForbiddenError("permission_denied")
    if body.triage and not actor.can("case.triage"):
        raise ForbiddenError("permission_denied")
    if body.status not in TRANSITIONS.get(current.status, set()):
        raise ConflictError("case_transition_invalid")
    if (body.status == "TRANSPORTED") != (body.transported_to_facility_id is not None):
        raise InvalidInputError("case_transport_invalid")


async def _references(session: AsyncSession, current: m.Case, body: m.Change) -> None:
    if isinstance(body, m.CaseAssign) and not await repo.active_mission(
        session, current.incident_id, body.mission_id
    ):
        raise NotFoundError("case_reference_missing")
    building = body.building_id if isinstance(body, m.Patch) else None
    facility = body.transported_to_facility_id if isinstance(body, (m.Patch, m.Progress)) else None
    if (building or facility) and not await repo.references(
        session, current.incident_id, building, facility
    ):
        raise NotFoundError("case_reference_missing")
