"""Incident-scoped PostGIS operations. The service owns the transaction."""

from uuid import UUID

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from rescuevision_api.core.pagination import Position
from rescuevision_api.hazards import schemas as m


def _params(
    incident: UUID, q: m.HazardQuery | m.AssetQuery, after: Position | None
) -> dict[str, object]:
    box = q.bbox
    return {
        "incident": incident,
        "after": after.last_id if after else None,
        "size": q.limit + 1,
        "west": box.min_lon if box else None,
        "south": box.min_lat if box else None,
        "east": box.max_lon if box else None,
        "north": box.max_lat if box else None,
    }


async def hazards(
    session: AsyncSession, incident: UUID, q: m.HazardQuery, after: Position | None
) -> list[m.Hazard]:
    rows = await session.execute(
        text("""
       SELECT id,hazard_type,ST_AsGeoJSON(geom)::jsonb AS geom,origin,severity,status,
              location_error_m,observed_at,expires_at
       FROM hazards WHERE incident_id=:incident AND severity>=:severity
         AND (CAST(:after AS uuid) IS NULL OR id<:after)
         AND (CAST(:type AS hazard_type) IS NULL OR hazard_type=:type)
         AND (CAST(:status AS hazard_status) IS NULL OR status=:status)
         AND (CAST(:origin AS hazard_origin) IS NULL OR origin=:origin)
         AND (CAST(:west AS float8) IS NULL OR
              ST_Intersects(geom,ST_MakeEnvelope(:west,:south,:east,:north,4326)))
       ORDER BY id DESC LIMIT :size
    """),
        {
            **_params(incident, q, after),
            "type": q.hazard_type,
            "origin": q.origin,
            "severity": q.min_severity,
            "status": q.status,
        },
    )
    return [m.Hazard.model_validate(row) for row in rows.mappings()]


async def assets(
    session: AsyncSession, incident: UUID, q: m.AssetQuery, after: Position | None
) -> list[m.Asset]:
    rows = await session.execute(
        text("""
       SELECT id,asset_type,ST_AsGeoJSON(geom)::jsonb AS geom,operator,voltage_kv,
              power_state,state_updated_at
       FROM infrastructure_assets WHERE incident_id=:incident
         AND (CAST(:after AS uuid) IS NULL OR id<:after)
         AND (CAST(:type AS asset_type) IS NULL OR asset_type=:type)
         AND (CAST(:power AS power_state) IS NULL OR power_state=:power)
         AND (CAST(:west AS float8) IS NULL OR
              ST_Intersects(geom,ST_MakeEnvelope(:west,:south,:east,:north,4326)))
       ORDER BY id DESC LIMIT :size
    """),
        {**_params(incident, q, after), "type": q.asset_type, "power": q.power_state},
    )
    return [m.Asset.model_validate(row) for row in rows.mappings()]


async def detail(session: AsyncSession, incident: UUID, hazard: UUID) -> m.Detail | None:
    row = (
        (
            await session.execute(
                text("""
        SELECT id,hazard_type,ST_AsGeoJSON(geom)::jsonb AS geom,origin,severity,status,
               location_error_m,observed_at,expires_at,
               ARRAY(SELECT alert_id FROM compound_alert_sources
                     WHERE hazard_id=h.id ORDER BY alert_id) AS alert_ids
        FROM hazards h WHERE incident_id=:incident AND id=:id
    """),
                {"incident": incident, "id": hazard},
            )
        )
        .mappings()
        .one_or_none()
    )
    return m.Detail.model_validate(row) if row else None


async def report(session: AsyncSession, incident: UUID, body: m.Report) -> UUID | None:
    identifier: UUID | None = await session.scalar(
        text("""
        WITH feature AS (SELECT ST_GeomFromGeoJSON(CAST(:geom AS text)) AS shape)
        INSERT INTO hazards(incident_id,hazard_type,geom,origin,severity,reported_by,
                            location_error_m,attributes,expires_at)
        SELECT i.id,CAST(:type AS hazard_type),shape,'RESPONDER_REPORTED',:severity,
               app.current_user_id(),:accuracy,CAST(:attrs AS jsonb),:expires
        FROM incidents i CROSS JOIN feature WHERE i.id=:incident
          AND ST_IsValid(shape) AND ST_Covers(i.area,shape)
          AND (CAST(:expires AS timestamptz) IS NULL OR :expires>now())
        RETURNING id
    """),
        {
            "incident": incident,
            "geom": body.geom.model_dump_json(),
            "type": body.hazard_type,
            "severity": body.severity,
            "accuracy": body.location_error_m,
            "attrs": body.attributes.model_dump_json(exclude_none=True),
            "expires": body.expires_at,
        },
    )
    return identifier


async def change(session: AsyncSession, incident: UUID, hazard: UUID, body: m.Change) -> bool:
    if body.note:
        await session.execute(text("SELECT platform.set_change_note(:note)"), {"note": body.note})
    return (
        await session.scalar(
            text("""
        UPDATE hazards SET status=:status WHERE incident_id=:incident AND id=:id
          AND status IN ('SUSPECTED','CONFIRMED') AND status<>:status
          AND (:status<>'CONFIRMED' OR expires_at IS NULL OR expires_at>now())
        RETURNING id
    """),
            {"incident": incident, "id": hazard, "status": body.status},
        )
        is not None
    )


async def add_asset(session: AsyncSession, incident: UUID, body: m.AssetCreate) -> m.Asset | None:
    row = (
        (
            await session.execute(
                text("""
        WITH feature AS (SELECT ST_GeomFromGeoJSON(CAST(:geom AS text)) AS shape)
        INSERT INTO infrastructure_assets(incident_id,asset_type,geom,operator,voltage_kv,
                                          power_state,state_updated_at)
        SELECT i.id,CAST(:type AS asset_type),shape,:operator,:voltage,:power,now()
        FROM incidents i CROSS JOIN feature WHERE i.id=:incident
          AND ST_IsValid(shape) AND ST_IsSimple(shape) AND ST_Covers(i.area,shape)
        RETURNING id,asset_type,ST_AsGeoJSON(geom)::jsonb AS geom,operator,voltage_kv,
                  power_state,state_updated_at
    """),
                {
                    "incident": incident,
                    "geom": body.geom.model_dump_json(),
                    "type": body.asset_type,
                    "operator": body.operator,
                    "voltage": body.voltage_kv,
                    "power": body.power_state,
                },
            )
        )
        .mappings()
        .one_or_none()
    )
    return m.Asset.model_validate(row) if row else None


async def update_asset(
    session: AsyncSession, incident: UUID, asset: UUID, body: m.Edit | m.SetPower
) -> m.Asset | None:
    edit = body if isinstance(body, m.Edit) else None
    state = body if isinstance(body, m.SetPower) else None
    if state and state.note:
        await session.execute(text("SELECT platform.set_change_note(:note)"), {"note": state.note})
    row = (
        (
            await session.execute(
                text("""
        WITH feature AS (SELECT ST_GeomFromGeoJSON(CAST(:geom AS text)) AS shape)
        UPDATE infrastructure_assets a SET geom=coalesce(shape,a.geom),
          operator=CASE WHEN :operator_set THEN :operator ELSE a.operator END,
          voltage_kv=CASE WHEN :voltage_set THEN :voltage ELSE a.voltage_kv END,
          power_state=coalesce(CAST(:power AS power_state),a.power_state),
          state_updated_at=CASE WHEN :power IS NULL THEN a.state_updated_at ELSE now() END
        FROM incidents i CROSS JOIN feature
        WHERE a.id=:id AND a.incident_id=:incident AND i.id=a.incident_id
          AND (shape IS NULL OR (ST_IsValid(shape) AND ST_IsSimple(shape)
               AND ST_Covers(i.area,shape)))
        RETURNING a.id,asset_type,ST_AsGeoJSON(a.geom)::jsonb AS geom,operator,voltage_kv,
                  power_state,state_updated_at
    """),
                {
                    "id": asset,
                    "incident": incident,
                    "geom": edit.geom.model_dump_json() if edit and edit.geom else None,
                    "operator_set": "operator" in body.model_fields_set,
                    "operator": edit.operator if edit else None,
                    "voltage_set": "voltage_kv" in body.model_fields_set,
                    "voltage": edit.voltage_kv if edit else None,
                    "power": state.power_state if state else None,
                },
            )
        )
        .mappings()
        .one_or_none()
    )
    return m.Asset.model_validate(row) if row else None


async def evaluate(session: AsyncSession, incident: UUID, correlation: UUID) -> None:
    """Publish all effects of this evaluation in one statement per event set."""
    # Idempotent commands run in a savepoint. Its row versions carry the
    # subtransaction ID, so use returned IDs and match closures to their routes.
    raised = await session.scalars(text("SELECT evaluate_hazard_rules(:id)"), {"id": incident})
    await session.execute(
        text("""
        WITH changes AS (
            SELECT 'alert.raised' AS kind,jsonb_build_object('alert_id',id) AS body,
                   jsonb_build_array(jsonb_build_object('all',true)) AS audience
            FROM compound_alerts WHERE incident_id=:id AND id=ANY(CAST(:raised AS uuid[]))
            UNION ALL
            SELECT DISTINCT 'roads.closed',jsonb_build_object('alert_id',a.id),
                    jsonb_build_array(jsonb_build_object('all',true))
            FROM alert_closed_segments c JOIN compound_alerts a ON a.id=c.alert_id
            WHERE a.incident_id=:id AND c.closed_at=now()
            UNION ALL
            SELECT 'route.invalidated',jsonb_build_object('route_id',r.id),
              CASE WHEN m.id IS NOT NULL THEN
                jsonb_build_array(jsonb_build_object('agency',m.agency_id))
              ELSE jsonb_build_array(jsonb_build_object('users',jsonb_build_array(r.requested_by)))
              END
            FROM routes r LEFT JOIN missions m ON m.id=r.mission_id
            WHERE r.incident_id=:id AND r.status='INVALIDATED'
              AND EXISTS (SELECT FROM alert_closed_segments c
                          WHERE c.alert_id=r.invalidated_by_alert_id
                            AND c.closed_at=now() AND c.xmin=r.xmin)
              AND (m.id IS NOT NULL OR r.requested_by IS NOT NULL)
        )
        SELECT platform.append_event(:id,kind,1,audience,body,:correlation,NULL) FROM changes
    """),
        {"id": incident, "correlation": correlation, "raised": raised.all()},
    )
