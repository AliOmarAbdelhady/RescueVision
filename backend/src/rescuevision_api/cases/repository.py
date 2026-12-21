"""Scoped detection and track queries. Raw inference fields are never edited."""

from datetime import datetime
from uuid import UUID

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from rescuevision_api.cases import schemas as m
from rescuevision_api.core.inputs import Point
from rescuevision_api.core.pagination import Position


def _bounds(
    q: m.DetectionQuery | m.TrackQuery | m.CaseQuery, incident: UUID | None, after: Position | None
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


async def detection(
    session: AsyncSession, incident: UUID, identifier: int
) -> m.DetectionDetail | None:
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
    return m.DetectionDetail.model_validate(row) if row else None


async def review(
    session: AsyncSession, incident: UUID, identifier: int, body: m.DetectionReview
) -> bool:
    return (
        await session.scalar(
            text("""
        UPDATE person_detections SET review_status=:decision,review_note=:note,
               reviewed_by=app.current_user_id(),reviewed_at=now()
        WHERE incident_id=:incident AND id=:id RETURNING id
    """),
            {
                "incident": incident,
                "id": identifier,
                "decision": body.decision,
                "note": body.note,
            },
        )
        is not None
    )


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


_CASE = """
 SELECT c.id,c.incident_id,c.code,c.source,c.track_id,c.citizen_request_id,c.reported_by,
        jsonb_build_object('lon',ST_X(c.location),'lat',ST_Y(c.location)) AS location,
        c.location_error_m,c.people_count,c.building_id,c.assigned_mission_id,
        c.transported_to_facility_id,c.triage,c.status,c.verified_by,c.verified_at,
        c.closed_at,c.created_at,t.last_seen_at,
        coalesce(t.last_seen_at<now()-interval '5 minutes',false) AS is_outdated,
        CASE c.triage WHEN 'IMMEDIATE' THEN 'red' WHEN 'DELAYED' THEN 'yellow'
           WHEN 'MINOR' THEN 'green' WHEN 'EXPECTANT' THEN 'black' ELSE 'grey' END AS triage_colour,
        EXISTS(SELECT FROM compound_alerts a WHERE a.incident_id=c.incident_id
          AND a.status IN ('ACTIVE','ACKNOWLEDGED') AND ST_Intersects(a.danger_zone,c.location))
          AS inside_danger_zone
 FROM assistance_cases c LEFT JOIN person_tracks t
   ON t.incident_id=c.incident_id AND t.id=c.track_id
"""


async def cases(
    session: AsyncSession, incident: UUID | None, q: m.CaseQuery | m.Mine, after: Position | None
) -> list[m.Case]:
    query = (
        q
        if isinstance(q, m.CaseQuery)
        else m.CaseQuery(limit=q.limit, status=q.status, open_only=True)
    )
    params = _bounds(query, incident, after)
    params.update(
        mine=isinstance(q, m.Mine),
        status=query.status,
        source=query.source,
        triage=query.triage,
        mission=query.assigned_mission_id,
        opened=query.open_only,
    )
    rows = await session.execute(
        text(
            _CASE
            + """
      WHERE (CAST(:id AS uuid) IS NULL OR c.incident_id=:id)
        AND (NOT :mine OR EXISTS (
            SELECT FROM missions ms JOIN mission_assignments ma ON ma.mission_id=ms.id
            LEFT JOIN team_members tm ON tm.team_id=ma.team_id AND tm.left_at IS NULL
            JOIN incidents i ON i.id=ms.incident_id
            WHERE ms.id=c.assigned_mission_id AND ms.incident_id=c.incident_id
              AND NOT i.is_historical AND i.status<>'CLOSED'
              AND ms.status IN ('ASSIGNED','IN_PROGRESS')
              AND ma.released_at IS NULL AND ma.response<>'DECLINED'
              AND app.current_user_id() IN (ma.user_id,tm.user_id)))
        AND (NOT :opened OR c.closed_at IS NULL)
        AND (CAST(:status AS case_status) IS NULL OR c.status=:status)
        AND (CAST(:source AS case_source) IS NULL OR c.source=:source)
        AND (CAST(:triage AS triage_category) IS NULL OR c.triage=:triage)
        AND (CAST(:mission AS uuid) IS NULL OR c.assigned_mission_id=:mission)
        AND (CAST(:west AS float8) IS NULL OR
          ST_Intersects(c.location,ST_MakeEnvelope(:west,:south,:east,:north,4326)))
        AND (CAST(:after AS uuid) IS NULL OR (c.created_at,c.id)<(:stamp,:after))
      ORDER BY c.created_at DESC,c.id DESC LIMIT :size
    """
        ),
        params,
    )
    return [m.Case.model_validate(row) for row in rows.mappings()]


async def case(
    session: AsyncSession, incident: UUID, identifier: UUID, *, lock: bool = False
) -> m.Case | None:
    statement = _CASE + " WHERE c.incident_id=:incident AND c.id=:id"
    if lock:
        statement += " FOR UPDATE OF c"
    row = (
        (await session.execute(text(statement), {"incident": incident, "id": identifier}))
        .mappings()
        .one_or_none()
    )
    return m.Case.model_validate(row) if row else None


async def history(
    session: AsyncSession, incident: UUID, identifier: UUID, q: m.EventQuery, after: Position | None
) -> list[m.Event] | None:
    rows = await session.execute(
        text("""
        SELECT e.id,e.event_type,e.from_status,e.to_status,e.triage,e.note,e.media_id,
               e.actor_id,e.created_at,
               CASE WHEN e.location IS NOT NULL THEN
               jsonb_build_object('lon',ST_X(e.location),'lat',ST_Y(e.location)) END AS location
        FROM assistance_cases c LEFT JOIN case_events e ON e.case_id=c.id
          AND (CAST(:kind AS case_event_type) IS NULL OR e.event_type=:kind)
          AND (CAST(:after AS bigint) IS NULL OR (e.created_at,e.id)<(:stamp,:after))
        WHERE c.id=:id AND c.incident_id=:incident
        ORDER BY e.created_at DESC,e.id DESC LIMIT :size
    """),
        {
            "id": identifier,
            "incident": incident,
            "kind": q.event_type,
            "after": after.last_id if after else None,
            "stamp": after.sort_value if after else None,
            "size": q.limit + 1,
        },
    )
    visible = rows.mappings().all()
    if not visible:
        return None
    return [m.Event.model_validate(row) for row in visible if row["id"] is not None]


async def references(
    session: AsyncSession, incident: UUID, building: UUID | None, facility: UUID | None
) -> bool:
    return bool(
        await session.scalar(
            text("""
      SELECT (CAST(:building AS uuid) IS NULL OR EXISTS (
        SELECT FROM buildings WHERE incident_id=:incident AND id=:building))
      AND (CAST(:facility AS uuid) IS NULL OR EXISTS (
        SELECT FROM facilities WHERE id=:facility))
    """),
            {"incident": incident, "building": building, "facility": facility},
        )
    )


async def active_mission(session: AsyncSession, incident: UUID, mission: UUID) -> bool:
    return bool(
        await session.scalar(
            text("""
       SELECT true FROM missions WHERE incident_id=:incident AND id=:mission
          AND status NOT IN ('CANCELLED','COMPLETED') FOR SHARE
    """),
            {"incident": incident, "mission": mission},
        )
    )


async def note(session: AsyncSession, value: str | None) -> None:
    if value:
        await session.execute(text("SELECT platform.set_change_note(:note)"), {"note": value})


async def create_case(
    session: AsyncSession, incident: UUID, body: m.CaseReport | m.Convert, track_id: UUID | None
) -> UUID | None:
    point = body.location if isinstance(body, m.CaseReport) else None
    if track_id is not None:
        await session.execute(
            text("SELECT pg_advisory_xact_lock(hashtextextended(CAST(:id AS text),1))"),
            {"id": str(track_id)},
        )
    identifier: UUID | None = await session.scalar(
        text("""
      INSERT INTO assistance_cases(incident_id,code,source,track_id,reported_by,location,
         location_error_m,people_count,building_id,triage,status,verified_by,verified_at)
      SELECT :incident,'CASE-'||uuidv7()::text,
             CASE WHEN t.id IS NULL THEN 'RESPONDER_REPORT' ELSE 'AI_DETECTION' END::case_source,
             t.id,CASE WHEN t.id IS NULL THEN app.current_user_id() END,
             coalesce(t.last_position,ST_SetSRID(ST_Point(:lon,:lat),4326)),
             coalesce(t.last_position_error_m,:accuracy),:people,:building,:triage,'VERIFIED',
             app.current_user_id(),now()
      FROM (SELECT CAST(:track AS uuid) AS id) selection
      LEFT JOIN person_tracks t ON t.id=selection.id AND t.incident_id=:incident
      WHERE selection.id IS NULL OR (t.last_position IS NOT NULL
          AND EXISTS (SELECT FROM person_detections d WHERE d.track_id=t.id
                AND d.incident_id=t.incident_id AND d.review_status<>'REJECTED')
          AND NOT EXISTS (SELECT FROM assistance_cases c WHERE c.track_id=t.id)
          AND (:force OR NOT EXISTS (SELECT FROM assistance_cases c
                WHERE c.incident_id=:incident AND c.closed_at IS NULL
                AND ST_DWithin(c.location::geography,t.last_position::geography,50))))
      RETURNING id
    """),
        {
            "incident": incident,
            "track": track_id,
            "people": body.people_count,
            "building": body.building_id,
            "triage": body.triage or "UNTRIAGED",
            "lon": point.lon if point else None,
            "lat": point.lat if point else None,
            "accuracy": body.location_error_m if isinstance(body, m.CaseReport) else None,
            "force": isinstance(body, m.Convert) and body.force_create,
        },
    )
    return identifier


async def update_case(
    session: AsyncSession,
    identifier: UUID,
    body: m.Patch | m.CaseAssign | m.CaseVerify | m.Progress | m.SetTriage,
) -> bool:
    point = body.location if isinstance(body, m.Patch) else None
    status = (
        "VERIFIED"
        if isinstance(body, m.CaseVerify)
        else "ASSIGNED"
        if isinstance(body, m.CaseAssign)
        else body.status
        if isinstance(body, m.Progress)
        else None
    )
    changed = await session.scalar(
        text("""
       UPDATE assistance_cases SET
        people_count=coalesce(:people,people_count),
        location=coalesce(ST_SetSRID(ST_Point(:lon,:lat),4326),location),
        location_error_m=coalesce(:accuracy,location_error_m),
        building_id=coalesce(:building,building_id),
        transported_to_facility_id=coalesce(:facility,transported_to_facility_id),
        assigned_mission_id=coalesce(:mission,assigned_mission_id),
        verified_by=CASE WHEN :verify THEN app.current_user_id() ELSE verified_by END,
        verified_at=CASE WHEN :verify THEN now() ELSE verified_at END,
        status=coalesce(CAST(:status AS case_status),status),
        triage=coalesce(CAST(:triage AS triage_category),triage),
        closed_at=CASE WHEN :closing THEN now() ELSE closed_at END
       WHERE id=:id RETURNING id
    """),
        {
            "id": identifier,
            "people": body.people_count if isinstance(body, (m.Patch, m.SetTriage)) else None,
            "lon": point.lon if point else None,
            "lat": point.lat if point else None,
            "accuracy": body.location_error_m if isinstance(body, m.Patch) else None,
            "building": body.building_id if isinstance(body, m.Patch) else None,
            "facility": body.transported_to_facility_id
            if isinstance(body, (m.Progress, m.Patch))
            else None,
            "mission": body.mission_id if isinstance(body, m.CaseAssign) else None,
            "verify": isinstance(body, m.CaseVerify),
            "status": status,
            "closing": status in {"RESCUED", "TRANSPORTED", "DECEASED", "FALSE_ALARM"},
            "triage": body.triage if isinstance(body, (m.Progress, m.SetTriage)) else None,
        },
    )

    return changed is not None


async def record(session: AsyncSession, current: m.Case, body: m.EventInput) -> int | None:
    point = body.location if isinstance(body, m.LocationEvent) else None
    identifier: int | None = await session.scalar(
        text("""
      INSERT INTO case_events(case_id,event_type,note,actor_id,media_id,location)
      SELECT :case,:kind,:note,app.current_user_id(),:media,ST_SetSRID(ST_Point(:lon,:lat),4326)
      WHERE CAST(:media AS uuid) IS NULL OR EXISTS (
        SELECT FROM platform.upload_intents u JOIN media_files f ON f.id=u.result_id
        WHERE u.result_id=:media AND u.incident_id=:incident AND u.status='ACCEPTED'
          AND u.purpose='CASE_PHOTO' AND u.owner_user_id=app.current_user_id()
          AND f.uploaded_by_user=app.current_user_id())
      RETURNING id
    """),
        {
            "case": current.id,
            "kind": body.event_type,
            "note": body.note,
            "incident": current.incident_id,
            "media": body.media_id if isinstance(body, m.PhotoEvent) else None,
            "lon": point.lon if point else None,
            "lat": point.lat if point else None,
        },
    )
    return identifier


_FACILITY = """
 SELECT id,agency_id,name,facility_type,capacity_total,capacity_available,
        jsonb_build_object('lon',ST_X(geom),'lat',ST_Y(geom)) AS geom
 FROM facilities
"""


async def facilities(
    session: AsyncSession, q: m.FacilityQuery, after: Position | None, near: Point | None
) -> list[m.Facility]:
    rows = await session.execute(
        text("""
      WITH items AS (
        SELECT id,agency_id,name,facility_type,capacity_total,capacity_available,
          jsonb_build_object('lon',ST_X(geom),'lat',ST_Y(geom)) AS geom,
          ST_Distance(geom::geography,ST_SetSRID(ST_Point(:lon,:lat),4326)::geography)
            AS distance_m
        FROM facilities
        WHERE (CAST(:kind AS facility_type) IS NULL OR facility_type=:kind)
          AND (CAST(:available AS bool) IS NULL OR (capacity_available>0)=:available)
      )
      SELECT * FROM items WHERE CAST(:after AS uuid) IS NULL OR
        (coalesce(distance_m,0),id)>(:distance,:after)
      ORDER BY coalesce(distance_m,0),id LIMIT :size
    """),
        {
            "kind": q.facility_type,
            "available": q.has_capacity,
            "lon": near.lon if near else None,
            "lat": near.lat if near else None,
            "after": after.last_id if after else None,
            "distance": after.sort_value if after else None,
            "size": q.limit + 1,
        },
    )
    return [m.Facility.model_validate(row) for row in rows.mappings()]


async def facility(
    session: AsyncSession, identifier: UUID, *, lock: bool = False
) -> m.Facility | None:
    statement = _FACILITY + " WHERE id=:id"
    if lock:
        statement += " FOR UPDATE"
    row = (await session.execute(text(statement), {"id": identifier})).mappings().one_or_none()
    return m.Facility.model_validate({**row, "distance_m": None}) if row else None


async def save_facility(
    session: AsyncSession,
    body: m.CreateFacility | m.EditFacility,
    agency: UUID | None,
    identifier: UUID | None,
) -> UUID | None:
    if isinstance(body, m.CreateFacility):
        statement = """
         INSERT INTO facilities(agency_id,name,facility_type,geom,capacity_total,capacity_available)
         SELECT :agency,:name,:kind,ST_SetSRID(ST_Point(:lon,:lat),4326),:total,:available
         WHERE CAST(:agency AS uuid) IS NULL OR EXISTS (SELECT FROM agencies WHERE id=:agency)
         RETURNING id
        """
    else:
        statement = """
         UPDATE facilities SET name=coalesce(:name,name),
            geom=coalesce(ST_SetSRID(ST_Point(:lon,:lat),4326),geom),
            capacity_total=coalesce(:total,capacity_total),
            capacity_available=coalesce(:available,capacity_available)
         WHERE id=:id RETURNING id
        """
    saved: UUID | None = await session.scalar(
        text(statement),
        {
            "id": identifier,
            "name": body.name,
            "agency": agency,
            "kind": body.facility_type if isinstance(body, m.CreateFacility) else None,
            "lon": body.geom.lon if body.geom else None,
            "lat": body.geom.lat if body.geom else None,
            "available": body.capacity_available,
            "total": body.capacity_total,
        },
    )
    return saved
