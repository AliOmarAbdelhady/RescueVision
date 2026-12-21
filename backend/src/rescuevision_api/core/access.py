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
  directly or through their active team, by an assignment that is neither
  released nor declined?
- ``authoring_agency``: does an object in a visible incident belong to the
  user's own agency?

An incident the user may not see, or an object outside it, is 404 so that its
existence does not leak; an invited or withdrawn agency is treated the same as
one that was never asked. An incident the user may see but not act in (a
historical one, or any incident for the platform admin) is 403
``incident_read_only``: its existence is no secret to them. A visible object
that another agency owns is 403.
RLS repeats most of these rules in the database (the second wall), so a check
that races a withdrawal still cannot write into the incident. With individual
access on, RLS also asks for the person's own access to the incident, and a
closed incident takes no writes (docs/ingest-plan/07-database.md).

Every check runs in the user's own unit of work (``db.as_user``); any other
session is a programming error and is refused.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import TYPE_CHECKING, Final, cast
from uuid import UUID

from sqlalchemy import text

from rescuevision_api.core.errors import ConflictError, ForbiddenError, NotFoundError
from rescuevision_api.core.uow import IDENTITY_KEY, Identity, IdentityNotSetError

if TYPE_CHECKING:
    from sqlalchemy.ext.asyncio import AsyncSession

    from rescuevision_api.core.auth import Principal

INCIDENT_NOT_FOUND: Final = "incident_not_found"
INCIDENT_READ_ONLY: Final = "incident_read_only"
INCIDENT_CLOSED: Final = "incident_closed"
MISSION_NOT_FOUND: Final = "mission_not_found"
NOT_AUTHORING_AGENCY: Final = "not_authoring_agency"

# RLS already hides incidents the user may not see; the join says whether the
# user's own agency is an active participant (NULL for the platform admin).
# The admin flag is read in the same statement as the agency, so a role or
# agency change committing during the request is seen consistently, never half
# from the database and half from the principal loaded earlier.
_INCIDENT = text(
    "SELECT i.status::text AS status, i.is_historical,"
    " ia.participation::text AS participation,"
    " coalesce((SELECT app.is_platform_admin()), false) AS is_platform_admin,"
    " coalesce((SELECT app.scope_enforced()), true) AS scope_enforced,"
    " coalesce((SELECT u.role_code FROM users u WHERE u.id = app.current_user_id()), '') AS role"
    " FROM incidents i"
    " LEFT JOIN incident_agencies ia ON ia.incident_id = i.id"
    "  AND ia.agency_id = (SELECT app.current_agency_id()) AND ia.status = 'ACTIVE'"
    " WHERE i.id = :incident"
)
# app.my_mission_ids() without the declined assignments (OD-43): the same
# assignment rows, directly or through a team the user has not left.
_OWN_MISSION = text(
    "SELECT EXISTS (SELECT 1 FROM missions m"
    " JOIN mission_assignments ma ON ma.mission_id = m.id"
    " LEFT JOIN team_members tm ON tm.team_id = ma.team_id AND tm.left_at IS NULL"
    " WHERE m.id = :mission AND m.incident_id = :incident"
    "  AND ma.released_at IS NULL AND ma.response <> 'DECLINED'"
    "  AND (SELECT app.current_user_id()) IN (ma.user_id, tm.user_id))"
)


@dataclass(frozen=True, slots=True)
class IncidentScope:
    """What the service learned about the incident while checking access."""

    incident_id: UUID
    status: str
    is_historical: bool
    # LEAD or SUPPORT when the user's agency takes part; None otherwise.
    participation: str | None
    # Whether the database, in this transaction, sees the user as platform admin.
    viewer_is_platform_admin: bool
    scope_enforced: bool = False
    viewer_role: str = ""

    @property
    def is_lead(self) -> bool:
        return self.participation == "LEAD"


async def _check_identity(session: AsyncSession, principal: Principal) -> None:
    conn = await session.connection()
    if conn.info.get(IDENTITY_KEY) != Identity("user", principal.user_id):
        msg = "access checks run in the user's own unit of work (db.as_user)"
        raise IdentityNotSetError(msg)


async def _scope(session: AsyncSession, principal: Principal, incident_id: UUID) -> IncidentScope:
    await _check_identity(session, principal)
    row = (await session.execute(_INCIDENT, {"incident": incident_id})).one_or_none()
    if row is None:
        raise NotFoundError(INCIDENT_NOT_FOUND)
    return IncidentScope(
        incident_id=incident_id,
        status=cast("str", row.status),
        is_historical=cast("bool", row.is_historical),
        participation=cast("str | None", row.participation),
        viewer_is_platform_admin=cast("bool", row.is_platform_admin),
        scope_enforced=cast("bool", row.scope_enforced),
        viewer_role=cast("str", row.role),
    )


async def incident_member(
    session: AsyncSession,
    principal: Principal,
    incident_id: UUID,
    *,
    operations: bool = False,
) -> IncidentScope:
    """The incident if the user may see it, else 404 (an invitation is not enough)."""
    scope = await _scope(session, principal, incident_id)
    if (
        scope.participation is None
        and not scope.is_historical
        and not scope.viewer_is_platform_admin
    ):
        raise NotFoundError(INCIDENT_NOT_FOUND)
    if (
        operations
        and scope.scope_enforced
        and scope.viewer_role in ("PLATFORM_ADMIN", "AGENCY_ADMIN")
    ):
        raise ForbiddenError(INCIDENT_READ_ONLY)
    return scope


async def participating_agency(
    session: AsyncSession,
    principal: Principal,
    incident_id: UUID,
    *,
    allow_closed: bool = False,
) -> IncidentScope:
    """The incident if the user's agency actively takes part in it and it is live.

    An incident the user may see but not act in is 403 ``incident_read_only``;
    a closed incident is 409 ``incident_closed``; one they may not see is 404.
    """
    scope = await incident_member(session, principal, incident_id)
    if scope.participation is None or scope.is_historical:
        raise ForbiddenError(INCIDENT_READ_ONLY)
    if scope.scope_enforced and scope.viewer_role in ("PLATFORM_ADMIN", "AGENCY_ADMIN"):
        raise ForbiddenError(INCIDENT_READ_ONLY)
    if not allow_closed and scope.status == "CLOSED":
        raise ConflictError(INCIDENT_CLOSED)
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
