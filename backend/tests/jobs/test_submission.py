"""Queue capacity, failure history and outbox atomicity through the API role."""

from uuid import uuid4

import pytest
from rescuevision_api.core.db import Engines
from rescuevision_api.core.errors import ConflictError, UnavailableError
from rescuevision_api.core.uow import Database
from rescuevision_api.jobs.service import Submission, retry, submit
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncEngine

from tests.fixtures.factories import Factory


async def test_queue_budget_and_retry_history(
    engines: Engines, factory: Factory, owner: AsyncEngine
) -> None:
    db = Database(engines)
    agency = await factory.agency()
    analyst = await factory.user(agency_id=agency, role="ANALYST")
    incident = await factory.incident(lead_agency_id=agency)
    request = Submission(incident, uuid4(), "EMBED", {"version": 1})
    async with db.as_user(analyst) as session:
        first = await submit(session, request)
        for _ in range(4):
            await submit(session, request)
    with pytest.raises(UnavailableError) as error:
        async with db.as_user(analyst) as session:
            await submit(session, request)
    assert error.value.headers == {"Retry-After": "10"}
    assert error.value.problem_code == "queue_full"
    with pytest.raises(ConflictError):
        async with db.as_user(analyst) as session:
            await retry(session, incident, first, uuid4())
    async with owner.begin() as conn:
        assert await conn.scalar(text("SELECT count(*) FROM platform.outbox WHERE kind='JOB'")) == 5
        await conn.execute(
            text("""
            UPDATE processing_jobs SET status='FAILED',error_code='service_timeout' WHERE id=:id
        """),
            {"id": first},
        )
    async with db.as_user(analyst) as session:
        second = await retry(session, incident, first, uuid4())
    assert second != first
    async with owner.connect() as conn:
        assert (
            await conn.execute(
                text("""
            SELECT j.status,j.payload,old.status FROM processing_jobs j
            JOIN processing_jobs old ON old.id=j.retried_from_job_id WHERE j.id=:id
        """),
                {"id": second},
            )
        ).one() == ("QUEUED", {"version": 1}, "FAILED")
