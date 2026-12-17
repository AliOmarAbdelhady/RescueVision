"""Dispatch person detection without changing the caller's session or queue payload."""

from unittest.mock import AsyncMock, Mock
from uuid import uuid4

import pytest
from rescuevision_api.core.errors import ConflictError
from rescuevision_api.imagery import repository
from rescuevision_api.imagery.schemas import Analyze
from rescuevision_api.imagery.service import Analysis, Inventory
from rescuevision_api.jobs import service as jobs
from sqlalchemy.ext.asyncio import AsyncSession


async def test_person_detection_dispatch(monkeypatch: pytest.MonkeyPatch) -> None:
    analysis = Analysis(Mock(spec=Inventory), uuid4(), uuid4(), embeddings=False, vision=True)
    session = Mock(spec=AsyncSession)
    capture, model, job = uuid4(), uuid4(), uuid4()
    body = Analyze(job_type="ANALYZE", tasks=["PERSON_DETECTION"], session_id=capture)
    lookup = AsyncMock(return_value=(model, 512, 3))
    submit = AsyncMock(return_value=job)
    monkeypatch.setattr(repository, "vision_input", lookup)
    monkeypatch.setattr(jobs, "submit", submit)

    with pytest.raises(ConflictError, match="task_disabled"):
        await analysis._submit(session, body.model_copy(update={"building_id": uuid4()}))
    lookup.assert_not_awaited()
    assert await analysis._submit(session, body) == job
    lookup.assert_awaited_once_with(session, analysis.incident, capture)
    submit.assert_awaited_once_with(
        session,
        jobs.Submission(
            analysis.incident,
            analysis.correlation,
            "ANALYZE",
            {"model_id": str(model), "tasks": ["PERSON_DETECTION"], "skipped_low_resolution": 3},
            capture,
        ),
    )
