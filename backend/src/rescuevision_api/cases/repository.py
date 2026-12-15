"""Scoped detection and track queries. Raw inference fields are never edited."""

from datetime import datetime
from uuid import UUID

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from rescuevision_api.cases import schemas as m
from rescuevision_api.core.pagination import Position


def _bounds(
    q: m.DetectionQuery | m.TrackQuery, incident: UUID, after: Position | None
) -> dict[str, object]:
    b = q.bbox
    return {
        "id": incident,
        "after": after.last_id if after else None,
        "size": q.limit + 1,
        "stamp": after.sort_value if after else None,
        "west": b.min_lon if b else None,
        "east": b.max_lon if b else None,
        "south": b.min_lat if b else None,
        "north": b.max_lat if b else None,
    }


async def detections(
    session: AsyncSession, incident: UUID, q: m.DetectionQuery, after: Position | None
) -> list[m.Detection]:
    rows = await session.execute(
        text("""
        SELECT id,image_id,track_id,confidence,location_error_m,detected_at,
               visibility,posture,review_status,
               jsonb_build_object('lon',ST_X(location),'lat',ST_Y(location)) AS location
        FROM person_detections WHERE incident_id=:id AND confidence>=:confidence
          AND (CAST(:after AS bigint) IS NULL OR (detected_at,id)<(:stamp,:after))
          AND (CAST(:visibility AS visibility_level) IS NULL OR visibility=:visibility)
          AND (CAST(:posture AS posture) IS NULL OR posture=:posture)
          AND (CAST(:track AS uuid) IS NULL OR track_id=:track)
          AND (CAST(:image AS uuid) IS NULL OR image_id=:image)
          AND CASE WHEN CAST(:review AS review_status) IS NULL THEN review_status<>'REJECTED'
                   ELSE review_status=:review END
          AND (CAST(:west AS float8) IS NULL OR
               ST_Intersects(location,ST_MakeEnvelope(:west,:south,:east,:north,4326)))
        ORDER BY detected_at DESC,id DESC LIMIT :size
    """),
        {
            **_bounds(q, incident, after),
            "confidence": q.min_confidence,
            "visibility": q.visibility,
            "posture": q.posture,
            "track": q.track_id,
            "image": q.image_id,
            "review": q.review_status,
        },
    )
    return [m.Detection.model_validate(row) for row in rows.mappings()]


async def detection(session: AsyncSession, incident: UUID, identifier: int) -> m.Detail | None:
    row = (
        (
            await session.execute(
                text("""
        SELECT d.id,d.image_id,d.track_id,d.confidence,d.location_error_m,d.detected_at,
               d.visibility,d.posture,d.review_status,d.reviewed_at,d.reviewed_by,d.review_note,
               jsonb_build_object('lon',ST_X(d.location),'lat',ST_Y(d.location)) AS location,
               d.bbox_x,d.bbox_y,d.bbox_w,d.bbox_h,d.occlusion_ratio,
               model.name AS model_name,model.version AS model_version
        FROM person_detections d JOIN inference_runs r ON r.id=d.inference_run_id
        JOIN ai_models model ON model.id=r.model_id
        WHERE d.incident_id=:incident AND d.id=:id
    """),
                {"incident": incident, "id": identifier},
            )
        )
        .mappings()
        .one_or_none()
    )
    return m.Detail.model_validate(row) if row else None


async def tracks(
    session: AsyncSession, incident: UUID, q: m.TrackQuery, after: Position | None
) -> list[m.Track]:
    rows = await session.execute(
        text("""
        WITH matches AS (
          SELECT id,first_seen_at,last_seen_at,last_position_error_m,movement_state,
             max_confidence,detection_count,
             jsonb_build_object('lon',ST_X(last_position),'lat',ST_Y(last_position))
                AS last_position,
             greatest(0,floor(extract(epoch FROM now()-last_seen_at)))::bigint AS age_seconds,
             last_seen_at<now()-interval '5 minutes' AS is_outdated,
             (:priority AND movement_state='STATIONARY') AS preferred
          FROM person_tracks WHERE incident_id=:id
            AND (CAST(:movement AS movement_state) IS NULL OR movement_state=:movement)
            AND (CAST(:west AS float8) IS NULL OR
                 ST_Intersects(last_position,ST_MakeEnvelope(:west,:south,:east,:north,4326)))
        )
        SELECT * FROM matches WHERE (NOT :old OR is_outdated)
          AND (CAST(:after AS uuid) IS NULL OR
              (preferred,last_seen_at,id)<(:preferred,:stamp,:after))
        ORDER BY preferred DESC,last_seen_at DESC,id DESC LIMIT :size
    """),
        {
            **_bounds(q, incident, after),
            "movement": q.movement_state,
            "priority": q.sort == "priority",
            "old": q.outdated_only,
            "preferred": bool(after and str(after.sort_value).startswith("1|")),
            "stamp": datetime.fromisoformat(str(after.sort_value).split("|")[1]) if after else None,
        },
    )
    return [m.Track.model_validate(row) for row in rows.mappings()]


async def track(session: AsyncSession, incident: UUID, identifier: UUID) -> m.TrackDetail | None:
    row = (
        (
            await session.execute(
                text("""
        SELECT t.id,t.first_seen_at,t.last_seen_at,t.last_position_error_m,t.movement_state,
               t.max_confidence,t.detection_count,
               jsonb_build_object('lon',ST_X(t.last_position),'lat',ST_Y(t.last_position))
                   AS last_position,
               greatest(0,floor(extract(epoch FROM now()-t.last_seen_at)))::bigint AS age_seconds,
               t.last_seen_at<now()-interval '5 minutes' AS is_outdated,
               samples.detection_ids,samples.path,
               ARRAY(SELECT r.id FROM citizen_requests r WHERE r.incident_id=t.incident_id
                 AND r.status='RECEIVED'
                 AND ST_DWithin(r.location::geography,t.last_position::geography,50)
                 ORDER BY r.location::geography <-> t.last_position::geography,r.id LIMIT 10)
                 AS nearby_request_ids
        FROM person_tracks t CROSS JOIN LATERAL (
          SELECT coalesce(array_agg(d.id ORDER BY d.detected_at,d.id),'{}') AS detection_ids,
                 coalesce(jsonb_agg(jsonb_build_object('lon',ST_X(d.location),'lat',ST_Y(d.location))
                         ORDER BY d.detected_at,d.id),'[]'::jsonb) AS path
          FROM (SELECT id,detected_at,location FROM person_detections
                WHERE track_id=t.id AND incident_id=t.incident_id AND review_status<>'REJECTED'
                ORDER BY detected_at DESC,id DESC LIMIT 200) d
        ) samples WHERE t.incident_id=:incident AND t.id=:id
    """),
                {"incident": incident, "id": identifier},
            )
        )
        .mappings()
        .one_or_none()
    )
    return m.TrackDetail.model_validate(row) if row else None
