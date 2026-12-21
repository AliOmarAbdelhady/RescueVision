"""Team administration by an agency's manager, or by the platform admin for any agency (OD-10)."""

from dataclasses import dataclass
from typing import Any
from urllib.parse import quote
from uuid import UUID

from sqlalchemy.ext.asyncio import AsyncSession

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
from rescuevision_api.identity.repository import teams as repo
from rescuevision_api.identity.repository.admin import DuplicateError, MissingReferenceError

Team = repo.Team
Vehicle = repo.Vehicle
Member = repo.Member
TeamType = repo.TeamType
TeamStatus = repo.TeamStatus
VehicleType = repo.VehicleType
VehicleStatus = repo.VehicleStatus


class TeamQuery(PageQuery):
    agency_id: UUID | None = None
    team_type: TeamType | None = None
    status: TeamStatus | None = None


class VehicleQuery(PageQuery):
    agency_id: UUID | None = None
    team_id: UUID | None = None
    vehicle_type: VehicleType | None = None
    status: VehicleStatus | None = None


class MemberQuery(PageQuery):
    active_only: bool = True


async def _owned(
    session: AsyncSession, kind: type[Team] | type[Vehicle], row_id: UUID, agency_id: UUID | None
) -> UUID:
    """The owning agency; refused unless it is ``agency_id`` (None: any agency)."""
    actual = await repo.agency(session, kind, row_id)
    if actual is None:
        if kind is Team:
            raise NotFoundError("team_not_found")
        raise NotFoundError("vehicle_not_found")
    if agency_id is not None and actual != agency_id:
        raise ForbiddenError("agency_not_managed")
    return actual


@dataclass(frozen=True, slots=True)
class Resources:
    services: AuthServices
    actor: Principal

    def _agency(self) -> UUID | None:
        """The only agency this person manages; None means any."""
        return None if self.actor.is_platform_admin else self.actor.agency_id

    async def list_page[T: (Team, Vehicle, Member)](
        self, kind: type[T], query: PageQuery, codec: CursorCodec, team_id: UUID | None = None
    ) -> Page[T]:
        scope = query.scope(kind.__name__, actor=self.actor.user_id, path={"team_id": team_id})
        after = position(query, scope, codec)
        filters = query.model_dump(exclude_none=True, exclude={"limit", "cursor", "active_only"})
        async with self.services.db.as_user(self.actor.user_id) as session:
            if isinstance(query, MemberQuery):
                if team_id is None or await repo.agency(session, Team, team_id) is None:
                    raise NotFoundError("team_not_found")
                filters["team_id"] = team_id
                if query.active_only:
                    filters["left_at"] = None
            rows = await repo.listed(session, kind, filters, after, query.limit)
        return page_of(
            rows,
            query=query,
            scope=scope,
            codec=codec,
            position_of=lambda row: Position(row.id, row.id),
        )

    async def save[T: (Team, Vehicle)](
        self, kind: type[T], values: dict[str, Any], row_id: UUID | None = None
    ) -> T:
        agency = self._agency()
        async with self.services.db.as_user(self.actor.user_id) as session:
            if row_id is None:
                owner = values.pop("agency_id") or agency
                if owner is None:
                    raise InvalidInputError("agency_required")
                if agency is not None and owner != agency:
                    raise ForbiddenError("agency_not_managed")
                if not await repo.has_agency(session, owner):
                    raise NotFoundError("agency_not_found")
                values = {**values, "agency_id": owner}
            else:
                owner = await _owned(session, kind, row_id, agency)
            if values.get("team_id") is not None:
                await _owned(session, Team, values["team_id"], owner)
            try:
                saved = await repo.save(session, kind, values, row_id)
            except DuplicateError:
                if kind is Team:
                    raise ConflictError("team_name_taken") from None
                raise ConflictError("call_sign_taken") from None
            except MissingReferenceError:
                raise NotFoundError("team_not_found") from None
            if saved is None:
                raise NotFoundError
            return saved

    async def add(self, team_id: UUID, user_id: UUID, *, leader: bool) -> Member:
        async with self.services.db.as_user(self.actor.user_id) as session:
            agency = await _owned(session, Team, team_id, self._agency())
            if not await repo.lock_responder(session, user_id, agency):
                raise NotFoundError("responder_not_found")
            current = await repo.current_team(session, user_id)
            if current is not None:
                raise ConflictError(
                    "already_on_team", headers={"Current-Team": quote(current, safe="")}
                )
            try:
                added = await repo.save(
                    session,
                    Member,
                    {"team_id": team_id, "user_id": user_id, "is_leader": leader},
                    None,
                )
            except DuplicateError:
                raise ConflictError("already_on_team") from None
            except MissingReferenceError:
                raise NotFoundError("team_not_found") from None
            if added is None:
                raise NotFoundError
            return added

    async def change(self, team_id: UUID, user_id: UUID, *, leader: bool | None) -> Member:
        async with self.services.db.as_user(self.actor.user_id) as session:
            await _owned(session, Team, team_id, self._agency())
            changed = await repo.change_member(session, team_id, user_id, leader)
            if changed is None:
                raise ConflictError("membership_inactive")
            return changed
