"""Hazards and assets commit with their alerts, closures and inbox warnings."""

import hmac
import re
from collections.abc import Mapping
from dataclasses import dataclass
from datetime import timedelta
from uuid import UUID

from pydantic import SecretStr, ValidationError
from sqlalchemy.ext.asyncio import AsyncSession

from rescuevision_api.core import access
from rescuevision_api.core.auth import AuthServices, Principal
from rescuevision_api.core.clock import Clock
from rescuevision_api.core.errors import (
    ConflictError,
    ForbiddenError,
    InvalidInputError,
    NotFoundError,
    UnauthenticatedError,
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
from rescuevision_api.core.uow import Database
from rescuevision_api.events.schemas import (
    AlertAcknowledged,
    AlertResolved,
    AssetUpdated,
    EventPayload,
    HazardReported,
    HazardUpdated,
    NewEvent,
    RoadsReopened,
    ToEveryone,
)
from rescuevision_api.events.service import append
from rescuevision_api.hazards import repository as repo
from rescuevision_api.hazards import schemas as m

SIGNATURE_WINDOW_S = 300


@dataclass(frozen=True, slots=True)
class UtilityFeed:
    """Signed power states from a utility operator, who has no user (OD-37)."""

    db: Database
    keys: Mapping[str, SecretStr]
    clock: Clock

    def _verified(self, header: str | None, raw: bytes) -> tuple[str, str]:
        parts = SIGNATURE.fullmatch(header or "")
        if parts is None:
            raise UnauthenticatedError("utility_signature_invalid")
        key_id, stamp, given = parts.groups()
        secret = self.keys.get(key_id)
        expected = hmac.new(
            secret.get_secret_value().encode() if secret else b"",
            f"{stamp}.".encode() + raw,
            "sha256",
        ).hexdigest()
        fresh = abs(self.clock.now().timestamp() - int(stamp)) <= SIGNATURE_WINDOW_S
        if not hmac.compare_digest(expected, given) or secret is None or not fresh:
            raise UnauthenticatedError("utility_signature_invalid")
        return key_id, given

    async def apply(
        self, header: str | None, raw: bytes, body: m.PowerStates, correlation: UUID
    ) -> m.PowerStatesApplied:
        """``raw`` is the request exactly as sent: the signature covers those bytes."""
        key_id, signature = self._verified(header, raw)
        now = self.clock.now()
        if any(u.observed_at > now + timedelta(seconds=SIGNATURE_WINDOW_S) for u in body.updates):
            raise InvalidInputError
        async with self.db.pre_identity() as session:
            with refusals():
                return await repo.apply_power_states(session, key_id, signature, correlation, body)


SIGNATURE = re.compile(
    r"keyId=([a-z0-9][a-z0-9_-]{0,63}),t=([0-9]{1,12}),v1=([0-9a-f]{64})", re.ASCII
)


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

    async def _publish(
        self,
        session: AsyncSession,
        incident: UUID,
        event: EventPayload,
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

            async def effect() -> tuple[int, m.Reported]:
                identifier = await repo.report(session, incident, body)
                if identifier is None:
                    raise InvalidInputError
                if body.media_id and not await repo.attach(session, identifier, body.media_id):
                    raise NotFoundError("upload_not_found")
                await self._publish(session, incident, HazardReported(hazard_id=identifier))
                with refusals():
                    await repo.evaluate_hazard(session, identifier, self.correlation)
                return 201, m.Reported(hazard_id=identifier)

            return await run_once(session, request, effect)

    async def change(self, incident: UUID, hazard: UUID, body: m.Change) -> m.Reported:
        async with self.services.db.as_user(self.actor.user_id) as session:
            await self._active(session, incident)
            if not await repo.change(session, incident, hazard, body):
                if not await repo.detail(session, incident, hazard):
                    raise NotFoundError("hazard_not_found")
                raise ConflictError("hazard_transition")
            await self._publish(session, incident, HazardUpdated(hazard_id=hazard))
            if body.status == "CONFIRMED":
                with refusals():
                    await repo.evaluate_hazard(session, hazard, self.correlation)
            return m.Reported(hazard_id=hazard)

    async def create(self, incident: UUID, body: m.AssetCreate) -> m.Asset:
        async with self.services.db.as_user(self.actor.user_id) as session:
            await self._active(session, incident)
            row = await repo.add_asset(session, incident, body)
            if not row:
                raise InvalidInputError
            await self._publish(session, incident, AssetUpdated(asset_id=row.id))
            with refusals():
                await repo.evaluate_asset(session, row.id, self.correlation)
            return row

    async def update(self, incident: UUID, asset: UUID, body: m.Edit | m.SetPower) -> m.Asset:
        async with self.services.db.as_user(self.actor.user_id) as session:
            await self._active(session, incident)
            row = await repo.update_asset(session, incident, asset, body)
            if not row:
                raise NotFoundError("asset_not_found")
            await self._publish(session, incident, AssetUpdated(asset_id=asset))
            if isinstance(body, m.SetPower) or body.geom is not None:
                with refusals():
                    await repo.evaluate_asset(session, asset, self.correlation)
            return row

    async def active_alerts(self, query: PageQuery) -> Page[m.ActiveAlert]:
        scope = query.scope("alerts.active", actor=self.actor.user_id)
        async with self.services.db.as_user(self.actor.user_id) as session:
            rows = await repo.active_alerts(session, query, position(query, scope, self.codec))
        return page_of(
            rows,
            query=query,
            scope=scope,
            codec=self.codec,
            position_of=lambda row: Position(row.triggered_at, row.id),
        )

    async def alerts(self, incident: UUID, query: m.AlertQuery) -> Page[m.Alert]:
        scope = query.scope("alerts.list", actor=self.actor.user_id, path={"incident": incident})
        async with self.services.db.as_user(self.actor.user_id) as session:
            await access.incident_member(session, self.actor, incident)
            rows = await repo.alerts(session, incident, query, position(query, scope, self.codec))
        return page_of(
            rows,
            query=query,
            scope=scope,
            codec=self.codec,
            position_of=lambda r: Position(r.id, r.id),
        )

    async def alert(self, incident: UUID, alert: UUID) -> m.AlertDetail:
        async with self.services.db.as_user(self.actor.user_id) as session:
            await access.incident_member(session, self.actor, incident)
            row = await repo.alert_detail(session, incident, alert)
            if row is None:
                raise NotFoundError("alert_not_found")
            return row

    async def transition(
        self, incident: UUID, alert: UUID, body: m.Resolution | None
    ) -> m.Transition:
        async with self.services.db.as_user(self.actor.user_id) as session:
            await self._active(session, incident)
            status = await repo.lock_alert(session, incident, alert)
            if status is None:
                raise NotFoundError("alert_not_found")
            if status not in ("ACTIVE", "ACKNOWLEDGED"):
                raise ConflictError("alert_transition")
            if body is None:
                if not await repo.acknowledge(session, alert):
                    raise ConflictError("alert_transition")
                await self._publish(session, incident, AlertAcknowledged(alert_id=alert))
                return m.Transition(alert_id=alert, status="ACKNOWLEDGED")
            count = await repo.resolve(session, alert, body)
            await self._publish(
                session,
                incident,
                AlertResolved(alert_id=alert, false_alarm=body.false_alarm),
            )
            if count:
                await self._publish(session, incident, RoadsReopened(alert_id=alert, count=count))
            return m.Transition(
                alert_id=alert,
                status="FALSE_ALARM" if body.false_alarm else "RESOLVED",
                reopened=count,
            )

    async def rules(self, query: m.RuleQuery) -> Page[m.Rule]:
        scope = query.scope("hazard_rules.list", actor=self.actor.user_id)
        async with self.services.db.as_user(self.actor.user_id) as session:
            rows = await repo.rules(session, query, position(query, scope, self.codec))
        return page_of(
            rows,
            query=query,
            scope=scope,
            codec=self.codec,
            position_of=lambda r: Position(r.id, r.id),
        )

    def _admin(self) -> None:
        if self.actor.role_code != "PLATFORM_ADMIN" or not self.actor.can("rule.manage"):
            raise ForbiddenError("permission_denied")

    async def create_rule(self, body: m.RuleInput) -> m.Rule:
        self._admin()
        async with self.services.db.as_user(self.actor.user_id) as session:
            row = await repo.create_rule(session, body)
            if row is None:
                raise ConflictError("hazard_rule_exists")
            return row

    async def update_rule(self, identifier: UUID, body: m.RulePatch) -> m.Rule:
        self._admin()
        async with self.services.db.as_user(self.actor.user_id) as session:
            current = await repo.lock_rule(session, identifier)
            if current is None:
                raise NotFoundError("hazard_rule_missing")
            try:
                next_rule = m.Rule.model_validate(
                    {**current.model_dump(), **body.model_dump(exclude_unset=True)}
                )
            except ValidationError as exc:
                raise InvalidInputError from exc
            return await repo.save_rule(session, next_rule)
