"""Field telemetry and alerts. Restrict every query to the path incident."""

from datetime import datetime
from uuid import UUID

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from rescuevision_api.core.errors import NotFoundError
from rescuevision_api.core.inputs import BBox
from rescuevision_api.core.pagination import Position
from rescuevision_api.incidents import field_models as m


async def store(session: AsyncSession, incident: UUID, batch: m.Batch) -> bool:
    # Reject the entire batch if any mission belongs elsewhere or is no longer assigned.
    saved = await session.scalar(
        text("""
        WITH fixes AS (
            SELECT * FROM jsonb_to_recordset(CAST(:body AS jsonb)->'positions')
            AS f(geom jsonb,recorded_at timestamptz,mission_id uuid,accuracy_m numeric,
                 speed_mps numeric,heading_deg numeric,battery_pct smallint)
        ), added AS (
            INSERT INTO responder_positions(user_id,incident_id,mission_id,geom,accuracy_m,
                                            recorded_at,speed_mps,heading_deg,battery_pct)
            SELECT app.current_user_id(),:incident,mission_id,
                   ST_SetSRID(ST_MakePoint((geom->>'lon')::float8,(geom->>'lat')::float8),4326),
                   accuracy_m,recorded_at,speed_mps,heading_deg,battery_pct
            FROM fixes f
            WHERE f.mission_id IS NULL OR EXISTS (
                SELECT 1 FROM missions m JOIN mission_assignments a ON m.id=a.mission_id
                LEFT JOIN team_members t ON t.team_id=a.team_id AND t.left_at IS NULL
                WHERE m.incident_id=:incident AND m.id=f.mission_id
                  AND a.released_at IS NULL AND a.response<>'DECLINED'
                  AND app.current_user_id() IN (a.user_id,t.user_id))
            RETURNING 1
        ) SELECT count(*) FROM added
    """),
        {"body": batch.model_dump_json(), "incident": incident},
    )
    return int(saved) == len(batch.positions)


async def next_event_expiry(session: AsyncSession, incident: UUID) -> datetime | None:
    # A per-user transaction lock keeps concurrent batches from both publishing.
    await session.execute(
        text("""
        SELECT pg_advisory_xact_lock(hashtextextended(app.current_user_id()::text, 351))
    """)
    )
    expiry: datetime | None = await session.scalar(
        text("""
        SELECT now() + interval '24 hours' WHERE NOT EXISTS (
            SELECT 1 FROM platform.incident_events
            WHERE incident_id=:incident AND actor_id=app.current_user_id()
              AND type='position.updated' AND occurred_at>now()-interval '5 seconds')
    """),
        {"incident": incident},
    )
    return expiry


async def latest(
    session: AsyncSession, incident: UUID, query: m.LatestQuery, after: Position | None
) -> list[m.Latest]:
    box = BBox.parse(query.bbox) if query.bbox else None
    rows = await session.execute(
        text("""
        SELECT p.user_id,p.mission_id,p.recorded_at,p.accuracy_m,
            jsonb_build_object('lon',ST_X(p.geom),'lat',ST_Y(p.geom)) AS geom,
            greatest(0,floor(extract(epoch FROM now()-p.recorded_at)))::bigint AS age_seconds,
            p.recorded_at < now()-interval '5 minutes' AS is_stale,
            u.full_name,a.agency_type,t.name AS team_name,v.call_sign
        FROM responder_last_positions p
        LEFT JOIN users u ON u.id=p.user_id
        LEFT JOIN agencies a ON a.id=u.agency_id
        LEFT JOIN team_members tm ON tm.user_id=p.user_id AND tm.left_at IS NULL
        LEFT JOIN teams t ON t.id=tm.team_id
        LEFT JOIN LATERAL (SELECT call_sign FROM vehicles WHERE team_id=t.id
                           ORDER BY call_sign LIMIT 1) v ON true
        WHERE p.incident_id=:incident
          AND (CAST(:mission AS uuid) IS NULL OR p.mission_id=:mission)
          AND (NOT :stale OR p.recorded_at < now()-interval '5 minutes')
          AND (CAST(:west AS float8) IS NULL
               OR p.geom && ST_MakeEnvelope(:west,:south,:east,:north,4326))
          AND (CAST(:after AS uuid) IS NULL OR p.user_id<:after)
        ORDER BY p.user_id DESC LIMIT :size
    """),
        {
            "incident": incident,
            "mission": query.mission_id,
            "stale": query.stale_only,
            "west": box.min_lon if box else None,
            "south": box.min_lat if box else None,
            "east": box.max_lon if box else None,
            "north": box.max_lat if box else None,
            "after": after.last_id if after else None,
            "size": query.limit + 1,
        },
    )
    return [m.Latest.model_validate(row) for row in rows.mappings()]


async def history(
    session: AsyncSession, incident: UUID, query: m.HistoryQuery, after: Position | None
) -> list[m.Sample]:
    rows = await session.execute(
        text("""
        SELECT id,user_id,mission_id,recorded_at,accuracy_m,speed_mps,heading_deg,battery_pct,
            jsonb_build_object('lon',ST_X(geom),'lat',ST_Y(geom)) AS geom
        FROM responder_positions WHERE incident_id=:incident
          AND recorded_at>=:start AND recorded_at<:stop
          AND (CAST(:mission AS uuid) IS NULL OR mission_id=:mission)
          AND (CAST(:responder AS uuid) IS NULL OR user_id=:responder)
          AND (CAST(:after AS bigint) IS NULL OR (recorded_at,id)<(:stamp,:after))
        ORDER BY recorded_at DESC,id DESC LIMIT :size
    """),
        {
            "incident": incident,
            "mission": query.mission_id,
            "responder": query.user_id,
            "start": query.start,
            "stop": query.to,
            "stamp": after.sort_value if after else None,
            "after": after.last_id if after else None,
            "size": query.limit + 1,
        },
    )
    return [m.Sample.model_validate(row) for row in rows.mappings()]


async def raise_alert(
    session: AsyncSession, incident: UUID, body: m.RaiseAlert, correlation: UUID
) -> UUID:
    alert: UUID | None = (
        await session.execute(
            text("""
        INSERT INTO sos_alerts(incident_id,user_id,location,location_error_m,message,media_id)
        SELECT :incident,app.current_user_id(),ST_SetSRID(ST_MakePoint(:lon,:lat),4326),
                :accuracy,:message,:media
        WHERE CAST(:media AS uuid) IS NULL OR EXISTS (
           SELECT FROM platform.upload_intents u JOIN media_files f ON f.id=u.result_id
           WHERE u.incident_id=:incident AND u.purpose='SOS_PHOTO' AND u.status='ACCEPTED'
             AND f.id=:media AND u.owner_user_id=app.current_user_id()
             AND f.uploaded_by_user=app.current_user_id())
        RETURNING id
    """),
            {
                "incident": incident,
                "lon": body.location.lon,
                "lat": body.location.lat,
                "accuracy": body.location_error_m,
                "message": body.message,
                "media": body.media_id,
            },
        )
    ).scalar_one_or_none()
    if alert is None:
        raise NotFoundError("media_missing")
    await session.execute(
        text("""
        INSERT INTO platform.outbox(kind,payload,correlation_id) VALUES ('PUSH',
            jsonb_build_object('sos_id',CAST(:id AS uuid),'critical',true),:correlation)
    """),
        {"id": alert, "correlation": correlation},
    )
    return alert


async def recipients(session: AsyncSession, user: UUID) -> tuple[UUID, ...]:
    rows = await session.scalars(
        text("""
        SELECT DISTINCT leader.user_id FROM team_members member
        JOIN team_members leader USING(team_id)
        WHERE member.user_id=:id AND member.left_at IS NULL
          AND leader.is_leader AND leader.left_at IS NULL AND leader.user_id<>:id
    """),
        {"id": user},
    )
    return (user, *rows)


async def respond(
    session: AsyncSession, incident: UUID, alert: UUID, resolution: m.Resolution | None
) -> UUID | None:
    user: UUID | None = await session.scalar(
        text("""
        UPDATE sos_alerts SET
            acknowledged_at=coalesce(acknowledged_at,now()),
            acknowledged_by=coalesce(acknowledged_by,app.current_user_id()),
            status=CAST(:status AS sos_status),resolution_note=:note,
            resolved_at=CASE WHEN :resolve THEN now() END
        WHERE id=:id AND incident_id=:incident
          AND (status='TRIGGERED' OR (:resolve AND status='ACKNOWLEDGED'))
        RETURNING user_id
    """),
        {
            "incident": incident,
            "id": alert,
            "status": "RESOLVED" if resolution else "ACKNOWLEDGED",
            "resolve": resolution is not None,
            "note": resolution.note if resolution else None,
        },
    )
    return user


async def alerts(
    session: AsyncSession, incident: UUID, query: m.AlertQuery, after: Position | None
) -> list[m.Alert]:
    rows = await session.execute(
        text("""
        SELECT id,user_id,status,message,media_id,location_error_m,triggered_at,acknowledged_at,
               acknowledged_by,resolved_at,resolution_note,
               jsonb_build_object('lon',ST_X(location),'lat',ST_Y(location)) AS location
        FROM sos_alerts WHERE incident_id=:incident
          AND (CAST(:status AS sos_status) IS NULL OR status=:status)
          AND (CAST(:after AS uuid) IS NULL OR id<:after)
        ORDER BY id DESC LIMIT :size
    """),
        {
            "incident": incident,
            "status": query.status,
            "after": after.last_id if after else None,
            "size": query.limit + 1,
        },
    )
    return [m.Alert.model_validate(row) for row in rows.mappings()]
