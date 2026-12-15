"""Test-only inference run and one stale stationary track."""

from uuid import UUID

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncEngine


async def sample(owner: AsyncEngine, incident: UUID) -> tuple[UUID, int]:
    async with owner.begin() as conn:
        row = (
            await conn.execute(
                text("""
            WITH capture AS (
              INSERT INTO capture_sessions(incident_id,source_type,phase)
              VALUES (:id,'DRONE','POST_EVENT') RETURNING id
            ), photo AS (
              INSERT INTO images(session_id,storage_key,sha256,width_px,height_px)
              SELECT id,'raw/test',repeat('b',64),1024,1024 FROM capture RETURNING id
            ), raster AS (
              INSERT INTO raster_products(session_id,product_type,storage_key,bounds)
              SELECT id,'ORTHOMOSAIC','raster/test',
                  ST_MakeEnvelope(31.230,30.040,31.240,30.050,4326)
              FROM capture RETURNING id
            ), model AS (
              INSERT INTO ai_models(name,version,task,architecture)
              VALUES ('Test detector','v1','PERSON_DETECTION','test') RETURNING id
            ), job AS (
              INSERT INTO processing_jobs(incident_id,job_type)
              VALUES (:id,'ANALYZE') RETURNING id
            ), inference AS (
              INSERT INTO inference_runs(job_id,model_id,post_raster_id)
              SELECT job.id,model.id,raster.id FROM model,job,raster RETURNING id
            ), track AS (
              INSERT INTO person_tracks(incident_id,inference_run_id,tracker_local_id,
                   first_seen_at,last_seen_at,last_position,last_position_error_m,
                   movement_state,detection_count)
              SELECT :id,id,1,now()-interval '6 minutes',now()-interval '6 minutes',
                  ST_SetSRID(ST_Point(31.235,30.045),4326),4,'STATIONARY',1
              FROM inference RETURNING id,inference_run_id,last_position,last_seen_at
            )
            INSERT INTO person_detections(incident_id,inference_run_id,image_id,track_id,
                   bbox_x,bbox_y,bbox_w,bbox_h,confidence,visibility,location,
                   location_error_m,detected_at)
            SELECT :id,t.inference_run_id,p.id,t.id,2,3,14,22,0.78,'PARTIAL',
                   t.last_position,4,t.last_seen_at FROM track t,photo p RETURNING track_id,id
        """),
                {"id": incident},
            )
        ).one()
        return row.track_id, row.id
