"""Incident-scoped authorization, the object half of the first wall (B4, OD-27).

``require(permission)`` (``core.auth``) only says what the user's role may do.
Before touching an object, a service also asks, inside its own unit of work and
so in the same transaction as the change:

- ``incident_member``: may the user see this incident? Their agency has
  actively joined it, it is a historical reference incident (read-only), or the
  user is the platform admin.
- ``participating_agency``: may the user act in it (alerts, reports, missions,
  cases)? Their agency has actively joined it and it is not historical. The
  platform admin has no agency and so cannot act in any incident (OD-27).
- ``own_mission``: is the mission in this incident and assigned to the user,
  directly or through their active team?
- ``authoring_agency``: does an object in a visible incident belong to the
  user's own agency?

An incident the user may not see, or an object outside it, is 404 so that its
existence does not leak; an invited or withdrawn agency is treated the same as
one that was never asked. A visible object that another agency owns is 403.
RLS repeats each rule in the database (the second wall), so a check that races
a withdrawal still cannot write into the incident.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import TYPE_CHECKING, Final, cast
from uuid import UUID

from sqlalchemy import text

from rescuevision_api.core.errors import ForbiddenError, NotFoundError

if TYPE_CHECKING:
    from sqlalchemy.ext.asyncio import AsyncSession

    from rescuevision_api.core.auth import Principal

INCIDENT_NOT_FOUND: Final = "incident_not_found"
MISSION_NOT_FOUND: Final = "mission_not_found"
NOT_AUTHORING_AGENCY: Final = "not_authoring_agency"

# RLS already hides incidents the user may not see; the join says whether the
# user's own agency is an active participant (NULL for the platform admin).
_INCIDENT = text(
    "SELECT i.status::text AS status, i.is_historical,"
    " ia.participation::text AS participation"
    " FROM incidents i"
    " LEFT JOIN incident_agencies ia ON ia.incident_id = i.id"
    "  AND ia.agency_id = :agency AND ia.status = 'ACTIVE'"
    " WHERE i.id = :incident"
)
_OWN_MISSION = text(
    "SELECT EXISTS (SELECT 1 FROM missions m"
    " WHERE m.id = :mission AND m.incident_id = :incident"
    "  AND m.id = ANY ((SELECT app.my_mission_ids())::uuid[]))"
)


@dataclass(frozen=True, slots=True)
class IncidentScope:
    """What the service learned about the incident while checking access."""

    incident_id: UUID
    status: str
    is_historical: bool
    # LEAD or SUPPORT when the user's agency takes part; None otherwise.
    participation: str | None

    @property
    def is_lead(self) -> bool:
        return self.participation == "LEAD"


async def _scope(session: AsyncSession, principal: Principal, incident_id: UUID) -> IncidentScope:
    row = (
        await session.execute(_INCIDENT, {"incident": incident_id, "agency": principal.agency_id})
    ).one_or_none()
    if row is None:
        raise NotFoundError(INCIDENT_NOT_FOUND)
    return IncidentScope(
        incident_id=incident_id,
        status=cast("str", row.status),
        is_historical=cast("bool", row.is_historical),
        participation=cast("str | None", row.participation),
    )


async def incident_member(
    session: AsyncSession, principal: Principal, incident_id: UUID
) -> IncidentScope:
    """The incident if the user may see it, else 404 (an invitation is not enough)."""
    scope = await _scope(session, principal, incident_id)
    if scope.participation is None and not scope.is_historical and not principal.is_platform_admin:
        raise NotFoundError(INCIDENT_NOT_FOUND)
    return scope


async def participating_agency(
    session: AsyncSession, principal: Principal, incident_id: UUID
) -> IncidentScope:
    """The incident if the user's agency actively takes part in it and it is live, else 404."""
    scope = await _scope(session, principal, incident_id)
    if scope.participation is None or scope.is_historical:
        raise NotFoundError(INCIDENT_NOT_FOUND)
    return scope


async def own_mission(
    session: AsyncSession, principal: Principal, incident_id: UUID, mission_id: UUID
) -> IncidentScope:
    """The incident if the mission is in it and assigned to the user, else 404."""
    scope = await participating_agency(session, principal, incident_id)
    mine = (
        await session.execute(_OWN_MISSION, {"mission": mission_id, "incident": incident_id})
    ).scalar_one()
    if mine is not True:
        raise NotFoundError(MISSION_NOT_FOUND)
    return scope


def authoring_agency(principal: Principal, owning_agency_id: UUID) -> None:
    """Refuse a change to a visible object that another agency owns (403)."""
    if principal.agency_id is None or principal.agency_id != owning_agency_id:
        raise ForbiddenError(NOT_AUTHORING_AGENCY)
