"""Parameterised SQLAlchemy queries for this domain; never commits (B1)."""

from uuid import UUID, uuid4

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from rescuevision_api.core import upload_models as m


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
