"""Mission queries scoped to the incident. The service owns the transaction."""

from typing import Any
from uuid import UUID

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from rescuevision_api.core.pagination import Position
from rescuevision_api.incidents import mission_models as m

_LIST = text("""
    SELECT m.id,m.incident_id,m.agency_id,m.code,m.title,m.mission_type,m.priority,m.status,
           m.target_zone_id,ST_AsGeoJSON(m.target_geom,15)::jsonb AS target_geom,
           m.started_at,m.completed_at
    FROM missions m
    WHERE (CAST(:incident AS uuid) IS NULL OR m.incident_id=:incident)
      AND (CAST(:after AS uuid) IS NULL OR m.id<:after)
      AND (CAST(:agency AS uuid) IS NULL OR m.agency_id=:agency)
      AND (CAST(:kind AS mission_type) IS NULL OR m.mission_type=:kind)
      AND (CAST(:status AS mission_status) IS NULL OR m.status=:status)
      AND (CAST(:priority AS smallint) IS NULL OR m.priority=:priority)
      AND (NOT :mine OR EXISTS (
        SELECT 1 FROM mission_assignments a
        LEFT JOIN team_members tm ON tm.team_id=a.team_id AND tm.left_at IS NULL
        WHERE a.mission_id=m.id AND a.released_at IS NULL AND a.response<>'DECLINED'
          AND app.current_user_id() IN (a.user_id,tm.user_id)))
    ORDER BY m.id DESC LIMIT :size
""")
_ONE = text("""
    SELECT id,incident_id,agency_id,code,title,mission_type,priority,status,target_zone_id,
           ST_AsGeoJSON(target_geom,15)::jsonb AS target_geom,started_at,completed_at
    FROM missions WHERE id=:id AND incident_id=:incident
""")


async def listed(
    session: AsyncSession, incident: UUID | None, query: m.MissionQuery, after: Position | None
) -> list[m.Mission]:
    args = {
        "incident": incident,
        "after": after.last_id if after else None,
        "agency": query.agency_id,
        "kind": query.mission_type,
        "priority": query.priority,
        "status": query.status,
        "mine": query.assigned_to_me,
        "size": query.limit + 1,
    }
    rows = await session.execute(_LIST, args)
    return [m.Mission.model_validate(row) for row in rows.mappings()]


async def one(session: AsyncSession, incident: UUID, mission: UUID) -> m.Mission | None:
    row = (
        (await session.execute(_ONE, {"id": mission, "incident": incident}))
        .mappings()
        .one_or_none()
    )
    return m.Mission.model_validate(row) if row else None


async def detail(
    session: AsyncSession, incident: UUID, mission: UUID, after: Position | None, limit: int
) -> m.Detail | None:
    row = (
        (
            await session.execute(
                text("""
        SELECT m.id,m.incident_id,m.agency_id,m.code,m.title,m.mission_type,m.priority,
               m.status,m.target_zone_id,ST_AsGeoJSON(m.target_geom,15)::jsonb AS target_geom,
               m.started_at,m.completed_at,
               (SELECT count(*) FROM assistance_cases WHERE assigned_mission_id=m.id)
               AS linked_cases,
               (SELECT id FROM routes WHERE mission_id=m.id AND status='ACTIVE'
                ORDER BY rank,computed_at DESC,id LIMIT 1) AS active_route_id,
               coalesce((SELECT jsonb_agg(a ORDER BY a.id DESC) FROM (
                    SELECT id,mission_id,team_id,user_id,vehicle_id,assigned_at,released_at,
                           response,responded_at
                    FROM mission_assignments WHERE mission_id=m.id
                      AND (CAST(:after AS uuid) IS NULL OR id<:after)
                    ORDER BY id DESC LIMIT :size
               ) a),'[]'::jsonb) AS assignments, NULL AS next_cursor
        FROM missions m WHERE m.id=:id AND m.incident_id=:incident
    """),
                {
                    "id": mission,
                    "incident": incident,
                    "after": after.last_id if after else None,
                    "size": limit + 1,
                },
            )
        )
        .mappings()
        .one_or_none()
    )
    return m.Detail.model_validate(row) if row else None


async def history(
    session: AsyncSession, incident: UUID, mission: UUID, after: Position | None, limit: int
) -> list[m.History]:
    rows = await session.execute(
        text("""
       SELECT h.id,h.from_status,h.to_status,h.changed_by,h.changed_at,h.note
       FROM mission_status_history h JOIN missions m ON h.mission_id=m.id
       WHERE m.id=:id AND m.incident_id=:incident
         AND (CAST(:after AS bigint) IS NULL OR h.id<:after)
       ORDER BY h.id DESC LIMIT :size
    """),
        {
            "id": mission,
            "incident": incident,
            "after": after.last_id if after else None,
            "size": limit + 1,
        },
    )
    return [m.History.model_validate(row) for row in rows.mappings()]


async def has_zone(session: AsyncSession, incident: UUID, zone: UUID) -> bool:
    return (
        await session.scalar(
            text("SELECT 1 FROM zones WHERE id=:id AND incident_id=:incident"),
            {"id": zone, "incident": incident},
        )
        is not None
    )


async def save(
    session: AsyncSession, incident: UUID, mission: UUID, body: m.Create | m.Edit
) -> None:
    args: dict[str, Any] = {
        "id": mission,
        "incident": incident,
        "title": body.title,
        "priority": body.priority,
        "zone": body.target_zone_id,
        "geom": body.target_geom.model_dump_json() if body.target_geom else None,
    }
    if isinstance(body, m.Create):
        args.update(code="M-" + mission.hex.upper(), kind=body.mission_type)
        stmt = text("""
            INSERT INTO missions(id,incident_id,agency_id,code,title,mission_type,priority,
                                 target_zone_id,target_geom,created_by)
            VALUES (:id,:incident,app.current_agency_id(),:code,:title,:kind,:priority,
                    :zone,ST_GeomFromGeoJSON(CAST(:geom AS text)),app.current_user_id())
        """)
    else:
        args.update(
            set_zone="target_zone_id" in body.model_fields_set,
            set_geom="target_geom" in body.model_fields_set,
        )
        stmt = text("""
            UPDATE missions SET title=coalesce(:title,title),priority=coalesce(:priority,priority),
                target_zone_id=CASE WHEN :set_zone THEN :zone ELSE target_zone_id END,
                target_geom=CASE WHEN :set_geom THEN ST_GeomFromGeoJSON(CAST(:geom AS text))
                                 ELSE target_geom END WHERE id=:id AND incident_id=:incident
        """)
    await session.execute(stmt, args)


async def change_status(
    session: AsyncSession, mission: UUID, status: m.State, note: str | None = None
) -> None:
    if note is not None:
        await session.execute(text("SELECT platform.set_change_note(:note)"), {"note": note})
    await session.execute(
        text("""
        UPDATE missions SET status=CAST(:status AS mission_status),
            started_at=CASE WHEN CAST(:status AS mission_status)='IN_PROGRESS' THEN now()
                            ELSE started_at END,
            completed_at=CASE WHEN CAST(:status AS mission_status)='COMPLETED' THEN now()
                              ELSE completed_at END
        WHERE id=:id
    """),
        {"id": mission, "status": status},
    )


async def assign(session: AsyncSession, mission: UUID, body: m.Assign) -> m.Assignment | None:
    row = (
        (
            await session.execute(
                text("""
        INSERT INTO mission_assignments(mission_id,team_id,user_id,vehicle_id,assigned_by)
        SELECT :id,:team,:responder,:vehicle,app.current_user_id()
        WHERE (CAST(:team AS uuid) IS NULL OR EXISTS (SELECT 1 FROM teams
               WHERE id=:team AND agency_id=app.current_agency_id()))
          AND (CAST(:responder AS uuid) IS NULL OR EXISTS (SELECT 1 FROM users
               WHERE id=:responder AND status='ACTIVE' AND deleted_at IS NULL
                 AND role_code='FIELD_RESPONDER' AND agency_id=app.current_agency_id()))
          AND (CAST(:vehicle AS uuid) IS NULL OR EXISTS (SELECT 1 FROM vehicles
               WHERE id=:vehicle AND agency_id=app.current_agency_id()))
          AND NOT EXISTS (SELECT 1 FROM mission_assignments WHERE mission_id=:id
               AND released_at IS NULL AND response<>'DECLINED'
               AND (team_id=:team OR user_id=:responder))
        RETURNING id,mission_id,team_id,user_id,vehicle_id,assigned_at,released_at,
                  response,responded_at
    """),
                {
                    "id": mission,
                    "team": body.team_id,
                    "responder": body.user_id,
                    "vehicle": body.vehicle_id,
                },
            )
        )
        .mappings()
        .one_or_none()
    )
    return m.Assignment.model_validate(row) if row else None


async def respond(session: AsyncSession, mission: UUID, assignment: UUID, body: m.Response) -> bool:
    row = await session.scalar(
        text("""
        UPDATE mission_assignments a SET response=:response,response_note=:note
        WHERE id=:assignment AND mission_id=:id AND released_at IS NULL AND response='PENDING'
          AND (user_id=app.current_user_id() OR EXISTS (
             SELECT 1 FROM team_members t WHERE t.team_id=a.team_id AND t.left_at IS NULL
             AND t.is_leader AND t.user_id=app.current_user_id()))
        RETURNING id
    """),
        {"id": mission, "assignment": assignment, "response": body.response, "note": body.note},
    )
    return row is not None


async def release(session: AsyncSession, mission: UUID, assignment: UUID | None) -> bool:
    result = await session.execute(
        text("""
        UPDATE mission_assignments SET released_at=now() WHERE mission_id=:id
          AND released_at IS NULL AND (CAST(:assignment AS uuid) IS NULL OR id=:assignment)
        RETURNING id
    """),
        {"id": mission, "assignment": assignment},
    )
    return result.first() is not None


async def remaining(session: AsyncSession, mission: UUID) -> bool:
    return (
        await session.scalar(
            text("""
        SELECT EXISTS(SELECT 1 FROM mission_assignments WHERE mission_id=:id
          AND released_at IS NULL AND response<>'DECLINED')
    """),
            {"id": mission},
        )
        is True
    )


async def reopen_declined(session: AsyncSession, assignment: UUID) -> bool:
    return (
        await session.scalar(
            text("SELECT platform.reopen_declined_mission(:id)"), {"id": assignment}
        )
        is True
    )


async def notify(
    session: AsyncSession, assignment: UUID, correlation: UUID, *, declined: bool
) -> None:
    await session.execute(
        text("""
        INSERT INTO platform.outbox(kind,payload,correlation_id) VALUES ('PUSH',
            jsonb_build_object('assignment_id',CAST(:id AS uuid),
                               'declined',CAST(:declined AS boolean)),
            :correlation)
    """),
        {"id": assignment, "correlation": correlation, "declined": declined},
    )
