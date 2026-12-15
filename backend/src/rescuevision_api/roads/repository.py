"""Parameterised SQLAlchemy queries for this domain; never commits (B1)."""

from uuid import UUID

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from rescuevision_api.core.inputs import BBox
from rescuevision_api.core.pagination import Position
from rescuevision_api.roads import schemas as m


async def segments(
    session: AsyncSession, incident: UUID, query: m.RoadQuery, after: Position | None
) -> list[m.Segment]:
    box = BBox.parse(query.bbox) if query.bbox else None
    point = query.point()
    rows = await session.execute(
        text("""
        WITH parameters AS (
            SELECT CASE WHEN CAST(:lon AS float8) IS NOT NULL
                    THEN ST_SetSRID(ST_MakePoint(:lon,:lat),4326)::geography END AS pt
        ), matches AS (
            SELECT id,name,road_class,condition,length_m,water_depth_cm,cost,reverse_cost,
                   ST_AsGeoJSON(geom)::jsonb->'coordinates' AS coordinates,
                   ST_Distance(geom::geography,pt) AS distance_m
            FROM road_segments CROSS JOIN parameters WHERE incident_id=:incident
              AND (CAST(:condition AS road_condition) IS NULL OR condition=:condition)
              AND (CAST(:class AS road_class) IS NULL OR road_class=:class)
              AND (NOT :closed OR (cost<0 AND reverse_cost<0))
              AND (CAST(:west AS float8) IS NULL OR
                   ST_Intersects(geom,ST_MakeEnvelope(:west,:south,:east,:north,4326)))
              AND (pt IS NULL OR ST_DWithin(geom::geography,pt,:radius))
        )
        SELECT * FROM matches WHERE CAST(:after AS bigint) IS NULL OR
            (coalesce(distance_m,0),id)>(:distance,:after)
        ORDER BY coalesce(distance_m,0),id LIMIT :size
    """),
        {
            "incident": incident,
            "condition": query.condition,
            "class": query.road_class,
            "closed": query.closed_only,
            "west": box.min_lon if box else None,
            "south": box.min_lat if box else None,
            "east": box.max_lon if box else None,
            "north": box.max_lat if box else None,
            "lon": point.lon if point else None,
            "lat": point.lat if point else None,
            "radius": query.radius_m,
            "distance": after.sort_value if after else None,
            "after": after.last_id if after else None,
            "size": query.limit + 1,
        },
    )
    return [m.Segment.model_validate(r) for r in rows.mappings()]


async def detail(session: AsyncSession, incident: UUID, segment: int) -> m.Detail | None:
    row = (
        (
            await session.execute(
                text("""
        SELECT s.id,name,road_class,condition,length_m,water_depth_cm,cost,reverse_cost,
               ST_AsGeoJSON(geom)::jsonb->'coordinates' AS coordinates,NULL AS distance_m,
               ARRAY(SELECT a.id FROM alert_closed_segments c JOIN compound_alerts a
                     ON c.alert_id=a.id WHERE c.segment_id=s.id
                     AND a.status IN ('ACTIVE','ACKNOWLEDGED') ORDER BY a.id) AS closing_alerts
        FROM road_segments s WHERE s.id=:segment AND incident_id=:incident
    """),
                {"incident": incident, "segment": segment},
            )
        )
        .mappings()
        .one_or_none()
    )
    return m.Detail.model_validate(row) if row else None


async def history(
    session: AsyncSession, incident: UUID, segment: int, after: Position | None, limit: int
) -> list[m.Observation] | None:
    rows = await session.execute(
        text("""
        SELECT o.id,o.condition,o.water_depth_cm,o.observed_at,o.reported_by,
               o.inference_run_id,o.citizen_request_id
        FROM road_segments s
        LEFT JOIN road_condition_observations o ON s.id=o.segment_id
          AND (CAST(:after AS bigint) IS NULL OR (o.observed_at,o.id)<(:stamp,:after))
        WHERE s.incident_id=:incident AND s.id=:segment
        ORDER BY o.observed_at DESC,o.id DESC LIMIT :size
    """),
        {
            "incident": incident,
            "segment": segment,
            "stamp": after.sort_value if after else None,
            "after": after.last_id if after else None,
            "size": limit + 1,
        },
    )
    # A visible segment with no remaining observations yields one null row.
    visible = rows.mappings().all()
    if not visible:
        return None
    return [m.Observation.model_validate(row) for row in visible if row["id"] is not None]


async def lock(session: AsyncSession, incident: UUID, segment: int) -> str | None:
    state: str | None = await session.scalar(
        text("""
       SELECT condition FROM road_segments WHERE incident_id=:incident AND id=:id FOR UPDATE
    """),
        {"incident": incident, "id": segment},
    )
    return state


async def record(
    session: AsyncSession, segment: int, body: m.ObservationInput
) -> tuple[int, bool] | None:
    row = (
        await session.execute(
            text("""
        INSERT INTO road_condition_observations(segment_id,condition,water_depth_cm,
                                                 reported_by,observed_at)
        SELECT :segment,CAST(:condition AS road_condition),:depth,app.current_user_id(),
               coalesce(CAST(:at AS timestamptz),clock_timestamp())
        WHERE CAST(:at AS timestamptz) IS NULL OR :at<=clock_timestamp()
        RETURNING id,observed_at
    """),
            {
                "segment": segment,
                "condition": body.condition,
                "depth": body.water_depth_cm,
                "at": body.observed_at,
            },
        )
    ).one_or_none()
    if not row:
        return None
    changed = await session.scalar(
        text("""
        UPDATE road_segments SET cost=CASE WHEN :blocked THEN -1 ELSE base_travel_s END,
            reverse_cost=CASE WHEN :blocked OR oneway THEN -1 ELSE base_travel_s END
        WHERE id=:id AND condition_updated_at=:stamp AND condition<>'HAZARD_CLOSED'
        RETURNING id
    """),
        {
            "id": segment,
            "stamp": row.observed_at,
            "blocked": body.condition in ("BLOCKED", "FLOODED"),
        },
    )
    return row.id, changed is not None


async def invalidate(
    session: AsyncSession, incident: UUID, segment: int, correlation: UUID
) -> None:
    await session.execute(
        text("""
        WITH cut AS (
           UPDATE routes r SET status='INVALIDATED'
           WHERE r.incident_id=:incident AND r.status='ACTIVE'
            AND EXISTS (SELECT FROM route_segments rs WHERE rs.route_id=r.id
                        AND rs.segment_id=:segment)
           RETURNING r.id,r.mission_id,r.requested_by
        ), warned AS (
           INSERT INTO notifications(user_id,incident_id,kind,title,body,route_id,next_delivery_at)
           SELECT DISTINCT coalesce(a.user_id,t.user_id),:incident,
               'ROUTE_CHANGED'::notification_kind,
               'notifications.route_changed.title','notifications.route_changed.body',c.id,now()
           FROM cut c JOIN mission_assignments a ON a.mission_id=c.mission_id
           LEFT JOIN team_members t ON t.team_id=a.team_id AND t.left_at IS NULL
           WHERE a.released_at IS NULL AND a.response<>'DECLINED'
             AND coalesce(a.user_id,t.user_id) IS NOT NULL
        )
        SELECT platform.append_event(:incident,'route.invalidated',1,
          CASE WHEN m.id IS NOT NULL THEN
                   jsonb_build_array(jsonb_build_object('agency',m.agency_id))
               ELSE
                   jsonb_build_array(jsonb_build_object('users',jsonb_build_array(c.requested_by)))
          END,
          jsonb_build_object('route_id',c.id),:correlation,NULL)
        FROM cut c LEFT JOIN missions m ON m.id=c.mission_id
        WHERE m.id IS NOT NULL OR c.requested_by IS NOT NULL
    """),
        {"incident": incident, "segment": segment, "correlation": correlation},
    )


async def source(session: AsyncSession, incident: UUID, intent: UUID | None) -> UUID | None:
    identifier: UUID | None = await session.scalar(
        text("""
        SELECT result_id FROM platform.upload_intents WHERE incident_id=:incident
          AND status='ACCEPTED' AND purpose='BASE_MAP_IMPORT'
          AND (CAST(:id AS uuid) IS NULL OR id=:id)
        ORDER BY created_at DESC,id DESC LIMIT 1
    """),
        {"incident": incident, "id": intent},
    )
    return identifier
