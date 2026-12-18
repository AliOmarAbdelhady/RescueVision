"""Roster and invitation queries. Every change is a database command (07)."""

from datetime import datetime
from typing import cast
from uuid import UUID

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from rescuevision_api.core.pagination import Position
from rescuevision_api.incidents import roster_models as m
from rescuevision_api.incidents import schemas


async def listed(
    session: AsyncSession, incident: UUID, query: m.RosterQuery, after: Position | None
) -> list[m.RosterEntry]:
    rows = await session.execute(
        text("""
        SELECT g.id,g.user_id,u.full_name,g.role_code,g.state,g.version,g.invited_at,
               g.accepted_at,g.expires_at,g.closed_at,g.reason AS closed_reason
        FROM platform.incident_assignments g JOIN users u ON u.id=g.user_id
        WHERE g.incident_id=:incident AND g.agency_id=app.current_agency_id()
          AND (CAST(:state AS text) IS NULL OR g.state=:state)
          AND (CAST(:after AS uuid) IS NULL OR g.id<:after)
        ORDER BY g.id DESC LIMIT :size
    """),
        {
            "incident": incident,
            "state": query.state,
            "after": after.last_id if after else None,
            "size": query.limit + 1,
        },
    )
    return [m.RosterEntry.model_validate(row) for row in rows.mappings()]


async def candidates(
    session: AsyncSession, incident: UUID, query: m.CandidateQuery, after: Position | None
) -> list[m.AssignmentCandidate]:
    rows = await session.execute(
        text("""
        SELECT u.id AS user_id,u.full_name,u.role_code,g.id AS assignment_id,
               coalesce(g.state,'NONE') AS access
        FROM users u LEFT JOIN platform.incident_assignments g ON g.user_id=u.id
         AND g.incident_id=:incident AND g.state IN ('PENDING','ACTIVE')
         AND (g.expires_at IS NULL OR g.expires_at>now())
        WHERE u.agency_id=app.current_agency_id() AND u.status='ACTIVE' AND u.deleted_at IS NULL
          AND u.role_code IN ('ANALYST','FIELD_RESPONDER')
          AND (CAST(:role AS text) IS NULL OR u.role_code=:role)
          AND (CAST(:q AS text) IS NULL OR strpos(lower(u.full_name),lower(:q))>0)
          AND (CAST(:access AS text) IS NULL OR coalesce(g.state,'NONE')=:access)
          AND (CAST(:team AS uuid) IS NULL OR EXISTS (SELECT 1 FROM team_members t
               WHERE t.team_id=:team AND t.user_id=u.id AND t.left_at IS NULL))
          AND (CAST(:after AS uuid) IS NULL OR (u.full_name,u.id)>(:name,:after))
        ORDER BY u.full_name,u.id LIMIT :size
    """),
        {
            "incident": incident,
            "role": query.role_code,
            "q": query.q,
            "access": query.access,
            "team": query.team_id,
            "after": after.last_id if after else None,
            "name": after.sort_value if after else None,
            "size": query.limit + 1,
        },
    )
    return [m.AssignmentCandidate.model_validate(row) for row in rows.mappings()]


async def assign(session: AsyncSession, incident: UUID, body: m.GrantAccess) -> UUID:
    return cast(
        "UUID",
        await session.scalar(
            text("SELECT platform.assign_to_incident(:incident,:user,:offer,:expires)"),
            {
                "incident": incident,
                "user": body.user_id,
                "offer": body.mode == "INVITE",
                "expires": body.expires_at,
            },
        ),
    )


async def revoke(
    session: AsyncSession, incident: UUID, assignment: UUID, body: m.RevokeAccess
) -> None:
    await session.execute(
        text("SELECT platform.revoke_incident_assignment(:incident,:id,:version,:reason)"),
        {
            "incident": incident,
            "id": assignment,
            "version": body.version,
            "reason": body.reason,
        },
    )


async def receipt(session: AsyncSession, assignment: UUID) -> m.AccessReceipt:
    row = await session.execute(
        text("""
        SELECT id,user_id,state,version,expires_at FROM platform.incident_assignments WHERE id=:id
    """),
        {"id": assignment},
    )
    return m.AccessReceipt.model_validate(row.mappings().one())


async def closed(session: AsyncSession, assignment: UUID) -> m.RevokeReceipt:
    row = await session.execute(
        text("""
        SELECT g.id,g.user_id,g.state,g.version,g.expires_at,g.closed_at,
          (SELECT count(DISTINCT s.id) FROM missions s
           JOIN mission_assignments a ON a.mission_id=s.id AND a.released_at IS NULL
            AND a.response<>'DECLINED'
           LEFT JOIN team_members t ON t.team_id=a.team_id AND t.left_at IS NULL
           WHERE s.incident_id=g.incident_id AND s.status NOT IN ('COMPLETED','CANCELLED')
             AND g.user_id IN (a.user_id,t.user_id)) AS open_mission_count
        FROM platform.incident_assignments g WHERE g.id=:id
    """),
        {"id": assignment},
    )
    return m.RevokeReceipt.model_validate(row.mappings().one())


async def without_access(
    session: AsyncSession, incident: UUID, team: UUID | None, user: UUID | None
) -> list[UUID]:
    found = await session.scalar(
        text("SELECT platform.staff_without_access(:incident,:team,:user)"),
        {"incident": incident, "team": team, "user": user},
    )
    return cast("list[UUID]", found)


async def grant_all(session: AsyncSession, incident: UUID, users: list[UUID]) -> None:
    await session.execute(
        text("""
        SELECT platform.assign_to_incident(:incident,u,false,NULL)
        FROM unnest(CAST(:users AS uuid[])) u
    """),
        {"incident": incident, "users": users},
    )


async def invitations(
    session: AsyncSession, after: Position | None, limit: int
) -> list[m.AccountInvitation]:
    rows = await session.execute(
        text("""
        SELECT id,kind,version,invited_at,expires_at FROM platform.my_invitations()
        WHERE (CAST(:after AS uuid) IS NULL OR (invited_at,id)<(:stamp,:after))
        ORDER BY invited_at DESC,id DESC LIMIT :size
    """),
        {
            "after": after.last_id if after else None,
            "stamp": cast("datetime", after.sort_value) if after else None,
            "size": limit + 1,
        },
    )
    return [m.AccountInvitation.model_validate(row) for row in rows.mappings()]


async def answer_staff(session: AsyncSession, offer: UUID, body: m.InvitationAnswer) -> UUID:
    return cast(
        "UUID",
        await session.scalar(
            text("SELECT platform.answer_incident_assignment(:id,:version,:accept)"),
            {"id": offer, "version": body.version, "accept": body.accept},
        ),
    )


async def answer_agency(
    session: AsyncSession,
    *,
    invitation: UUID | None,
    incident: UUID | None,
    version: int | None,
    accept: bool,
) -> tuple[UUID, schemas.Participant]:
    """By the opaque invitation, or by the incident on the older route."""
    row = (
        (
            await session.execute(
                text("""
        SELECT r.incident_id,r.agency_id,a.name AS agency_name,r.participation,r.status,
               r.invited_at,r.joined_at
        FROM platform.answer_agency_invitation(:invitation,:incident,:version,:accept) r
        JOIN agencies a ON a.id=r.agency_id
    """),
                {
                    "invitation": invitation,
                    "incident": incident,
                    "version": version,
                    "accept": accept,
                },
            )
        )
        .mappings()
        .one()
    )
    return row["incident_id"], schemas.Participant.model_validate(row)
