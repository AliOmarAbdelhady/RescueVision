"""Route planning stays inside app.plan_routes. All SQL parameters are bound."""

from uuid import UUID

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from rescuevision_api.core.pagination import Position
from rescuevision_api.routing import schemas as m
from rescuevision_api.routing.directions import steps


async def endpoints(session: AsyncSession, incident: UUID, body: m.Request) -> m.Endpoints | None:
    dest = body.destination
    row = (
        (
            await session.execute(
                text("""
      WITH context AS (
        SELECT i.id,ST_SetSRID(ST_Point(:lon,:lat),4326) AS origin,
               coalesce(c.location,f.geom,ST_SetSRID(ST_Point(:x,:y),4326)) AS dest,
               coalesce(CAST(:vehicle AS uuid),(
                 SELECT (array_agg(DISTINCT a.vehicle_id))[1] FROM mission_assignments a
                 WHERE a.mission_id=m.id AND a.released_at IS NULL AND a.response<>'DECLINED'
                 HAVING count(DISTINCT a.vehicle_id)=1
               )) AS vehicle,i.area
        FROM incidents i LEFT JOIN missions m ON m.incident_id=i.id AND m.id=:mission
        LEFT JOIN assistance_cases c ON c.incident_id=i.id AND c.id=:case
        LEFT JOIN facilities f ON f.id=:facility
        WHERE i.id=:incident AND (:mission IS NULL OR
             (m.agency_id=app.current_agency_id() AND m.status NOT IN ('CANCELLED','COMPLETED')))
      )
      SELECT start_node.id AS start_id,end_node.id AS end_id,v.id AS vehicle_id,
             coalesce(v.max_water_depth_cm,0) AS max_depth,v.vehicle_type,
             jsonb_build_object('lon',ST_X(ctx.dest),'lat',ST_Y(ctx.dest)) AS destination
      FROM context ctx JOIN vehicles v ON v.id=ctx.vehicle
      CROSS JOIN LATERAL (
        SELECT id FROM road_nodes WHERE incident_id=ctx.id
          AND ST_DWithin(geom::geography,ctx.origin::geography,500)
        ORDER BY geom::geography <-> ctx.origin::geography LIMIT 1
      ) start_node
      CROSS JOIN LATERAL (
        SELECT id FROM road_nodes WHERE incident_id=ctx.id
          AND ST_DWithin(geom::geography,ctx.dest::geography,500)
        ORDER BY geom::geography <-> ctx.dest::geography LIMIT 1
      ) end_node
      WHERE v.agency_id=app.current_agency_id() AND v.status<>'OUT_OF_SERVICE'
        AND ST_Covers(ctx.area,ctx.origin) AND ST_Covers(ctx.area,ctx.dest)
    """),
                {
                    "incident": incident,
                    "mission": body.mission_id,
                    "vehicle": body.vehicle_id,
                    "case": body.destination_case_id,
                    "facility": body.destination_facility_id,
                    "lon": body.origin.lon,
                    "lat": body.origin.lat,
                    "x": dest.lon if dest else None,
                    "y": dest.lat if dest else None,
                },
            )
        )
        .mappings()
        .one_or_none()
    )
    return m.Endpoints.model_validate(row) if row else None


async def options(
    session: AsyncSession, incident: UUID, pair: m.Endpoints, algorithm: m.Algorithm
) -> list[m.Option]:
    rows = await session.execute(
        text("""
        SELECT d.route_rank AS rank,array_agg(d.segment_id ORDER BY d.step) AS segment_ids,
               array_agg(d.node_id=s.target ORDER BY d.step) AS reversed_edges,
               coalesce(array_agg(s.id ORDER BY d.step)
                  FILTER (WHERE s.condition='UNKNOWN'),'{}') AS unverified,
               sum(s.length_m) AS length_m,sum(d.travel_s) AS est_travel_s,
               ST_AsGeoJSON(ST_MakeLine(CASE WHEN d.node_id=s.source THEN s.geom
                    ELSE ST_Reverse(s.geom) END ORDER BY d.step))::jsonb->'coordinates'
                    AS coordinates
        FROM app.plan_routes(:incident,:start,:end,:vehicle,:algorithm) d
        JOIN road_segments s ON s.id=d.segment_id AND s.incident_id=:incident
        GROUP BY d.route_rank ORDER BY d.route_rank
    """),
        {
            "incident": incident,
            "start": pair.start_id,
            "end": pair.end_id,
            "vehicle": pair.vehicle_id,
            "algorithm": algorithm,
        },
    )
    found = [m.Option.model_validate(row) for row in rows.mappings()]
    streets = await _steps(session, [(o.segment_ids, o.reversed_edges) for o in found])
    return [o.model_copy(update={"steps": s}) for o, s in zip(found, streets, strict=True)]


async def _steps(
    session: AsyncSession, paths: list[tuple[list[int], list[bool]]]
) -> list[list[m.Step]]:
    """Directions for every path in one query."""
    edges = [(i, *edge) for i, path in enumerate(paths) for edge in zip(*path, strict=True)]
    rows = await session.execute(
        text("""
        SELECT u.path,s.name AS street,s.length_m,
               jsonb_build_object('lon',ST_X(ST_StartPoint(d.line)),
                                  'lat',ST_Y(ST_StartPoint(d.line))) AS start,
               coalesce(degrees(ST_Azimuth(ST_StartPoint(d.line)::geography,
                        ST_PointN(d.line,2)::geography)),0) AS heading_start,
               coalesce(degrees(ST_Azimuth(ST_PointN(d.line,-2)::geography,
                        ST_EndPoint(d.line)::geography)),0) AS heading_end
        FROM unnest(CAST(:paths AS integer[]),CAST(:ids AS bigint[]),CAST(:back AS boolean[]))
             WITH ORDINALITY u(path,id,back,ord)
        JOIN road_segments s ON s.id=u.id
        CROSS JOIN LATERAL (
          SELECT CASE WHEN u.back THEN ST_Reverse(s.geom) ELSE s.geom END AS line) d
        ORDER BY u.ord
    """),
        {
            "paths": [path for path, _, _ in edges],
            "ids": [segment for _, segment, _ in edges],
            "back": [back for _, _, back in edges],
        },
    )
    legs: list[list[m.Leg]] = [[] for _ in paths]
    for row in rows.mappings():
        legs[row["path"]].append(m.Leg.model_validate(row))
    return [steps(path) for path in legs]


async def blockers(session: AsyncSession, incident: UUID, depth: int) -> list[int]:
    result = await session.scalars(
        text("""
        SELECT id FROM road_segments WHERE incident_id=:incident
          AND (condition IN ('BLOCKED','HAZARD_CLOSED') OR water_depth_cm>:depth
               OR (condition='FLOODED' AND water_depth_cm IS NULL))
        ORDER BY id LIMIT 100
    """),
        {"incident": incident, "depth": depth},
    )
    return list(result)


async def lock(session: AsyncSession, incident: UUID, body: m.Save) -> bool:
    await session.execute(
        text("""
        SELECT pg_advisory_xact_lock(hashtextextended(CAST(CAST(:id AS uuid) AS text),552))
    """),
        {"id": body.mission_id},
    )
    if not await session.scalar(
        text("""
       SELECT id FROM missions WHERE id=:mission AND incident_id=:incident
         AND agency_id=app.current_agency_id() AND status NOT IN ('COMPLETED','CANCELLED')
    """),
        {"mission": body.mission_id, "incident": incident},
    ):
        return False
    result = await session.scalars(
        text("""
       SELECT id FROM road_segments WHERE incident_id=:incident
         AND id=ANY(CAST(:segments AS bigint[])) ORDER BY id FOR SHARE
    """),
        {"segments": body.segment_ids, "incident": incident},
    )
    return len(result.all()) == len(body.segment_ids)


async def save(
    session: AsyncSession, incident: UUID, body: m.Save, pair: m.Endpoints, choice: m.Option
) -> UUID:
    await session.execute(
        text("""
        UPDATE routes SET status='SUPERSEDED' WHERE incident_id=:id
           AND mission_id=:mission AND status='ACTIVE'
    """),
        {"id": incident, "mission": body.mission_id},
    )
    identifier: UUID = (
        await session.execute(
            text("""
        WITH created AS (
          INSERT INTO routes(incident_id,mission_id,requested_by,vehicle_type,origin,destination,
              destination_case_id,destination_facility_id,algorithm,rank,geom,length_m,est_travel_s)
          SELECT :incident,:mission,app.current_user_id(),CAST(:vehicle AS vehicle_type),
              ST_SetSRID(ST_Point(:lon,:lat),4326),ST_SetSRID(ST_Point(:x,:y),4326),
              :case,:facility,CAST(:algorithm AS route_algorithm),:rank,
              ST_MakeLine(CASE WHEN u.rev THEN ST_Reverse(s.geom) ELSE s.geom END ORDER BY u.ord),
              :length,:seconds
          FROM unnest(CAST(:segments AS bigint[]),CAST(:reverse AS boolean[]))
             WITH ORDINALITY u(id,rev,ord) JOIN road_segments s ON s.id=u.id
          RETURNING id
        ), warned AS (
          INSERT INTO notifications(user_id,incident_id,kind,title,body,route_id,next_delivery_at)
          SELECT DISTINCT coalesce(a.user_id,t.user_id),:incident,
            'ROUTE_CHANGED'::notification_kind,'notifications.route_changed.title',
            'notifications.route_changed.body',c.id,now()
          FROM created c CROSS JOIN mission_assignments a LEFT JOIN team_members t
            ON t.team_id=a.team_id AND t.left_at IS NULL
          WHERE a.mission_id=:mission AND a.released_at IS NULL AND a.response<>'DECLINED'
            AND coalesce(a.user_id,t.user_id) IS NOT NULL
        )
        SELECT id FROM created
    """),
            {
                "incident": incident,
                "mission": body.mission_id,
                "vehicle": pair.vehicle_type,
                "lon": body.origin.lon,
                "lat": body.origin.lat,
                "x": pair.destination.lon,
                "y": pair.destination.lat,
                "case": body.destination_case_id,
                "facility": body.destination_facility_id,
                "algorithm": body.algorithm,
                "rank": body.rank,
                "length": choice.length_m,
                "seconds": choice.est_travel_s,
                "segments": choice.segment_ids,
                "reverse": choice.reversed_edges,
            },
        )
    ).scalar_one()
    # The route_segments policy reads the parent through a fresh statement
    # snapshot. A sibling data-modifying CTE cannot see the inserted route.
    await session.execute(
        text("""
        INSERT INTO route_segments(route_id,seq,segment_id)
        SELECT :id,u.ord,u.id FROM unnest(CAST(:segments AS bigint[]))
          WITH ORDINALITY u(id,ord)
    """),
        {"id": identifier, "segments": choice.segment_ids},
    )
    return identifier


async def routes(
    session: AsyncSession, incident: UUID, query: m.RouteQuery, after: Position | None
) -> list[m.Summary]:
    rows = await session.execute(
        text("""
        SELECT id,mission_id,status,algorithm,rank,length_m,est_travel_s,vehicle_type,
               computed_at,invalidated_by_alert_id
        FROM routes WHERE incident_id=:id AND (CAST(:after AS uuid) IS NULL OR id<:after)
          AND (CAST(:mission AS uuid) IS NULL OR mission_id=:mission)
          AND (CAST(:status AS route_status) IS NULL OR status=:status)
          AND (CAST(:alert AS uuid) IS NULL OR invalidated_by_alert_id=:alert)
        ORDER BY id DESC LIMIT :size
    """),
        {
            "id": incident,
            "after": after.last_id if after else None,
            "mission": query.mission_id,
            "status": query.status,
            "alert": query.invalidated_by_alert_id,
            "size": query.limit + 1,
        },
    )
    return [m.Summary.model_validate(row) for row in rows.mappings()]


async def detail(session: AsyncSession, incident: UUID, route: UUID) -> m.Detail | None:
    row = (
        (
            await session.execute(
                text("""
        SELECT r.id,r.mission_id,r.status,r.algorithm,r.rank,r.length_m,r.est_travel_s,
               r.vehicle_type,r.computed_at,r.invalidated_by_alert_id,a.title AS alert_title,
               ST_AsGeoJSON(r.geom)::jsonb->'coordinates' AS coordinates,
               ARRAY(SELECT segment_id FROM route_segments WHERE route_id=r.id
                     ORDER BY seq) AS segment_ids,
               ARRAY(SELECT NOT coalesce(e.source IN (e.prev_source,e.prev_target),
                               ST_Equals(ST_StartPoint(e.geom),ST_StartPoint(r.geom)))
                     FROM (SELECT rs.seq,s.source,s.geom,
                                  lag(s.source) OVER w AS prev_source,
                                  lag(s.target) OVER w AS prev_target
                           FROM route_segments rs JOIN road_segments s ON s.id=rs.segment_id
                           WHERE rs.route_id=r.id WINDOW w AS (ORDER BY rs.seq)) e
                     ORDER BY e.seq) AS reversed_edges,
               ARRAY(SELECT s.id FROM road_segments s JOIN route_segments rs ON s.id=rs.segment_id
                     WHERE rs.route_id=r.id AND s.condition='UNKNOWN' ORDER BY rs.seq) AS unverified
        FROM routes r LEFT JOIN compound_alerts a ON a.id=r.invalidated_by_alert_id
        WHERE r.incident_id=:incident AND r.id=:id
    """),
                {"id": route, "incident": incident},
            )
        )
        .mappings()
        .one_or_none()
    )
    if row is None:
        return None
    found = m.Detail.model_validate(row)
    (streets,) = await _steps(session, [(found.segment_ids, row["reversed_edges"])])
    return found.model_copy(update={"steps": streets})


async def mission_route(session: AsyncSession, mission: UUID) -> tuple[UUID, UUID] | None:
    row = (
        await session.execute(
            text("""
        SELECT incident_id,id FROM routes WHERE mission_id=:id
          AND status IN ('ACTIVE','INVALIDATED')
        ORDER BY (status='ACTIVE') DESC,computed_at DESC,id DESC LIMIT 1
    """),
            {"id": mission},
        )
    ).one_or_none()
    return (row.incident_id, row.id) if row else None
