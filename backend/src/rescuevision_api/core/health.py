"""Operational probes outside ``/api/v1`` (docs/backend-plan/03, "Base paths").

``/healthz``: the process is alive (no dependency is touched).
``/readyz``: the database and object storage both answer; otherwise 503.
"""

from __future__ import annotations

import asyncio
from collections.abc import Awaitable, Callable, Mapping
from typing import Literal

from fastapi import APIRouter, Request
from fastapi.responses import JSONResponse
from pydantic import BaseModel, ConfigDict

from rescuevision_api.core.db import DatabaseUnavailableError
from rescuevision_api.core.errors import correlation_id_of, problem_response
from rescuevision_api.core.logging import get_logger
from rescuevision_api.core.storage import StorageUnavailableError

Probe = Callable[[], Awaitable[None]]
PROBES_STATE_KEY = "readiness_probes"

router = APIRouter(include_in_schema=False)
log = get_logger(__name__)


class Health(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)
    status: Literal["ok"]


class Readiness(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)
    status: Literal["ready"]
    checks: dict[str, Literal["ok"]]


async def _run(name: str, probe: Probe) -> tuple[str, bool]:
    try:
        await probe()
    except (DatabaseUnavailableError, StorageUnavailableError) as err:
        log.warning(
            "dependency_unavailable",
            dependency=name,
            error=type(err).__name__,
            cause=type(err.__cause__).__name__ if err.__cause__ else None,
        )
        return name, False
    return name, True


@router.get("/healthz", response_model=Health)
async def healthz() -> Health:
    return Health(status="ok")


@router.get("/readyz", response_model=Readiness, responses={503: {}})
async def readyz(request: Request) -> Readiness | JSONResponse:
    probes: Mapping[str, Probe] = getattr(request.app.state, PROBES_STATE_KEY)
    results = await asyncio.gather(*(_run(name, probe) for name, probe in probes.items()))
    failed = [name for name, ok in results if not ok]
    if failed:
        return problem_response(
            503,
            "not_ready",
            correlation_id_of(request.scope.get("state")),
            errors=[{"loc": [name], "type": "unavailable"} for name in sorted(failed)],
        )
    return Readiness(status="ready", checks=dict.fromkeys(probes, "ok"))
