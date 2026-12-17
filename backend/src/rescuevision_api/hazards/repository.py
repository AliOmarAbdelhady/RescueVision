"""Incident-scoped PostGIS operations. The service owns the transaction."""

from uuid import UUID

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from rescuevision_api.core.pagination import PageQuery, Position
from rescuevision_api.hazards import schemas as m


def _params(
    incident: UUID, q: m.HazardQuery | m.AssetQuery | m.AlertQuery, after: Position | None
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


async def active_alerts(
    session: AsyncSession, query: PageQuery, after: Position | None
) -> list[m.ActiveAlert]:
    rows = await session.execute(
        text("""
       SELECT a.id,a.title,a.severity,a.status,a.triggered_at,r.code AS rule_code,
              a.incident_id,i.name AS incident_name
       FROM compound_alerts a JOIN hazard_rules r ON r.id=a.rule_id
       JOIN incidents i ON i.id=a.incident_id
       WHERE a.status='ACTIVE' AND NOT i.is_historical AND i.status <> 'CLOSED'
         AND ((SELECT app.is_platform_admin()) OR EXISTS (
           SELECT 1 FROM incident_agencies ia WHERE ia.incident_id=i.id
             AND ia.agency_id=(SELECT app.current_agency_id()) AND ia.status='ACTIVE'))
         AND (CAST(:after AS uuid) IS NULL OR (a.triggered_at,a.id)<(:stamp,:after))
       ORDER BY a.triggered_at DESC,a.id DESC LIMIT :size
    """),
        {
            "after": after.last_id if after else None,
            "stamp": after.sort_value if after else None,
            "size": query.limit + 1,
        },
    )
    return [m.ActiveAlert.model_validate(row) for row in rows.mappings()]


async def alerts(
    session: AsyncSession, incident: UUID, q: m.AlertQuery, after: Position | None
) -> list[m.Alert]:
    rows = await session.execute(
        text("""
       SELECT a.id,a.title,a.severity,a.status,a.triggered_at,r.code AS rule_code
       FROM compound_alerts a JOIN hazard_rules r ON r.id=a.rule_id
       WHERE a.incident_id=:incident AND a.severity>=:severity
         AND (CAST(:after AS uuid) IS NULL OR a.id<:after)
         AND (CAST(:status AS alert_status) IS NULL OR a.status=:status)
         AND (CAST(:west AS float8) IS NULL OR
              ST_Intersects(a.danger_zone,ST_MakeEnvelope(:west,:south,:east,:north,4326)))
       ORDER BY a.id DESC LIMIT :size
    """),
        {**_params(incident, q, after), "severity": q.min_severity, "status": q.status},
    )
    return [m.Alert.model_validate(row) for row in rows.mappings()]


async def alert_detail(session: AsyncSession, incident: UUID, alert: UUID) -> m.AlertDetail | None:
    row = (
        (
            await session.execute(
                text("""
       WITH sources AS (
           SELECT h.id,h.hazard_type,h.geom FROM hazards h JOIN compound_alert_sources s
             ON s.hazard_id=h.id WHERE s.alert_id=:alert AND h.incident_id=:incident
       ), partners AS (
           SELECT p.id,p.geom,p.power_state FROM infrastructure_assets p
           JOIN compound_alert_sources s ON s.asset_id=p.id
           WHERE s.alert_id=:alert AND p.incident_id=:incident
       )
       SELECT a.id,a.title,a.severity,a.status,a.triggered_at,r.code AS rule_code,
              a.acknowledged_at,a.resolved_at,a.resolution_note,
              ST_AsGeoJSON(a.danger_zone)::jsonb AS danger_zone,
              ARRAY(SELECT id FROM sources ORDER BY id) AS hazard_ids,
              COALESCE((SELECT jsonb_agg(jsonb_build_object('asset_id',id,
                'power_state',power_state,'treated_as_energized',power_state<>'DE_ENERGIZED')
                ORDER BY id) FROM partners),'[]'::jsonb) AS assets,
              (SELECT min(ST_Distance(h.geom::geography,p.geom::geography))
                 FROM sources h CROSS JOIN (
                     SELECT geom FROM partners UNION ALL SELECT geom FROM sources
                       WHERE hazard_type<>r.primary_hazard_type
                 ) p WHERE h.hazard_type=r.primary_hazard_type) AS distance_m,
              ARRAY(SELECT segment_id FROM alert_closed_segments
                    WHERE alert_id=a.id ORDER BY segment_id) AS closed_segments
       FROM compound_alerts a JOIN hazard_rules r ON r.id=a.rule_id
       WHERE a.incident_id=:incident AND a.id=:alert
    """),
                {"incident": incident, "alert": alert},
            )
        )
        .mappings()
        .one_or_none()
    )
    return m.AlertDetail.model_validate(row) if row else None


async def lock_alert(session: AsyncSession, incident: UUID, alert: UUID) -> str | None:
    # Acquire locks in the engine's order to avoid a deadlock with a new closure.
    await session.execute(
        text("""
        SELECT pg_advisory_xact_lock(hashtextextended(CAST(CAST(:id AS uuid) AS text),511))
    """),
        {"id": incident},
    )
    state: str | None = await session.scalar(
        text("""
        SELECT status FROM compound_alerts WHERE incident_id=:incident AND id=:alert FOR UPDATE
    """),
        {"incident": incident, "alert": alert},
    )
    return state


async def acknowledge(session: AsyncSession, alert: UUID) -> bool:
    return (
        await session.scalar(
            text("""
        UPDATE compound_alerts SET status='ACKNOWLEDGED',acknowledged_at=now(),
               acknowledged_by=app.current_user_id()
        WHERE id=:alert AND status='ACTIVE' RETURNING id
    """),
            {"alert": alert},
        )
        is not None
    )


async def resolve(session: AsyncSession, alert: UUID, body: m.Resolution) -> int:
    count: int = (
        await session.execute(
            text("""
        SELECT resolve_compound_alert(:alert,app.current_user_id(),:note,:false_alarm)
    """),
            {"alert": alert, "note": body.resolution_note, "false_alarm": body.false_alarm},
        )
    ).scalar_one()
    return count


async def rules(session: AsyncSession, q: m.RuleQuery, after: Position | None) -> list[m.Rule]:
    rows = await session.execute(
        text("""
        SELECT id,code,name,description,primary_hazard_type,secondary_kind,secondary_types,
               max_distance_m,danger_buffer_m,resulting_severity,closes_roads,warning_template,
               is_active FROM hazard_rules
        WHERE (CAST(:active AS boolean) IS NULL OR is_active=:active)
          AND (CAST(:kind AS hazard_type) IS NULL OR primary_hazard_type=:kind)
          AND (CAST(:after AS uuid) IS NULL OR id>:after)
        ORDER BY id LIMIT :size
    """),
        {
            "active": q.is_active,
            "kind": q.primary_hazard_type,
            "after": after.last_id if after else None,
            "size": q.limit + 1,
        },
    )
    return [m.Rule.model_validate(row) for row in rows.mappings()]


async def create_rule(session: AsyncSession, body: m.RuleInput) -> m.Rule | None:
    row = (
        (
            await session.execute(
                text("""
        INSERT INTO hazard_rules(code,name,description,primary_hazard_type,secondary_kind,
             secondary_types,max_distance_m,danger_buffer_m,resulting_severity,
             closes_roads,warning_template)
        VALUES (:code,:name,:description,:primary_hazard_type,:secondary_kind,
             :secondary_types,:max_distance_m,:danger_buffer_m,:resulting_severity,
             :closes_roads,:warning_template)
        ON CONFLICT (code) DO NOTHING RETURNING *
    """),
                body.model_dump(),
            )
        )
        .mappings()
        .one_or_none()
    )
    return m.Rule.model_validate(row) if row else None


async def lock_rule(session: AsyncSession, identifier: UUID) -> m.Rule | None:
    row = (
        (
            await session.execute(
                text("""
        SELECT id,code,name,description,primary_hazard_type,secondary_kind,secondary_types,
               max_distance_m,danger_buffer_m,resulting_severity,closes_roads,warning_template,
               is_active FROM hazard_rules WHERE id=:id FOR UPDATE
    """),
                {"id": identifier},
            )
        )
        .mappings()
        .one_or_none()
    )
    return m.Rule.model_validate(row) if row else None


async def save_rule(session: AsyncSession, rule: m.Rule) -> m.Rule:
    row = (
        (
            await session.execute(
                text("""
        UPDATE hazard_rules SET name=:name,description=:description,
          secondary_types=:secondary_types,max_distance_m=:max_distance_m,
          danger_buffer_m=:danger_buffer_m,resulting_severity=:resulting_severity,
          closes_roads=:closes_roads,warning_template=:warning_template,is_active=:is_active
        WHERE id=:id RETURNING *
    """),
                rule.model_dump(),
            )
        )
        .mappings()
        .one()
    )
    return m.Rule.model_validate(row)
