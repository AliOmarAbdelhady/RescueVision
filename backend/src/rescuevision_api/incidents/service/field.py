"""Atomic commands and paged field data for active incident participants."""

from dataclasses import dataclass
from uuid import UUID

from sqlalchemy.ext.asyncio import AsyncSession

from rescuevision_api.core import access
from rescuevision_api.core.errors import ConflictError, NotFoundError
from rescuevision_api.core.idempotency import Answer, claim, run_once
from rescuevision_api.core.pagination import Page, Position, page_of, position
from rescuevision_api.events.schemas import (
    NewEvent,
    PositionUpdated,
    SosAcknowledged,
    SosRaised,
    SosResolved,
    ToEveryone,
    ToPermission,
    ToUsers,
)
from rescuevision_api.events.service import append
from rescuevision_api.incidents import field_models as m
from rescuevision_api.incidents.repository import field as repo
from rescuevision_api.incidents.service import Operations


@dataclass(frozen=True, slots=True)
class Field:
    ops: Operations
    incident: UUID

    async def _active(self, session: AsyncSession) -> None:
        scope = await access.participating_agency(session, self.ops.actor, self.incident)
        if scope.status == "CLOSED":
            raise ConflictError("incident_closed")

    async def submit(self, body: m.Batch, key: str) -> Answer:
        request = claim("positions.submit", key, path={"incident": self.incident}, body=body)
        async with self.ops.services.db.as_user(self.ops.actor.user_id) as session:
            await self._active(session)

            async def effect() -> tuple[int, m.Accepted]:
                if not await repo.store(session, self.incident, body):
                    raise NotFoundError("mission_not_found")
                expiry = await repo.next_event_expiry(session, self.incident)
                if expiry:
                    await append(
                        session,
                        NewEvent(
                            incident_id=self.incident,
                            payload=PositionUpdated(user_id=self.ops.actor.user_id),
                            audience=(ToEveryone(),),
                            correlation_id=self.ops.correlation,
                            expires_at=expiry,
                        ),
                    )
                return 201, m.Accepted(accepted=len(body.positions))

            return await run_once(session, request, effect)

    async def latest(self, query: m.LatestQuery) -> Page[m.Latest]:
        scope = query.scope(
            "positions.latest", actor=self.ops.actor.user_id, path={"incident": self.incident}
        )
        async with self.ops.services.db.as_user(self.ops.actor.user_id) as session:
            await access.incident_member(session, self.ops.actor, self.incident)
            rows = await repo.latest(
                session, self.incident, query, position(query, scope, self.ops.codec)
            )
        return page_of(
            rows,
            query=query,
            scope=scope,
            codec=self.ops.codec,
            position_of=lambda r: Position(r.user_id, r.user_id),
        )

    async def history(self, query: m.HistoryQuery) -> Page[m.Sample]:
        scope = query.scope(
            "positions.history", actor=self.ops.actor.user_id, path={"incident": self.incident}
        )
        async with self.ops.services.db.as_user(self.ops.actor.user_id) as session:
            await access.incident_member(session, self.ops.actor, self.incident)
            rows = await repo.history(
                session, self.incident, query, position(query, scope, self.ops.codec)
            )
        return page_of(
            rows,
            query=query,
            scope=scope,
            codec=self.ops.codec,
            position_of=lambda r: Position(r.recorded_at, r.id),
        )

    async def _publish(
        self, session: AsyncSession, user: UUID, payload: SosRaised | SosAcknowledged | SosResolved
    ) -> None:
        recipients = await repo.recipients(session, user)
        await append(
            session,
            NewEvent(
                incident_id=self.incident,
                payload=payload,
                audience=(ToUsers(users=recipients), ToPermission(permission="sos.respond")),
                correlation_id=self.ops.correlation,
            ),
        )

    async def raise_alert(self, body: m.RaiseAlert, key: str) -> Answer:
        request = claim("sos.raise", key, path={"incident": self.incident}, body=body)
        async with self.ops.services.db.as_user(self.ops.actor.user_id) as session:
            await self._active(session)

            async def effect() -> tuple[int, m.Receipt]:
                alert = await repo.raise_alert(session, self.incident, body, self.ops.correlation)
                await self._publish(session, self.ops.actor.user_id, SosRaised(sos_id=alert))
                return 201, m.Receipt(sos_id=alert, status="TRIGGERED")

            return await run_once(session, request, effect)

    async def respond(self, alert: UUID, resolution: m.Resolution | None) -> m.Receipt:
        async with self.ops.services.db.as_user(self.ops.actor.user_id) as session:
            await self._active(session)
            user = await repo.respond(session, self.incident, alert, resolution)
            if user is None:
                raise ConflictError("sos_transition")
            if resolution is None:
                await self._publish(session, user, SosAcknowledged(sos_id=alert))
                return m.Receipt(sos_id=alert, status="ACKNOWLEDGED")
            await self._publish(session, user, SosResolved(sos_id=alert))
            return m.Receipt(sos_id=alert, status="RESOLVED")

    async def alerts(self, query: m.AlertQuery) -> Page[m.Alert]:
        scope = query.scope(
            "sos.list", actor=self.ops.actor.user_id, path={"incident": self.incident}
        )
        async with self.ops.services.db.as_user(self.ops.actor.user_id) as session:
            await access.incident_member(session, self.ops.actor, self.incident)
            rows = await repo.alerts(
                session, self.incident, query, position(query, scope, self.ops.codec)
            )
        return page_of(
            rows,
            query=query,
            scope=scope,
            codec=self.ops.codec,
            position_of=lambda r: Position(r.id, r.id),
        )
