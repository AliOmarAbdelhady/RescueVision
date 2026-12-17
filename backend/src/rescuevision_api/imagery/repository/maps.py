"""Read only allowlisted attributes for the incident map and its bounded exports."""

from uuid import UUID

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from rescuevision_api.core.pagination import Position
from rescuevision_api.imagery import schemas as m


async def products(
    session: AsyncSession, incident: UUID, q: m.Products, after: Position | None
) -> list[tuple[m.Raster, str]]:
    box = q.bbox
    rows = await session.execute(
        text("""
      SELECT r.id,r.session_id,r.product_type,r.resolution_m,r.created_at,r.storage_key,
             ST_AsGeoJSON(r.bounds,15)::jsonb AS bounds,
             CASE WHEN j.id IS NOT NULL AND source_session.id IS NOT NULL AND model.id IS NOT NULL
               THEN jsonb_build_object('run_id',run.id,'source_raster_id',src.id,
                    'model_name',model.name,'model_version',model.version,
                    'model_digest',run.model_digest,'task',model.task) END AS provenance
      FROM raster_products r JOIN capture_sessions s ON s.id=r.session_id
      LEFT JOIN inference_runs run ON run.id=r.produced_by_run_id AND run.status='SUCCEEDED'
        AND run.model_digest ~ '^[a-f0-9]{64}$'
        AND r.product_type IN ('DAMAGE_MASK','CHANGE_MASK','FLOOD_MASK')
      LEFT JOIN processing_jobs j ON j.id=run.job_id AND j.incident_id=s.incident_id
      LEFT JOIN raster_products src ON src.id=run.post_raster_id AND src.id<>r.id
      LEFT JOIN capture_sessions source_session ON source_session.id=src.session_id
        AND source_session.incident_id=s.incident_id
      LEFT JOIN ai_models model ON model.id=run.model_id
      WHERE s.incident_id=:incident AND (CAST(:kind AS raster_type) IS NULL OR r.product_type=:kind)
        AND (CAST(:phase AS capture_phase) IS NULL OR s.phase=:phase)
        AND (CAST(:session AS uuid) IS NULL OR r.session_id=:session)
        AND (CAST(:after AS uuid) IS NULL OR (r.created_at,r.id)<(:stamp,:after))
        AND (CAST(:west AS float8) IS NULL OR
             ST_Intersects(r.bounds,ST_MakeEnvelope(:west,:south,:east,:north,4326)))
      ORDER BY r.created_at DESC,r.id DESC LIMIT :size
    """),
        {
            "incident": incident,
            "kind": q.product_type,
            "phase": q.phase,
            "session": q.session_id,
            "after": after.last_id if after else None,
            "stamp": after.sort_value if after else None,
            "size": q.limit + 1,
            "west": box.min_lon if box else None,
            "south": box.min_lat if box else None,
            "east": box.max_lon if box else None,
            "north": box.max_lat if box else None,
        },
    )
    return [(m.Raster.model_validate(row), row["storage_key"]) for row in rows.mappings()]


async def accepted(
    session: AsyncSession, incident: UUID, capture: UUID, body: m.ProductIn
) -> UUID | None:
    result: UUID | None = await session.scalar(
        text("""
      WITH area AS (SELECT ST_GeomFromGeoJSON(:bounds) AS geom)
      SELECT u.result_id FROM platform.upload_intents u
      JOIN incidents i ON i.id=u.incident_id JOIN capture_sessions s ON s.incident_id=i.id
      JOIN media_files f ON f.id=u.result_id CROSS JOIN area a
      WHERE u.id=:intent AND u.incident_id=:incident AND s.id=:capture
        AND u.status='ACCEPTED' AND u.purpose='RASTER_PRODUCT'
        AND u.owner_user_id=app.current_user_id() AND f.sha256=:digest
        AND f.mime_type=:mime AND CASE WHEN ST_IsValid(a.geom) THEN
            ST_Intersects(a.geom,i.area) AND ST_Equals(a.geom,ST_Envelope(a.geom))
            ELSE false END
    """),
        {
            "incident": incident,
            "capture": capture,
            "intent": body.intent_id,
            "digest": body.expected_sha256,
            "bounds": body.bounds.model_dump_json(),
            "mime": "application/zip" if body.product_type == "MESH_3D_TILES" else "image/tiff",
        },
    )
    return result


async def layers(session: AsyncSession, incident: UUID) -> m.MapInfo:
    rows = await session.execute(
        text("""
      SELECT 'buildings' AS layer,count(*),max(created_at) AS updated_at
        FROM buildings WHERE incident_id=:id
      UNION ALL SELECT 'roads',count(*),max(condition_updated_at)
        FROM road_segments WHERE incident_id=:id
      UNION ALL SELECT 'hazards',count(*),max(observed_at) FROM hazards WHERE incident_id=:id
      UNION ALL SELECT 'alerts',count(*),max(triggered_at)
        FROM compound_alerts WHERE incident_id=:id
      UNION ALL SELECT 'zones',count(*),NULL FROM zones WHERE incident_id=:id
      UNION ALL SELECT 'cases',count(*),max(updated_at) FROM assistance_cases WHERE incident_id=:id
      UNION ALL SELECT 'tracks',count(*),max(last_seen_at) FROM person_tracks WHERE incident_id=:id
      UNION ALL SELECT 'rasters',count(*),max(r.created_at)
         FROM raster_products r JOIN capture_sessions s ON s.id=r.session_id WHERE s.incident_id=:id
    """),
        {"id": incident},
    )
    missing = await session.scalar(
        text("""
        SELECT NOT EXISTS (SELECT FROM ai_models WHERE is_active AND task='DAMAGE_CLASSIFICATION')
          OR EXISTS (SELECT FROM processing_jobs WHERE incident_id=:id
                      AND status='QUEUED' AND error_code='ai_unavailable')
    """),
        {"id": incident},
    )
    return m.MapInfo(
        layers=[m.LayerInfo.model_validate(r) for r in rows.mappings()],
        ai_unavailable=bool(missing),
    )


async def export(session: AsyncSession, incident: UUID, q: m.Export) -> str | None:
    box = q.bbox
    result: str | None = await session.scalar(
        text(
            """
       WITH features AS (
         SELECT id::text,footprint AS geom,source::text AS category FROM buildings
           WHERE incident_id=:id AND :layer='buildings'
         UNION ALL SELECT id::text,geom,condition::text FROM road_segments
           WHERE incident_id=:id AND :layer='roads'
         UNION ALL SELECT id::text,geom,hazard_type::text FROM hazards
           WHERE incident_id=:id AND :layer='hazards'
         UNION ALL SELECT id::text,danger_zone,status::text FROM compound_alerts
           WHERE incident_id=:id AND :layer='alerts'
         UNION ALL SELECT id::text,geom,zone_type::text FROM zones
           WHERE incident_id=:id AND :layer='zones'
         UNION ALL SELECT id::text,location,status::text FROM assistance_cases
           WHERE incident_id=:id AND :layer='cases'
         UNION ALL SELECT t.id::text,t.last_position,t.movement_state::text FROM person_tracks t
           WHERE t.incident_id=:id AND :layer='tracks' AND EXISTS (
             SELECT FROM person_detections d WHERE d.track_id=t.id AND d.incident_id=t.incident_id
               AND d.review_status<>'REJECTED' AND ST_Equals(d.location,t.last_position))
       ), selected AS MATERIALIZED (
          SELECT id,geom,category FROM features
          WHERE CAST(:west AS float8) IS NULL OR
             ST_Intersects(geom,ST_MakeEnvelope(:west,:south,:east,:north,4326))
          ORDER BY id LIMIT 5001
       )
       SELECT CASE WHEN count(*)<=5000 AND coalesce(sum(ST_NPoints(geom)),0)<=100000
         THEN (SELECT jsonb_build_object('type','FeatureCollection','features',
                coalesce(jsonb_agg(jsonb_build_object('type','Feature','id',id::text,
                   'geometry',ST_AsGeoJSON(ST_ForcePolygonCCW(geom),9)::jsonb,
                   'properties',jsonb_build_object('category',category)) ORDER BY id),'[]'))::text
               FROM selected) END
       FROM selected
    """
        ),
        {
            "id": incident,
            "layer": q.layer,
            "west": box.min_lon if box else None,
            "south": box.min_lat if box else None,
            "east": box.max_lon if box else None,
            "north": box.max_lat if box else None,
        },
    )
    return result
