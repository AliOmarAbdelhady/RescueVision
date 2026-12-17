"""Opt-in person detection on geolocated images, with no automatic case creation."""

from __future__ import annotations

import json
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import TYPE_CHECKING
from uuid import UUID

from rescuevision_api.jobs import ai
from rescuevision_api.jobs.damage import InvalidAnalysisError

if TYPE_CHECKING:
    from rescuevision_api.core.settings import StationaryPolicy
    from rescuevision_api.jobs.worker import Connection, Job, Pool

MAX_IMAGES = 512
MAX_DETECTIONS = 10000


@dataclass(frozen=True, slots=True)
class Frame:
    id: UUID
    key: str
    sha: str
    resolution: float
    capture: UUID
    model: UUID
    name: str
    version: str
    digest: str
    correlation: UUID

    def request(self, job: Job) -> ai.Inference:
        if self.key != f"incidents/{job.incident}/captures/{self.capture}/raw/{self.id}":
            raise InvalidAnalysisError
        return ai.Inference(
            job_id=job.id,
            tile_id=self.id,
            input_key=self.key,
            input_sha256=self.sha,
            crs="EPSG:4326",
            units="m",
            gsd_m=self.resolution,
            model=self.name,
            model_version=self.version,
            model_digest=self.digest,
            deadline=datetime.now(UTC) + timedelta(seconds=45),
        )


async def frames_for(conn: Connection, job: Job, *, embedding: bool = False) -> list[Frame]:
    cursor = await conn.execute(
        """
       SELECT f.id,f.storage_key,f.sha256,f.gsd_cm::float8/100,s.id,m.id,m.name,m.version,
              m.weights_sha256,j.correlation_id
       FROM processing_jobs j JOIN capture_sessions s ON s.id=j.session_id
       JOIN images f ON f.session_id=s.id JOIN incidents i ON i.id=s.incident_id
       JOIN users u ON u.id=j.requested_by
       JOIN incident_agencies a ON a.agency_id=u.agency_id AND a.incident_id=i.id
       JOIN role_permissions p ON p.role_code=u.role_code AND p.permission_code='analysis.run'
       JOIN ai_models m ON m.id::text=j.payload->>'model_id'
       WHERE j.incident_id=%s AND i.id=j.incident_id AND j.id=%s AND j.lease_token=%s
         AND j.job_type=%s AND j.status='RUNNING' AND j.lease_expires_at>now()
         AND i.status<>'CLOSED' AND NOT i.is_historical AND a.status='ACTIVE'
         AND u.status='ACTIVE' AND m.task=%s AND m.is_active
         AND NOT f.excluded AND f.gsd_cm>0 AND (%s OR f.gsd_cm<=5) AND f.footprint IS NOT NULL
         AND f.captured_at IS NOT NULL AND j.correlation_id IS NOT NULL
       ORDER BY f.captured_at,f.id LIMIT 513
    """,
        (
            job.incident,
            job.id,
            job.token,
            "EMBED" if embedding else "ANALYZE",
            "IMAGE_EMBEDDING" if embedding else "PERSON_DETECTION",
            embedding,
        ),
    )
    rows = [Frame(*row) for row in await cursor.fetchall()]
    if not 1 <= len(rows) <= MAX_IMAGES:
        raise InvalidAnalysisError
    return rows


_INSERT = """
 WITH samples AS MATERIALIZED (
   SELECT d.*,i.captured_at,i.width_px,i.height_px,
          ST_SetSRID(ST_Point(d.lon,d.lat),4326) AS geom
   FROM jsonb_to_recordset(%s::jsonb) AS d(image uuid,track int,lon float8,lat float8,
       error_m numeric,bbox float8[],confidence numeric,visibility text,posture text)
   JOIN images i ON i.id=d.image AND i.session_id=%s
   WHERE ST_Covers(i.footprint,ST_SetSRID(ST_Point(d.lon,d.lat),4326))
 ), tracks AS (
   INSERT INTO person_tracks(incident_id,inference_run_id,tracker_local_id,first_seen_at,
           last_seen_at,last_position,last_position_error_m,max_confidence,detection_count)
   SELECT %s,%s,track,min(captured_at),max(captured_at),
          (array_agg(geom ORDER BY captured_at DESC,image DESC))[1],
          (array_agg(error_m ORDER BY captured_at DESC,image DESC))[1],max(confidence),count(*)
   FROM samples WHERE track IS NOT NULL GROUP BY track RETURNING id,tracker_local_id
 )
 INSERT INTO person_detections(incident_id,inference_run_id,image_id,track_id,
        bbox_x,bbox_y,bbox_w,bbox_h,confidence,visibility,posture,location,location_error_m,
        detected_at,review_status)
 SELECT %s,%s,image,t.id,floor(width_px*bbox[1]),floor(height_px*bbox[2]),
        ceil(width_px*bbox[3])-floor(width_px*bbox[1]),
        ceil(height_px*bbox[4])-floor(height_px*bbox[2]),
        confidence,visibility::visibility_level,posture::posture,geom,error_m,captured_at,'PENDING'
 FROM samples s LEFT JOIN tracks t ON t.tracker_local_id=s.track
"""


_STATIONARY = """
 WITH evidence AS (
   SELECT d.track_id,d.detected_at,
          d.detected_at-lag(d.detected_at) OVER (
            PARTITION BY d.track_id ORDER BY d.detected_at) AS gap,
          ST_Distance(d.location::geography,t.last_position::geography)
            + d.location_error_m + t.last_position_error_m AS radius
   FROM person_detections d JOIN person_tracks t ON t.id=d.track_id
   WHERE t.inference_run_id=%s AND t.incident_id=%s AND d.inference_run_id=t.inference_run_id
     AND d.incident_id=t.incident_id AND t.last_seen_at BETWEEN now()-interval '5 minutes' AND now()
 ), candidates AS (
   SELECT track_id FROM evidence GROUP BY track_id
   HAVING count(*)>=3 AND count(DISTINCT detected_at)=count(*) AND count(radius)=count(*)
     AND max(detected_at)-min(detected_at)>=make_interval(secs=>%s)
     AND max(gap)<=make_interval(secs=>%s) AND max(radius)<=%s
 ), marked AS (
   UPDATE person_tracks SET movement_state='STATIONARY'
   WHERE id IN (SELECT track_id FROM candidates) AND movement_state='UNKNOWN'
   RETURNING id,incident_id
 )
 SELECT platform.append_event_worker(incident_id,'track.stationary',1,'[{"all":true}]',
          jsonb_build_object('track_id',id),%s,NULL) FROM marked
"""


async def _install(
    conn: Connection,
    job: Job,
    frames: list[Frame],
    rows: list[dict[str, object]],
    policy: StationaryPolicy | None,
) -> None:
    source = frames[0]
    async with conn.transaction():
        await conn.execute("SELECT id FROM processing_jobs WHERE id=%s FOR UPDATE", (job.id,))
        if await frames_for(conn, job) != frames:
            raise InvalidAnalysisError
        run = await (
            await conn.execute(
                """
           INSERT INTO inference_runs(job_id,model_id,image_session_id,model_digest,status,
                                      started_at,finished_at)
           SELECT id,%s,%s,%s,'SUCCEEDED',started_at,now() FROM processing_jobs WHERE id=%s
           RETURNING id
        """,
                (source.model, source.capture, source.digest, job.id),
            )
        ).fetchone()
        if not run:
            raise InvalidAnalysisError
        inserted = await conn.execute(
            _INSERT,
            (
                json.dumps(rows, allow_nan=False),
                source.capture,
                job.incident,
                run[0],
                job.incident,
                run[0],
            ),
        )
        if inserted.rowcount != len(rows):
            raise InvalidAnalysisError
        if policy is not None:
            await conn.execute(
                _STATIONARY,
                (
                    run[0],
                    job.incident,
                    policy.duration_s,
                    policy.max_gap_s,
                    policy.radius_m,
                    source.correlation,
                ),
            )
        await conn.execute(
            """
           SELECT platform.append_event_worker(%s,'layer.available',1,'[{"all":true}]',
                   jsonb_build_object('job_id',%s::uuid,'layer','detections'),%s,NULL)
        """,
            (job.incident, job.id, source.correlation),
        )


async def detect(
    pool: Pool, client: ai.Client, job: Job, *, policy: StationaryPolicy | None = None
) -> None:
    async with pool.connection() as conn, conn.transaction():
        frames = await frames_for(conn, job)
        if await (
            await conn.execute(
                "SELECT 1 FROM inference_runs WHERE job_id=%s AND status='SUCCEEDED'", (job.id,)
            )
        ).fetchone():
            return
    rows: list[dict[str, object]] = []
    for frame in frames:
        reply = await client.infer("ai-vision", frame.request(job))
        if reply.failure in {"timeout", "overloaded"}:
            raise ai.UnavailableError
        if reply.failure:
            raise InvalidAnalysisError
        rows.extend(
            {"image": str(frame.id), **item.model_dump(mode="json")}
            for item in reply.results or []
            if isinstance(item, ai.Detection)
        )
        if len(rows) > MAX_DETECTIONS:
            raise InvalidAnalysisError
    async with pool.connection() as conn:
        await _install(conn, job, frames, rows, policy)
