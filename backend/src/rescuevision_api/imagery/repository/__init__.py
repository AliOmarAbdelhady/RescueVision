"""Parameterised SQLAlchemy queries for this domain; never commits (B1)."""

import json
from dataclasses import dataclass
from uuid import UUID, uuid4

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from rescuevision_api.core import upload_models as m
from rescuevision_api.core.pagination import (
    Position,
)
from rescuevision_api.imagery import schemas as c


async def capture_open(session: AsyncSession, incident: UUID, capture: UUID) -> bool:
    return (
        await session.scalar(
            text("""
        SELECT EXISTS(SELECT 1 FROM capture_sessions
            WHERE id=:capture AND incident_id=:incident AND status IN ('UPLOADING','READY'))
    """),
            {"incident": incident, "capture": capture},
        )
        is True
    )


async def create(
    session: AsyncSession,
    incident: UUID,
    capture: UUID | None,
    body: m.Capture | m.Photo | m.Import,
) -> UUID:
    identifier: UUID = (
        await session.execute(
            text("""
        INSERT INTO platform.upload_intents(
            incident_id,session_id,owner_user_id,purpose,quarantine_key,
            declared_size,declared_mime,metadata)
        VALUES (:incident,:capture,app.current_user_id(),:purpose,:key,:size,:mime,
                CAST(:metadata AS jsonb)) RETURNING id
    """),
            {
                "incident": incident,
                "capture": capture,
                "key": f"quarantine/{uuid4()}",
                "purpose": "CAPTURE_IMAGE" if isinstance(body, m.Capture) else body.purpose,
                "size": body.size_bytes,
                "mime": body.declared_mime,
                "metadata": body.model_dump_json(),
            },
        )
    ).scalar_one()
    return identifier


async def lookup(session: AsyncSession, identifier: UUID) -> m.Intent | None:
    row = (
        (
            await session.execute(
                text("""
        SELECT id AS intent_id,incident_id,session_id,purpose,quarantine_key,
            declared_mime,declared_size,s3_upload_id,status,result_id,reject_code,expires_at,
            floor(extract(epoch FROM expires_at-clock_timestamp()))::int AS remaining
        FROM platform.upload_intents WHERE id=:id AND owner_user_id=app.current_user_id()
    """),
                {"id": identifier},
            )
        )
        .mappings()
        .one_or_none()
    )
    return m.Intent.model_validate(row) if row else None


async def multipart(session: AsyncSession, identifier: UUID, upload_id: str) -> None:
    await session.execute(
        text("""
        UPDATE platform.upload_intents SET s3_upload_id=:upload WHERE id=:id
    """),
        {"id": identifier, "upload": upload_id},
    )


async def lock(session: AsyncSession, identifier: UUID) -> None:
    await session.execute(
        text("""
        SELECT pg_advisory_xact_lock(hashtextextended(CAST(:id AS text),431))
    """),
        {"id": str(identifier)},
    )


async def complete(session: AsyncSession, identifier: UUID) -> bool:
    return (
        await session.scalar(
            text("""
        UPDATE platform.upload_intents SET status='UPLOADED'
        WHERE id=:id AND status='PENDING' AND expires_at>clock_timestamp() RETURNING id
    """),
            {"id": identifier},
        )
        is not None
    )


_CAPTURE = """
 SELECT id,incident_id,mission_id,source_type,phase,provider,captured_from,captured_to,
        status,created_at FROM capture_sessions
"""


async def captures(
    session: AsyncSession, incident: UUID, q: c.CaptureQuery, after: Position | None
) -> list[c.CaptureSession]:
    rows = await session.execute(
        text(
            _CAPTURE
            + """
       WHERE incident_id=:incident AND (CAST(:phase AS capture_phase) IS NULL OR phase=:phase)
         AND (CAST(:source AS capture_source) IS NULL OR source_type=:source)
         AND (CAST(:status AS session_status) IS NULL OR status=:status)
         AND (CAST(:after AS uuid) IS NULL OR (created_at,id)<(:stamp,:after))
       ORDER BY created_at DESC,id DESC LIMIT :size
    """
        ),
        {
            "incident": incident,
            "phase": q.phase,
            "source": q.source_type,
            "status": q.status,
            "after": after.last_id if after else None,
            "stamp": after.sort_value if after else None,
            "size": q.limit + 1,
        },
    )
    return [c.CaptureSession.model_validate(row) for row in rows.mappings()]


async def create_capture(
    session: AsyncSession, incident: UUID, body: c.CaptureIn
) -> c.CaptureSession | None:
    row = (
        (
            await session.execute(
                text("""
        INSERT INTO capture_sessions(incident_id,mission_id,source_type,phase,provider,
             captured_from,captured_to,uploaded_by)
        SELECT :incident,:mission_id,:source_type,:phase,:provider,:captured_from,:captured_to,
               app.current_user_id()
        WHERE CAST(:mission_id AS uuid) IS NULL OR EXISTS (
          SELECT FROM missions WHERE id=:mission_id AND incident_id=:incident
             AND mission_type='DRONE_SURVEY' AND status<>'CANCELLED')
        RETURNING id,incident_id,mission_id,source_type,phase,provider,captured_from,captured_to,
                  status,created_at
    """),
                {**body.model_dump(), "incident": incident},
            )
        )
        .mappings()
        .one_or_none()
    )
    return c.CaptureSession.model_validate(row) if row else None


async def summary(session: AsyncSession, incident: UUID, capture: UUID) -> c.CaptureSummary | None:
    row = (
        (
            await session.execute(
                text("""
        SELECT s.id,s.incident_id,s.mission_id,s.source_type,s.phase,s.provider,
               s.captured_from,s.captured_to,s.status,s.created_at,counts.*,
               (SELECT count(*) FROM platform.upload_intents u WHERE u.session_id=s.id
                AND u.owner_user_id=app.current_user_id() AND u.reject_code='duplicate')
                 AS own_duplicates,
               (SELECT count(*) FROM raster_products r WHERE r.session_id=s.id) AS raster_count
        FROM capture_sessions s CROSS JOIN LATERAL (
           SELECT count(*) FILTER(WHERE NOT excluded) AS valid,
                  count(*) FILTER(WHERE camera_position IS NULL AND NOT excluded) AS missing_gps,
                  count(*) FILTER(WHERE excluded) AS excluded
           FROM images WHERE session_id=s.id
        ) counts WHERE s.id=:capture AND s.incident_id=:incident
    """),
                {"incident": incident, "capture": capture},
            )
        )
        .mappings()
        .one_or_none()
    )
    return c.CaptureSummary.model_validate(row) if row else None


_IMAGE = """
 SELECT i.id,i.session_id,i.media_kind,i.frame_index,i.width_px,i.height_px,i.spectral_band,
        i.captured_at,i.altitude_agl_m,i.gps_accuracy_m,i.gimbal_pitch,i.gimbal_yaw,i.gimbal_roll,
        i.gsd_cm,i.excluded,i.excluded_reason,i.storage_key,
        CASE WHEN i.camera_position IS NOT NULL THEN
          jsonb_build_object('lon',ST_X(i.camera_position),'lat',ST_Y(i.camera_position),
                             'altitude',ST_Z(i.camera_position)) END AS camera_position
 FROM images i JOIN capture_sessions s ON s.id=i.session_id
 WHERE s.incident_id=:incident
"""


async def images(
    session: AsyncSession, incident: UUID, capture: UUID, q: c.ImageQuery, after: Position | None
) -> list[c.CaptureImage]:
    rows = await session.execute(
        text(
            _IMAGE
            + """
       AND i.session_id=:capture AND (:excluded OR NOT i.excluded)
       AND (CAST(:band AS spectral_band) IS NULL OR i.spectral_band=:band)
       AND (CAST(:kind AS media_kind) IS NULL OR i.media_kind=:kind)
       AND (CAST(:gps AS bool) IS NULL OR (i.camera_position IS NULL)=:gps)
       AND (CAST(:after AS uuid) IS NULL OR i.id>:after)
       ORDER BY i.id LIMIT :size
    """
        ),
        {
            "incident": incident,
            "capture": capture,
            "excluded": q.include_excluded,
            "band": q.spectral_band,
            "kind": q.media_kind,
            "gps": q.needs_geolocation,
            "after": after.last_id if after else None,
            "size": q.limit + 1,
        },
    )
    return [c.CaptureImage.model_validate(row) for row in rows.mappings()]


async def image(
    session: AsyncSession, incident: UUID, identifier: UUID
) -> tuple[c.CaptureImage, str] | None:
    row = (
        (
            await session.execute(
                text(_IMAGE + " AND i.id=:id"), {"incident": incident, "id": identifier}
            )
        )
        .mappings()
        .one_or_none()
    )
    return (c.CaptureImage.model_validate(row), row["storage_key"]) if row else None


@dataclass(frozen=True, slots=True)
class ImageState:
    located: bool
    excluded: bool
    analyzed: bool


async def lock_image(session: AsyncSession, incident: UUID, identifier: UUID) -> ImageState | None:
    row = (
        await session.execute(
            text("""
        SELECT i.camera_position IS NOT NULL AS located,i.excluded,
          EXISTS (SELECT FROM processing_jobs j WHERE j.session_id=i.session_id
                    AND j.job_type='ANALYZE' AND j.status<>'FAILED')
          OR EXISTS (SELECT FROM person_detections d WHERE d.image_id=i.id) AS analyzed
        FROM images i JOIN capture_sessions s ON s.id=i.session_id
        WHERE s.incident_id=:incident AND i.id=:id FOR UPDATE OF i
    """),
            {"incident": incident, "id": identifier},
        )
    ).one_or_none()
    return ImageState(row.located, row.excluded, row.analyzed) if row else None


async def locate_image(session: AsyncSession, identifier: UUID, body: c.Correction) -> None:
    await session.execute(
        text("""
        UPDATE images SET camera_position=ST_SetSRID(ST_MakePoint(:lon,:lat,:up),4326),
          altitude_agl_m=coalesce(CAST(:agl AS numeric),altitude_agl_m),gps_accuracy_m=:accuracy
        WHERE id=:id
    """),
        {
            "id": identifier,
            "lon": body.camera_position.lon,
            "lat": body.camera_position.lat,
            "up": body.camera_position.altitude,
            "agl": body.altitude_agl_m,
            "accuracy": body.gps_accuracy_m,
        },
    )


async def exclude_image(session: AsyncSession, identifier: UUID) -> None:
    await session.execute(
        text("UPDATE images SET excluded=true,excluded_reason='BY_UPLOADER' WHERE id=:id"),
        {"id": identifier},
    )


_MODELS = """
 SELECT id,name,version,task,architecture,training_datasets,
        weights_sha256,metrics,is_active,created_at,
        encode(sha256(convert_to(to_jsonb(ai_models)::text,'UTF8')),'hex') AS revision
 FROM ai_models
"""


async def models(session: AsyncSession, q: c.ModelQuery, after: Position | None) -> list[c.Model]:
    rows = await session.execute(
        text(
            _MODELS
            + """
      WHERE (CAST(:task AS model_task) IS NULL OR task=:task)
        AND (CAST(:active AS bool) IS NULL OR is_active=:active)
        AND (CAST(:after AS uuid) IS NULL OR (created_at,id)<(:stamp,:after))
      ORDER BY created_at DESC,id DESC LIMIT :size
    """
        ),
        {
            "task": q.task,
            "active": q.is_active,
            "stamp": after.sort_value if after else None,
            "after": after.last_id if after else None,
            "size": q.limit + 1,
        },
    )
    return [c.Model.model_validate(row) for row in rows.mappings()]


async def model(session: AsyncSession, identifier: UUID) -> c.Model | None:
    row = (
        (await session.execute(text(_MODELS + " WHERE id=:id"), {"id": identifier}))
        .mappings()
        .one_or_none()
    )
    return c.Model.model_validate(row) if row else None


async def register(session: AsyncSession, body: c.Register) -> UUID | None:
    identifier: UUID | None = await session.scalar(
        text("""
         INSERT INTO ai_models(name,version,task,architecture,training_datasets,
                               weights_uri,weights_sha256,metrics)
         VALUES (:name,:version,:task,:architecture,:training_datasets,
                 :weights_uri,:weights_sha256,CAST(:metrics AS jsonb))
         ON CONFLICT (name,version) DO NOTHING RETURNING id
    """),
        {
            **body.model_dump(),
            "training_datasets": body.training_datasets or [],
            "metrics": json.dumps(body.metrics) if body.metrics else None,
        },
    )
    return identifier


async def edit_model(session: AsyncSession, identifier: UUID, body: c.Evidence) -> bool:
    updated = await session.scalar(
        text("""
       UPDATE ai_models SET
         training_datasets=coalesce(:training_datasets,training_datasets),
         weights_uri=coalesce(:weights_uri,weights_uri),
         weights_sha256=coalesce(:weights_sha256,weights_sha256),
         metrics=CASE WHEN CAST(:weights_sha256 AS text) IS NOT NULL AND
                weights_sha256 IS DISTINCT FROM :weights_sha256 THEN CAST(:metrics AS jsonb)
                ELSE coalesce(CAST(:metrics AS jsonb),metrics) END
       WHERE id=:id AND NOT is_active RETURNING id
    """),
        {
            **body.model_dump(),
            "id": identifier,
            "metrics": json.dumps(body.metrics) if body.metrics else None,
        },
    )
    return updated is not None


async def lock_candidate(session: AsyncSession, candidate: c.Model) -> c.Model | None:
    await session.execute(
        text("""
      SELECT pg_advisory_xact_lock(hashtextextended('model:'||CAST(:task AS text),0))
    """),
        {"task": candidate.task},
    )
    row = (
        (
            await session.execute(
                text(_MODELS + " WHERE id=:id AND task=:task FOR UPDATE"),
                {"id": candidate.id, "task": candidate.task},
            )
        )
        .mappings()
        .one_or_none()
    )
    return c.Model.model_validate(row) if row else None


async def activate(session: AsyncSession, candidate: c.Model) -> bool:
    ready = await session.scalar(
        text("""
      SELECT id FROM ai_models WHERE id=:id AND task=:task AND weights_uri IS NOT NULL
        AND length(btrim(weights_uri))>0 AND weights_sha256 ~ '^[a-f0-9]{64}$'
        AND jsonb_typeof(metrics)='object' AND metrics<>'{}'::jsonb FOR UPDATE
    """),
        {"id": candidate.id, "task": candidate.task},
    )
    if ready is None:
        return False
    await session.execute(
        text("""
        UPDATE ai_models SET is_active=false WHERE task=:task AND is_active AND id<>:id
    """),
        {"task": candidate.task, "id": candidate.id},
    )
    activated = await session.scalar(
        text("""
        UPDATE ai_models SET is_active=true WHERE id=:id RETURNING id
    """),
        {"id": candidate.id},
    )
    return activated is not None


_JOB = """
 SELECT id,incident_id,session_id,job_type,status,progress_pct,queued_at,started_at,
        finished_at,retried_from_job_id,error_code FROM processing_jobs WHERE incident_id=:incident
"""


async def jobs(
    session: AsyncSession, incident: UUID, q: c.JobQuery, after: Position | None
) -> list[c.Job]:
    rows = await session.execute(
        text(
            _JOB
            + """
        AND (CAST(:kind AS job_type) IS NULL OR job_type=:kind)
        AND (CAST(:state AS job_status) IS NULL OR status=:state)
        AND (CAST(:capture AS uuid) IS NULL OR session_id=:capture)
        AND (CAST(:after AS uuid) IS NULL OR (queued_at,id)<(:stamp,:after))
        ORDER BY queued_at DESC,id DESC LIMIT :size
    """
        ),
        {
            "incident": incident,
            "kind": q.job_type,
            "state": q.status,
            "capture": q.session_id,
            "after": after.last_id if after else None,
            "stamp": after.sort_value if after else None,
            "size": q.limit + 1,
        },
    )
    return [c.Job.model_validate(row) for row in rows.mappings()]


async def job(session: AsyncSession, incident: UUID, identifier: UUID) -> c.JobDetail | None:
    row = (
        (
            await session.execute(
                text("""
        SELECT j.id,j.incident_id,j.session_id,j.job_type,j.status,j.progress_pct,j.queued_at,
               j.started_at,j.finished_at,j.retried_from_job_id,j.error_code,
               ARRAY(SELECT id FROM inference_runs WHERE job_id=j.id ORDER BY id LIMIT 100)
                 AS inference_run_ids,
               coalesce((j.payload->>'skipped_low_resolution')::int,0) AS skipped_low_resolution
        FROM processing_jobs j WHERE j.id=:id AND j.incident_id=:incident
    """),
                {"incident": incident, "id": identifier},
            )
        )
        .mappings()
        .one_or_none()
    )
    return c.JobDetail.model_validate(row) if row else None


async def damage_input(
    session: AsyncSession, incident: UUID, capture: UUID
) -> tuple[UUID, UUID | None] | None:
    row = (
        await session.execute(
            text("""
        SELECT r.id,(SELECT id FROM ai_models WHERE task='DAMAGE_CLASSIFICATION' AND is_active)
        FROM capture_sessions s JOIN raster_products r ON r.session_id=s.id
        WHERE s.incident_id=:incident AND s.id=:capture AND s.phase='POST_EVENT'
          AND r.product_type='ORTHOMOSAIC' AND r.resolution_m>0
        ORDER BY r.created_at DESC,r.id DESC LIMIT 1
    """),
            {"incident": incident, "capture": capture},
        )
    ).one_or_none()
    return (row[0], row[1]) if row else None


async def vision_input(
    session: AsyncSession, incident: UUID, capture: UUID
) -> tuple[UUID | None, int, int]:
    row = (
        await session.execute(
            text("""
        SELECT (SELECT id FROM ai_models WHERE task='PERSON_DETECTION' AND is_active),
               count(*) FILTER(WHERE i.gsd_cm>0 AND i.gsd_cm<=5 AND i.footprint IS NOT NULL
                                  AND i.captured_at IS NOT NULL),
               count(*) FILTER(WHERE i.gsd_cm>5)
        FROM images i JOIN capture_sessions s ON s.id=i.session_id
        WHERE s.id=:capture AND s.incident_id=:incident AND NOT i.excluded
    """),
            {"capture": capture, "incident": incident},
        )
    ).one()
    return row[0], row[1], row[2]


async def crop_input(
    session: AsyncSession, incident: UUID, capture: UUID, building: UUID
) -> tuple[UUID, UUID] | None:
    row = (
        await session.execute(
            text("""
        SELECT r.id,m.id FROM capture_sessions s
        JOIN raster_products r ON r.session_id=s.id
        JOIN buildings b ON b.incident_id=s.incident_id AND b.id=:building
        JOIN ai_models m ON m.task='IMAGE_EMBEDDING' AND m.is_active
        WHERE s.incident_id=:incident AND s.id=:capture AND s.phase='POST_EVENT'
          AND r.product_type='ORTHOMOSAIC' AND r.resolution_m>0 AND ST_Covers(r.bounds,b.footprint)
        ORDER BY r.created_at DESC,r.id DESC LIMIT 1
        """),
            {"incident": incident, "capture": capture, "building": building},
        )
    ).one_or_none()
    return (row[0], row[1]) if row else None


async def embedding_input(
    session: AsyncSession, incident: UUID, capture: UUID
) -> tuple[UUID | None, int]:
    row = (
        await session.execute(
            text("""
       SELECT (SELECT id FROM ai_models WHERE task='IMAGE_EMBEDDING' AND is_active),count(*)
       FROM images f JOIN capture_sessions s ON s.id=f.session_id
       WHERE s.id=:id AND s.incident_id=:incident AND NOT f.excluded
         AND f.gsd_cm>0 AND f.footprint IS NOT NULL AND f.captured_at IS NOT NULL
    """),
            {"id": capture, "incident": incident},
        )
    ).one()
    return row[0], row[1]
