"""The pre-identity OTP calls and operations under the citizen's own identity."""

from dataclasses import dataclass
from datetime import datetime
from uuid import UUID, uuid4

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from rescuevision_api.citizens import schemas as m
from rescuevision_api.core import upload_models as uploads
from rescuevision_api.core.pagination import Position


@dataclass(frozen=True, slots=True)
class Verification:
    outcome: str
    session_id: UUID | None
    valid_until: datetime | None


async def issue(
    session: AsyncSession, body: m.Send, identifier: UUID, address: str, proof: bytes
) -> bool:
    return (
        await session.scalar(
            text("""
        SELECT platform.issue_citizen_otp(:id,:phone,CAST(:ip AS inet),:proof)
    """),
            {"id": identifier, "phone": body.phone, "ip": address, "proof": proof},
        )
        is True
    )


async def verify(
    session: AsyncSession, body: m.CitizenVerify, proof: bytes, token_hash: str
) -> Verification:
    row = (
        await session.execute(
            text("""
        SELECT * FROM platform.verify_citizen_otp(:id,:phone,:proof,:token)
    """),
            {"id": body.challenge_id, "phone": body.phone, "proof": proof, "token": token_hash},
        )
    ).one()
    return Verification(row.outcome, row.session_id, row.valid_until)


async def resolve(session: AsyncSession, identifier: UUID, token_hash: str) -> UUID | None:
    citizen: UUID | None = await session.scalar(
        text("""
        SELECT platform.resolve_citizen_session(:id,:token)
    """),
        {"id": identifier, "token": token_hash},
    )
    return citizen


async def profile(session: AsyncSession, identifier: UUID) -> m.CitizenProfile | None:
    row = (
        (
            await session.execute(
                text("""
        SELECT c.preferred_language,c.phone_verified_at
        FROM citizens c JOIN platform.citizen_sessions s ON s.citizen_id=c.id
        WHERE s.id=:id AND s.revoked_at IS NULL AND s.expires_at>now()
          AND NOT c.is_blocked AND c.id=app.current_citizen_id()
    """),
                {"id": identifier},
            )
        )
        .mappings()
        .one_or_none()
    )
    return m.CitizenProfile.model_validate(row) if row else None


async def set_language(session: AsyncSession, language: m.Language) -> m.CitizenProfile:
    row = (
        (
            await session.execute(
                text("""
        UPDATE citizens SET preferred_language=:language
        WHERE id=app.current_citizen_id() AND NOT is_blocked
        RETURNING preferred_language,phone_verified_at
    """),
                {"language": language},
            )
        )
        .mappings()
        .one()
    )
    return m.CitizenProfile.model_validate(row)


async def logout(session: AsyncSession, identifier: UUID) -> None:
    await session.execute(
        text("""
        UPDATE platform.citizen_sessions SET revoked_at=now() WHERE id=:id
    """),
        {"id": identifier},
    )


async def submit(session: AsyncSession, body: m.Help) -> UUID:
    identifier: UUID = (
        await session.execute(
            text("""
        INSERT INTO citizen_requests(citizen_id,request_type,location,location_accuracy_m,
                                     people_count,description)
        VALUES(app.current_citizen_id(),:kind,ST_SetSRID(ST_Point(:lon,:lat),4326),
               :accuracy,:people,:description) RETURNING id
    """),
            {
                "kind": body.request_type,
                "lon": body.location.lon,
                "lat": body.location.lat,
                "accuracy": body.location_accuracy_m,
                "people": body.people_count,
                "description": body.description,
            },
        )
    ).scalar_one()
    return identifier


async def attach(session: AsyncSession, request: UUID, media: list[UUID]) -> bool:
    result = await session.scalars(
        text("""
       INSERT INTO citizen_request_media(request_id,media_id)
       SELECT :id,f.id FROM media_files f JOIN platform.upload_intents u ON u.result_id=f.id
       WHERE u.purpose='REQUEST_PHOTO' AND u.status='ACCEPTED'
         AND u.owner_citizen_id=app.current_citizen_id()
         AND f.uploaded_by_citizen=app.current_citizen_id()
         AND f.id=ANY(CAST(:media AS uuid[]))
       RETURNING media_id
    """),
        {"id": request, "media": media},
    )
    return len(result.all()) == len(media)


async def requests(
    session: AsyncSession, q: m.Query, after: Position | None
) -> list[m.HelpRequest]:
    rows = await session.execute(
        text("""
       SELECT id,request_type,created_at,status,rejection_reason FROM citizen_requests
       WHERE citizen_id=app.current_citizen_id()
         AND (CAST(:status AS citizen_request_status) IS NULL OR status=:status)
         AND (CAST(:after AS uuid) IS NULL OR (created_at,id)<(:stamp,:after))
       ORDER BY created_at DESC,id DESC LIMIT :size
    """),
        {
            "status": q.status,
            "after": after.last_id if after else None,
            "stamp": after.sort_value if after else None,
            "size": q.limit + 1,
        },
    )
    return [m.HelpRequest.model_validate(row) for row in rows.mappings()]


async def detail(session: AsyncSession, identifier: UUID) -> m.HelpRequest | None:
    row = (
        (
            await session.execute(
                text("""
        SELECT id,request_type,created_at,status,rejection_reason FROM citizen_requests
        WHERE citizen_id=app.current_citizen_id() AND id=:id
    """),
                {"id": identifier},
            )
        )
        .mappings()
        .one_or_none()
    )
    return m.HelpRequest.model_validate(row) if row else None


async def photo(session: AsyncSession, body: m.HelpPhoto) -> UUID:
    identifier: UUID = (
        await session.execute(
            text("""
        INSERT INTO platform.upload_intents(owner_citizen_id,purpose,quarantine_key,
                                      declared_size,declared_mime,metadata)
        VALUES(app.current_citizen_id(),'REQUEST_PHOTO',:key,:size,:mime,CAST(:meta AS jsonb))
        RETURNING id
    """),
            {
                "key": f"quarantine/{uuid4()}",
                "size": body.size_bytes,
                "mime": body.declared_mime,
                "meta": body.model_dump_json(),
            },
        )
    ).scalar_one()
    return identifier


async def intent(session: AsyncSession, identifier: UUID) -> uploads.CitizenIntent | None:
    await session.execute(
        text("""
       SELECT pg_advisory_xact_lock(hashtextextended(CAST(:id AS text),431))
    """),
        {"id": str(identifier)},
    )
    row = (
        (
            await session.execute(
                text("""
       SELECT id AS intent_id,purpose,quarantine_key,declared_mime,declared_size,
              s3_upload_id,status,result_id,reject_code,expires_at,
              floor(extract(epoch FROM expires_at-clock_timestamp()))::int AS remaining
       FROM platform.upload_intents WHERE id=:id AND owner_citizen_id=app.current_citizen_id()
         AND purpose='REQUEST_PHOTO'
    """),
                {"id": identifier},
            )
        )
        .mappings()
        .one_or_none()
    )
    return uploads.CitizenIntent.model_validate(row) if row else None


async def advance(session: AsyncSession, identifier: UUID, multipart: str | None) -> bool:
    return (
        await session.scalar(
            text("""
        UPDATE platform.upload_intents SET
           status=CASE WHEN CAST(:upload AS text) IS NULL THEN 'UPLOADED' ELSE 'PENDING' END,
           s3_upload_id=coalesce(:upload,s3_upload_id)
        WHERE id=:id AND status='PENDING' AND expires_at>clock_timestamp()
          AND owner_citizen_id=app.current_citizen_id() RETURNING id
    """),
            {"id": identifier, "upload": multipart},
        )
        is not None
    )


async def intake(
    session: AsyncSession, incident: UUID, q: m.StaffQuery, after: Position | None
) -> list[m.Intake]:
    box = q.bbox
    rows = await session.execute(
        text("""
        SELECT id,request_type,created_at,status,rejection_reason,people_count,description,
               location_accuracy_m,
               jsonb_build_object('lon',ST_X(location),'lat',ST_Y(location)) AS location
        FROM citizen_requests WHERE incident_id=:id
          AND (CAST(:status AS citizen_request_status) IS NULL OR status=:status)
          AND (CAST(:type AS citizen_request_type) IS NULL OR request_type=:type)
          AND (CAST(:west AS float8) IS NULL OR
               ST_Intersects(location,ST_MakeEnvelope(:west,:south,:east,:north,4326)))
          AND (CAST(:after AS uuid) IS NULL OR (created_at,id)<(:stamp,:after))
        ORDER BY created_at DESC,id DESC LIMIT :size
    """),
        {
            "id": incident,
            "status": q.status,
            "type": q.request_type,
            "after": after.last_id if after else None,
            "stamp": after.sort_value if after else None,
            "size": q.limit + 1,
            "west": box.min_lon if box else None,
            "east": box.max_lon if box else None,
            "south": box.min_lat if box else None,
            "north": box.max_lat if box else None,
        },
    )
    return [m.Intake.model_validate(row) for row in rows.mappings()]


async def unmatched(
    session: AsyncSession, q: m.UnmatchedQuery, after: Position | None
) -> list[m.Unmatched]:
    rows = await session.execute(
        text("""
        SELECT id,citizen_id,request_type,created_at,status,rejection_reason,people_count,
               description,location_accuracy_m,
               jsonb_build_object('lon',ST_X(location),'lat',ST_Y(location)) AS location
        FROM citizen_requests WHERE incident_id IS NULL AND status IN ('RECEIVED','VERIFYING')
          AND (CAST(:type AS citizen_request_type) IS NULL OR request_type=:type)
          AND (CAST(:after AS uuid) IS NULL OR (created_at,id)<(:stamp,:after))
        ORDER BY created_at DESC,id DESC LIMIT :size
    """),
        {
            "type": q.request_type,
            "after": after.last_id if after else None,
            "stamp": after.sort_value if after else None,
            "size": q.limit + 1,
        },
    )
    return [m.Unmatched.model_validate(row) for row in rows.mappings()]


async def triage(
    session: AsyncSession,
    request: UUID,
    incident: UUID | None,
    reason: str | None,
    correlation: UUID,
) -> m.Status:
    status: m.Status = (
        await session.execute(
            text("SELECT platform.triage_unmatched_request(:id,:incident,:reason,:correlation)"),
            {"id": request, "incident": incident, "reason": reason, "correlation": correlation},
        )
    ).scalar_one()
    return status


async def history(
    session: AsyncSession, citizen: UUID, after: Position | None, size: int
) -> list[m.HelpRequest]:
    rows = await session.execute(
        text("SELECT * FROM platform.citizen_history(:id,:stamp,:after,:size)"),
        {
            "id": citizen,
            "after": after.last_id if after else None,
            "stamp": after.sort_value if after else None,
            "size": size,
        },
    )
    return [m.HelpRequest.model_validate(row) for row in rows.mappings()]


async def set_blocked(
    session: AsyncSession, citizen: UUID, reason: str | None, *, blocked: bool
) -> datetime | None:
    since: datetime | None = await session.scalar(
        text("SELECT platform.set_citizen_blocked(:id,:blocked,:reason)"),
        {"id": citizen, "blocked": blocked, "reason": reason},
    )
    return since


async def convert_to_target(
    session: AsyncSession,
    request: UUID,
    body: m.AsHazard | m.AsRoadObservation,
    correlation: UUID,
) -> m.Decision:
    hazard = body if isinstance(body, m.AsHazard) else None
    road = body if isinstance(body, m.AsRoadObservation) else None
    row = (
        await session.execute(
            text("""
        SELECT hazard_id,observation_id FROM app.convert_citizen_request(:id,:target,:correlation,
          CAST(:hazard AS hazard_type),CAST(:severity AS smallint),CAST(:depth AS integer),
          CAST(:segment AS bigint),CAST(:condition AS road_condition))
    """),
            {
                "id": request,
                "target": body.outcome,
                "correlation": correlation,
                "hazard": hazard.hazard_type if hazard else None,
                "severity": hazard.severity if hazard else None,
                "depth": body.water_depth_cm,
                "segment": road.segment_id if road else None,
                "condition": road.road_condition if road else None,
            },
        )
    ).one()
    return m.Decision(
        request_id=request,
        status="CONVERTED",
        hazard_id=row.hazard_id,
        observation_id=row.observation_id,
    )


async def inspect_request(
    session: AsyncSession, incident: UUID, request: UUID
) -> m.IntakeDetail | None:
    row = (
        (
            await session.execute(
                text("""
        SELECT id,citizen_id,request_type,created_at,status,rejection_reason,people_count,
               description,location_accuracy_m,
               jsonb_build_object('lon',ST_X(location),'lat',ST_Y(location)) AS location,
               ARRAY(SELECT media_id FROM citizen_request_media WHERE request_id=r.id
                     ORDER BY media_id) AS media_ids,
               ARRAY(SELECT o.id FROM citizen_requests o WHERE o.incident_id=r.incident_id
                  AND (o.created_at,o.id)<(r.created_at,r.id) AND o.request_type=r.request_type
                  AND o.status NOT IN ('DUPLICATE','REJECTED')
                  AND ST_DWithin(r.location::geography,o.location::geography,50)
                  ORDER BY o.created_at DESC,o.id DESC LIMIT 10) AS candidates
        FROM citizen_requests r WHERE incident_id=:incident AND id=:id
    """),
                {"incident": incident, "id": request},
            )
        )
        .mappings()
        .one_or_none()
    )
    return m.IntakeDetail.model_validate(row) if row else None


async def lock_request(session: AsyncSession, incident: UUID, request: UUID) -> str | None:
    status: str | None = await session.scalar(
        text("""
        SELECT status FROM citizen_requests WHERE id=:id AND incident_id=:incident FOR UPDATE
    """),
        {"id": request, "incident": incident},
    )
    return status


async def convert(
    session: AsyncSession, incident: UUID, request: UUID, body: m.NewCase | m.LinkCase
) -> UUID | None:
    case: UUID | None
    if isinstance(body, m.NewCase):
        case = await session.scalar(
            text("""
            INSERT INTO assistance_cases(incident_id,code,source,citizen_request_id,location,
                  location_error_m,people_count,triage,status,verified_by,verified_at)
            SELECT incident_id,'CR-'||id::text,'CITIZEN_REQUEST',id,location,location_accuracy_m,
                 coalesce(CAST(:people AS smallint),people_count,1),:triage,'VERIFIED',
                 app.current_user_id(),now()
            FROM citizen_requests WHERE incident_id=:incident AND id=:id RETURNING id
        """),
            {
                "incident": incident,
                "id": request,
                "people": body.people_count,
                "triage": body.triage,
            },
        )
    else:
        case = await session.scalar(
            text("""
            UPDATE assistance_cases SET citizen_request_id=:id
            WHERE incident_id=:incident AND id=:case AND closed_at IS NULL
              AND citizen_request_id IS NULL RETURNING id
        """),
            {"id": request, "incident": incident, "case": body.existing_case_id},
        )
    return case


async def decide(
    session: AsyncSession,
    decision: m.Decision,
    body: m.Reject | m.Duplicate | m.NewCase | m.LinkCase,
) -> bool:
    return (
        await session.scalar(
            text("""
       UPDATE citizen_requests r SET status=:status,verified_at=now(),
              verified_by=app.current_user_id(),duplicate_of_id=:original,rejection_reason=:reason
       WHERE r.id=:id AND (CAST(:original AS uuid) IS NULL OR EXISTS (
           SELECT FROM citizen_requests o WHERE o.id=:original AND o.incident_id=r.incident_id
             AND (o.created_at,o.id)<(r.created_at,r.id)
             AND o.status NOT IN ('DUPLICATE','REJECTED')
       )) RETURNING id
    """),
            {
                "id": decision.request_id,
                "status": decision.status,
                "original": body.duplicate_of_id if isinstance(body, m.Duplicate) else None,
                "reason": body.reason if isinstance(body, m.Reject) else None,
            },
        )
        is not None
    )


async def media_key(session: AsyncSession, media: UUID) -> str | None:
    key: str | None = await session.scalar(
        text("""
        SELECT storage_key FROM media_files WHERE id=:id
          AND storage_key IN (
            'citizens/'||uploaded_by_citizen::text||'/media/'||id::text,
            'incidents/'||split_part(storage_key,'/',2)||'/media/'||id::text
          )
    """),
        {"id": media},
    )
    return key
