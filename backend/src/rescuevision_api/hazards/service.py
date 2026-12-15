"""Hazards and assets commit with their alerts, closures and inbox warnings."""

from dataclasses import dataclass
from uuid import UUID

from sqlalchemy.ext.asyncio import AsyncSession

from rescuevision_api.core import access
from rescuevision_api.core.auth import AuthServices, Principal
from rescuevision_api.core.errors import (
    ConflictError,
    ForbiddenError,
    InvalidInputError,
    NotFoundError,
)
from rescuevision_api.core.idempotency import Answer, claim, run_once
from rescuevision_api.core.pagination import CursorCodec, Page, Position, page_of, position
from rescuevision_api.events.schemas import (
    AssetUpdated,
    HazardReported,
    HazardUpdated,
    NewEvent,
    ToEveryone,
)
from rescuevision_api.events.service import append
from rescuevision_api.hazards import repository as repo
from rescuevision_api.hazards import schemas as m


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
        if not (self.actor.can("analysis.run") or self.actor.can("alert.resolve")):
            raise ForbiddenError("hazard_engine_owner_required")

    async def _publish(
        self,
        session: AsyncSession,
        incident: UUID,
        event: HazardReported | HazardUpdated | AssetUpdated,
        *,
        evaluate: bool = True,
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
        if evaluate:
            await repo.evaluate(session, incident, self.correlation)

    async def hazards(self, incident: UUID, query: m.HazardQuery) -> Page[m.Hazard]:
        scope = query.scope("hazards.list", actor=self.actor.user_id, path={"incident": incident})
        async with self.services.db.as_user(self.actor.user_id) as session:
            await access.incident_member(session, self.actor, incident)
            rows = await repo.hazards(session, incident, query, position(query, scope, self.codec))
        return page_of(
            rows,
            query=query,
            scope=scope,
            codec=self.codec,
            position_of=lambda r: Position(r.id, r.id),
        )

    async def assets(self, incident: UUID, query: m.AssetQuery) -> Page[m.Asset]:
        scope = query.scope("assets.list", actor=self.actor.user_id, path={"incident": incident})
        async with self.services.db.as_user(self.actor.user_id) as session:
            await access.incident_member(session, self.actor, incident)
            rows = await repo.assets(session, incident, query, position(query, scope, self.codec))
        return page_of(
            rows,
            query=query,
            scope=scope,
            codec=self.codec,
            position_of=lambda r: Position(r.id, r.id),
        )

    async def detail(self, incident: UUID, hazard: UUID) -> m.Detail:
        async with self.services.db.as_user(self.actor.user_id) as session:
            await access.incident_member(session, self.actor, incident)
            row = await repo.detail(session, incident, hazard)
            if row is None:
                raise NotFoundError("hazard_not_found")
            return row

    async def report(self, incident: UUID, body: m.Report, key: str) -> Answer:
        request = claim("hazards.report", key, path={"incident": incident}, body=body)
        async with self.services.db.as_user(self.actor.user_id) as session:
            await self._active(session, incident)
            if body.media_id:
                raise ForbiddenError("hazard_media_owner_required")

            async def effect() -> tuple[int, m.Reported]:
                identifier = await repo.report(session, incident, body)
                if identifier is None:
                    raise InvalidInputError
                await self._publish(session, incident, HazardReported(hazard_id=identifier))
                return 201, m.Reported(hazard_id=identifier)

            return await run_once(session, request, effect)

    async def change(self, incident: UUID, hazard: UUID, body: m.Change) -> m.Reported:
        async with self.services.db.as_user(self.actor.user_id) as session:
            await self._active(session, incident)
            if not await repo.change(session, incident, hazard, body):
                if not await repo.detail(session, incident, hazard):
                    raise NotFoundError("hazard_not_found")
                raise ConflictError("hazard_transition")
            await self._publish(
                session,
                incident,
                HazardUpdated(hazard_id=hazard),
                evaluate=body.status == "CONFIRMED",
            )
            return m.Reported(hazard_id=hazard)

    async def create(self, incident: UUID, body: m.AssetCreate) -> m.Asset:
        async with self.services.db.as_user(self.actor.user_id) as session:
            await self._active(session, incident)
            row = await repo.add_asset(session, incident, body)
            if not row:
                raise InvalidInputError
            await self._publish(session, incident, AssetUpdated(asset_id=row.id))
            return row

    async def update(self, incident: UUID, asset: UUID, body: m.Edit | m.SetPower) -> m.Asset:
        async with self.services.db.as_user(self.actor.user_id) as session:
            await self._active(session, incident)
            row = await repo.update_asset(session, incident, asset, body)
            if not row:
                raise NotFoundError("asset_not_found")
            await self._publish(
                session,
                incident,
                AssetUpdated(asset_id=asset),
                evaluate=isinstance(body, m.SetPower) or body.geom is not None,
            )
            return row
