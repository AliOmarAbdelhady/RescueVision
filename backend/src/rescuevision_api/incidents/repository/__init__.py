"""Incident and participation queries. Every statement runs as the session user."""

from typing import Any, cast
from uuid import UUID

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from rescuevision_api.core.inputs import BBox
from rescuevision_api.core.pagination import Position
from rescuevision_api.incidents import schemas as m

_LIST = text("""
    SELECT i.id,i.code,i.name,i.disaster_type,i.status,i.severity,i.lead_agency_id,
           i.is_historical,i.started_at,i.closed_at,a.status AS participation_status,
           jsonb_build_object(
             'operations',i.id=ANY((SELECT app.operational_incident_ids())::uuid[]),
             'manage_roster',a.status IS NOT DISTINCT FROM 'ACTIVE'
               AND (SELECT app.has_permission('incident.assign')),
             'upload',a.status IS NOT DISTINCT FROM 'ACTIVE' AND i.status<>'CLOSED'
               AND NOT i.is_historical AND (SELECT app.has_permission('imagery.upload')),
             'analyze',a.status IS NOT DISTINCT FROM 'ACTIVE' AND i.status<>'CLOSED'
               AND NOT i.is_historical AND (SELECT app.has_permission('analysis.run'))
           ) AS capabilities,
           (SELECT g.expires_at FROM platform.incident_assignments g WHERE g.incident_id=i.id
             AND g.user_id=app.current_user_id() AND g.state='ACTIVE') AS access_expires_at
      FROM incidents i LEFT JOIN incident_agencies a ON a.incident_id=i.id
       AND a.agency_id=app.current_agency_id()
     WHERE (CAST(:after AS uuid) IS NULL OR i.id < :after)
       AND (CAST(:status AS incident_status) IS NULL OR i.status=:status)
       AND (CAST(:disaster_type AS disaster_type) IS NULL OR i.disaster_type=:disaster_type)
       AND (CAST(:is_historical AS boolean) IS NULL OR i.is_historical=:is_historical)
       AND (CAST(:participation_status AS participation_status) IS NULL
            OR a.status=:participation_status)
       AND (CAST(:q AS text) IS NULL OR strpos(lower(i.name),lower(:q))>0
            OR strpos(lower(i.code),lower(:q))>0)
     ORDER BY i.id DESC LIMIT :size
""")
_DETAIL = text("""
    SELECT i.id,i.code,i.name,i.disaster_type,i.status,i.severity,i.lead_agency_id,
           i.is_historical,i.started_at,i.closed_at,a.status AS participation_status,
           jsonb_build_object(
             'operations',i.id=ANY((SELECT app.operational_incident_ids())::uuid[]),
             'manage_roster',a.status IS NOT DISTINCT FROM 'ACTIVE'
               AND (SELECT app.has_permission('incident.assign')),
             'upload',a.status IS NOT DISTINCT FROM 'ACTIVE' AND i.status<>'CLOSED'
               AND NOT i.is_historical AND (SELECT app.has_permission('imagery.upload')),
             'analyze',a.status IS NOT DISTINCT FROM 'ACTIVE' AND i.status<>'CLOSED'
               AND NOT i.is_historical AND (SELECT app.has_permission('analysis.run'))
           ) AS capabilities,
           (SELECT g.expires_at FROM platform.incident_assignments g WHERE g.incident_id=i.id
             AND g.user_id=app.current_user_id() AND g.state='ACTIVE') AS access_expires_at,
           ST_AsGeoJSON(i.area,15)::jsonb AS area
      FROM incidents i LEFT JOIN incident_agencies a ON a.incident_id=i.id
       AND a.agency_id=app.current_agency_id()
     WHERE i.id=:id
""")
_PARTICIPANTS = text("""
    SELECT p.agency_id,p.participation,p.status,p.invited_at,p.joined_at,
           a.name AS agency_name,a.agency_type
      FROM incident_agencies p JOIN agencies a ON a.id=p.agency_id
     WHERE p.incident_id=:id AND (CAST(:after AS uuid) IS NULL OR p.agency_id>:after)
     ORDER BY p.agency_id LIMIT :size
""")


async def list_incidents(
    session: AsyncSession, query: m.IncidentQuery, after: Position | None
) -> list[m.Summary]:
    values = query.model_dump(exclude={"limit", "cursor"})
    rows = await session.execute(
        _LIST, {**values, "after": after.last_id if after else None, "size": query.limit + 1}
    )
    return [m.Summary.model_validate(row) for row in rows.mappings()]


async def detail(session: AsyncSession, incident: UUID) -> dict[str, Any] | None:
    row = (await session.execute(_DETAIL, {"id": incident})).mappings().one_or_none()
    return dict(row) if row else None


async def participants(
    session: AsyncSession, incident: UUID, after: Position | None, limit: int
) -> list[m.Participant]:
    rows = await session.execute(
        _PARTICIPANTS,
        {"id": incident, "after": after.last_id if after else None, "size": limit + 1},
    )
    return [m.Participant.model_validate(row) for row in rows.mappings()]


async def serialize(session: AsyncSession, incident: UUID | None) -> None:
    await session.execute(
        text("SELECT pg_advisory_xact_lock(hashtextextended(:key, 0))"),
        {"key": f"incident:{incident}" if incident else "incident:declare"},
    )


async def valid_area(session: AsyncSession, area: str) -> bool:
    return (
        await session.scalar(
            text("SELECT ST_IsValid(ST_GeomFromGeoJSON(CAST(:area AS text)))"), {"area": area}
        )
        is True
    )


async def overlap(session: AsyncSession, area: str) -> str:
    """NONE, VISIBLE, or HIDDEN: a live incident here that the caller may not see."""
    return cast(
        "str",
        await session.scalar(
            text("SELECT platform.incident_overlap(ST_GeomFromGeoJSON(CAST(:area AS text)))"),
            {"area": area},
        ),
    )


async def declare(session: AsyncSession, body: m.IncidentCreate, code: str) -> UUID:
    return cast(
        "UUID",
        await session.scalar(
            text("""
        SELECT platform.declare_incident(:code,:name,CAST(:kind AS disaster_type),
               CAST(:severity AS smallint),ST_GeomFromGeoJSON(CAST(:area AS text)))
    """),
            {
                "code": code,
                "name": body.name,
                "kind": body.disaster_type,
                "severity": body.severity,
                "area": body.area.geojson(),
            },
        ),
    )


async def edit(session: AsyncSession, incident: UUID, body: m.IncidentEdit) -> None:
    await session.execute(
        text("""
        UPDATE incidents SET name=coalesce(:name,name),severity=coalesce(:severity,severity),
            area=coalesce(ST_GeomFromGeoJSON(CAST(:area AS text)),area)
        WHERE id=:id
    """),
        {
            "id": incident,
            "name": body.name,
            "severity": body.severity,
            "area": body.area.geojson() if body.area else None,
        },
    )


async def transition(session: AsyncSession, incident: UUID, status: str) -> None:
    await session.execute(
        text("""
        UPDATE incidents SET status=CAST(:status AS incident_status),
            closed_at=CASE WHEN CAST(:status AS incident_status)='CLOSED' THEN now() END
        WHERE id=:id
    """),
        {"id": incident, "status": status},
    )


async def invite(
    session: AsyncSession, incident: UUID, agency: UUID, correlation: UUID
) -> m.Participant | None:
    args = {"id": incident, "agency": agency}
    row = (
        (
            await session.execute(
                text("""
        INSERT INTO incident_agencies(incident_id,agency_id,invited_by)
        SELECT :id,id,app.current_user_id() FROM agencies WHERE id=:agency AND is_active
        ON CONFLICT (incident_id,agency_id) DO NOTHING
        RETURNING agency_id,participation,status,invited_at,joined_at,
                  (SELECT name FROM agencies a WHERE a.id=agency_id) AS agency_name
    """),
                args,
            )
        )
        .mappings()
        .one_or_none()
    )
    if row is None:
        return None
    await session.execute(
        text("""
        INSERT INTO platform.outbox(kind,payload,correlation_id)
        VALUES ('PUSH',jsonb_build_object('incident_id',CAST(:id AS uuid),
           'invited_agency_id',CAST(:agency AS uuid)),:correlation)
    """),
        {**args, "correlation": correlation},
    )
    return m.Participant.model_validate(row)


async def withdraw(session: AsyncSession, incident: UUID, agency: UUID) -> m.Participant | None:
    row = (
        (
            await session.execute(
                text("""
        UPDATE incident_agencies SET status='WITHDRAWN'
        WHERE incident_id=:id AND agency_id=:agency AND participation='SUPPORT'
          AND status IN ('ACTIVE','INVITED')
        RETURNING agency_id,participation,status,invited_at,joined_at,
                  (SELECT name FROM agencies a WHERE a.id=agency_id) AS agency_name
    """),
                {"id": incident, "agency": agency},
            )
        )
        .mappings()
        .one_or_none()
    )
    return m.Participant.model_validate(row) if row else None


async def leave(session: AsyncSession, incident: UUID) -> m.Participant:
    row = (
        (
            await session.execute(
                text("""
        SELECT p.agency_id,p.participation,p.status,p.invited_at,p.joined_at,a.name AS agency_name
        FROM app.withdraw_from_incident(:id) p JOIN agencies a ON a.id=p.agency_id
    """),
                {"id": incident},
            )
        )
        .mappings()
        .one()
    )
    return m.Participant.model_validate(row)


async def list_zones(
    session: AsyncSession, incident: UUID, query: m.ZoneQuery, after: Position | None
) -> list[m.Zone]:
    box = BBox.parse(query.bbox) if query.bbox else None
    rows = await session.execute(
        text("""
        SELECT id,incident_id,name,zone_type,ST_AsGeoJSON(geom,15)::jsonb AS geom
        FROM zones WHERE incident_id=:id AND (CAST(:after AS uuid) IS NULL OR id>:after)
          AND (CAST(:kind AS zone_type) IS NULL OR zone_type=:kind)
          AND (CAST(:west AS float8) IS NULL OR ST_Intersects(geom,
               ST_MakeEnvelope(:west,:south,:east,:north,4326)))
        ORDER BY id LIMIT :size
    """),
        {
            "id": incident,
            "after": after.last_id if after else None,
            "kind": query.zone_type,
            "west": box.min_lon if box else None,
            "south": box.min_lat if box else None,
            "east": box.max_lon if box else None,
            "north": box.max_lat if box else None,
            "size": query.limit + 1,
        },
    )
    return [m.Zone.model_validate(row) for row in rows.mappings()]


async def covered(session: AsyncSession, incident: UUID, geom: str) -> bool:
    return (
        await session.scalar(
            text("""
        SELECT CASE WHEN ST_IsValid(g) THEN ST_Covers(i.area,g) ELSE false END
        FROM incidents i CROSS JOIN (SELECT ST_GeomFromGeoJSON(CAST(:geom AS text)) g) shape
        WHERE i.id=:id
    """),
            {"id": incident, "geom": geom},
        )
        is True
    )


async def save_zone(
    session: AsyncSession, incident: UUID, zone: UUID | None, body: m.ZoneCreate | m.ZoneEdit | None
) -> m.Zone | None:
    args: dict[str, Any] = {"incident": incident, "zone": zone}
    if body is not None:
        args.update(
            name=body.name,
            kind=body.zone_type,
            geom=body.geom.model_dump_json() if body.geom else None,
        )
    if zone is None:
        stmt = text("""
            INSERT INTO zones(incident_id,name,zone_type,geom,created_by)
            VALUES (:incident,:name,:kind,ST_GeomFromGeoJSON(CAST(:geom AS text)),
                    app.current_user_id())
            RETURNING id,incident_id,name,zone_type,ST_AsGeoJSON(geom,15)::jsonb AS geom
        """)
    elif body is None:
        stmt = text("""
            DELETE FROM zones WHERE incident_id=:incident AND id=:zone
            RETURNING id,incident_id,name,zone_type,ST_AsGeoJSON(geom,15)::jsonb AS geom
        """)
    else:
        stmt = text("""
            UPDATE zones SET name=coalesce(:name,name),zone_type=coalesce(:kind,zone_type),
                geom=coalesce(ST_GeomFromGeoJSON(CAST(:geom AS text)),geom)
            WHERE incident_id=:incident AND id=:zone
            RETURNING id,incident_id,name,zone_type,ST_AsGeoJSON(geom,15)::jsonb AS geom
        """)
    row = (await session.execute(stmt, args)).mappings().one_or_none()
    return m.Zone.model_validate(row) if row else None
