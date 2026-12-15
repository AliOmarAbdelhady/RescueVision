"""Submit a job and its relay instruction in the caller's transaction."""

import json
from dataclasses import dataclass
from uuid import UUID

from pydantic import JsonValue
from sqlalchemy import text
from sqlalchemy.exc import DBAPIError
from sqlalchemy.ext.asyncio import AsyncSession

from rescuevision_api.core.errors import ConflictError, UnavailableError


@dataclass(frozen=True, slots=True)
class Submission:
    incident: UUID
    correlation: UUID
    kind: str
    payload: dict[str, JsonValue]
    session_id: UUID | None = None


async def _insert(session: AsyncSession, job: Submission, source: UUID | None) -> UUID:
    try:
        identifier: UUID = (
            await session.execute(
                text("""
            INSERT INTO processing_jobs(incident_id,session_id,job_type,payload,
                                        correlation_id,requested_by,retried_from_job_id)
            SELECT :incident,:capture,CAST(:kind AS job_type),CAST(:payload AS jsonb),
                   :correlation,app.current_user_id(),:source
            RETURNING id
        """),
                {
                    "incident": job.incident,
                    "capture": job.session_id,
                    "kind": job.kind,
                    "payload": json.dumps(job.payload, allow_nan=False),
                    "correlation": job.correlation,
                    "source": source,
                },
            )
        ).scalar_one()
    except DBAPIError as exc:
        if getattr(exc.orig, "sqlstate", None) == "RV503":
            raise UnavailableError("queue_full", headers={"Retry-After": "10"}) from exc
        raise
    await session.execute(
        text("""
        INSERT INTO platform.outbox(kind,payload,correlation_id)
        VALUES ('JOB',jsonb_build_object('job_id',CAST(:id AS uuid)),:correlation)
    """),
        {"id": identifier, "correlation": job.correlation},
    )
    return identifier


async def submit(session: AsyncSession, job: Submission) -> UUID:
    return await _insert(session, job, None)


async def retry(session: AsyncSession, incident: UUID, source: UUID, correlation: UUID) -> UUID:
    row = (
        await session.execute(
            text("""
        SELECT job_type,payload,session_id FROM processing_jobs
        WHERE id=:id AND incident_id=:incident AND status='FAILED'
    """),
            {"id": source, "incident": incident},
        )
    ).one_or_none()
    if row is None:
        raise ConflictError("job_not_failed")
    return await _insert(
        session,
        Submission(incident, correlation, row.job_type, row.payload, row.session_id),
        source,
    )
