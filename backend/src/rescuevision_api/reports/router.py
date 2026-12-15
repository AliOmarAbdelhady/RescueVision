"""HTTP only: parse, call one service function, return the response model (B1)."""

from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Query, Request

from rescuevision_api.core.auth import Principal, current_principal, require
from rescuevision_api.core.errors import CORRELATION_STATE_KEY
from rescuevision_api.core.idempotency import idempotency_key
from rescuevision_api.core.pagination import CursorCodec, Page, cursor_codec
from rescuevision_api.core.ratelimit import LimitedRoute, limited
from rescuevision_api.reports import schemas as m
from rescuevision_api.reports.service import Reports

router = APIRouter(tags=["reports"], route_class=LimitedRoute)
ROOT = "/incidents/{incident_id}/reports"
ITEM = ROOT + "/{report_id}"
VIEW = [*limited("read"), Depends(require("incident.view"))]
WRITE = [*limited("write"), Depends(require("report.generate"))]


def _reports(
    request: Request,
    actor: Annotated[Principal, Depends(current_principal)],
    codec: Annotated[CursorCodec, Depends(cursor_codec)],
) -> Reports:
    return Reports(
        request.app.state.db,
        actor,
        UUID(getattr(request.state, CORRELATION_STATE_KEY)),
        codec,
        request.app.state.quarantine,
    )


Ops = Annotated[Reports, Depends(_reports)]
Key = Annotated[str, Depends(idempotency_key)]


@router.get(ROOT, dependencies=VIEW)
async def list_reports(
    incident_id: UUID, query: Annotated[m.Query, Query()], ops: Ops
) -> Page[m.Summary]:
    return await ops.listing(incident_id, query)


@router.post(ROOT, dependencies=WRITE, status_code=201)
async def generate_report(incident_id: UUID, body: m.Create, ops: Ops) -> m.Report:
    return await ops.generate(incident_id, body)


@router.get(ITEM, dependencies=VIEW)
async def get_report(incident_id: UUID, report_id: UUID, ops: Ops) -> m.Report:
    return await ops.detail(incident_id, report_id)


@router.get(ITEM + "/pdf", dependencies=VIEW)
async def download_report(incident_id: UUID, report_id: UUID, ops: Ops) -> m.Download:
    return await ops.pdf(incident_id, report_id)


@router.post(
    ITEM + "/export-pdf",
    dependencies=[*limited("write"), Depends(require("report.generate"))],
    status_code=202,
)
async def export_report(
    incident_id: UUID, report_id: UUID, body: m.Locale, ops: Ops, key: Key
) -> m.Accepted:
    return await ops.export(incident_id, report_id, body, key)
