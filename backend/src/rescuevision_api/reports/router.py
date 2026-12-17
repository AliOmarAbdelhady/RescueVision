"""HTTP only: parse, call one service function, return the response model (B1)."""

from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Header, Query, Request

from rescuevision_api.core.auth import Principal, current_principal, require
from rescuevision_api.core.errors import CORRELATION_STATE_KEY
from rescuevision_api.core.features import EMBEDDINGS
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
        EMBEDDINGS.enabled(
            request.app.state.embeddings_enabled, request.app.state.clock.now().date()
        ),
    )


Ops = Annotated[Reports, Depends(_reports)]
Revision = Annotated[str | None, Header(alias="X-Report-Revision", pattern=r"^[0-9a-f]{64}$")]
Key = Annotated[str, Depends(idempotency_key)]


@router.get("/reports/shared", dependencies=VIEW)
async def shared_reports(query: Annotated[m.Query, Query()], ops: Ops) -> Page[m.ReportSummary]:
    return await ops.listing(None, query)


@router.get(ROOT, dependencies=VIEW)
async def list_reports(
    incident_id: UUID, query: Annotated[m.Query, Query()], ops: Ops
) -> Page[m.ReportSummary]:
    return await ops.listing(incident_id, query)


@router.post(ROOT, dependencies=WRITE, status_code=201)
async def generate_report(incident_id: UUID, body: m.ReportCreate, ops: Ops) -> m.ReportDetail:
    return await ops.generate(incident_id, body)


@router.get(ITEM, dependencies=VIEW)
async def get_report(incident_id: UUID, report_id: UUID, ops: Ops) -> m.ReportDetail:
    return await ops.detail(incident_id, report_id)


@router.get(ITEM + "/pdf", dependencies=VIEW)
async def download_report(incident_id: UUID, report_id: UUID, ops: Ops) -> m.ReportDownload:
    return await ops.pdf(incident_id, report_id)


@router.post(
    ITEM + "/export-pdf",
    dependencies=[*limited("write"), Depends(require("report.generate"))],
    status_code=202,
)
async def export_report(
    incident_id: UUID, report_id: UUID, body: m.Locale, ops: Ops, key: Key
) -> m.ReportAccepted:
    return await ops.export(incident_id, report_id, body, key)


REVIEW = [*limited("write"), Depends(require("report.approve"))]
SHARE = [*limited("write"), Depends(require("report.share"))]


@router.patch(ITEM, dependencies=WRITE)
async def edit_report(
    incident_id: UUID, report_id: UUID, ops: Ops, body: m.ReportEdit, revision: Revision = None
) -> m.ReportDetail:
    return await ops.change(incident_id, report_id, "edit", body, revision=revision)


@router.post(ITEM + "/submit", dependencies=WRITE)
async def submit_report(
    incident_id: UUID, report_id: UUID, ops: Ops, revision: Revision = None
) -> m.ReportDetail:
    return await ops.change(incident_id, report_id, "submit", revision=revision)


@router.post(ITEM + "/return", dependencies=REVIEW)
async def return_report(
    incident_id: UUID, report_id: UUID, ops: Ops, body: m.Return, revision: Revision = None
) -> m.ReportDetail:
    return await ops.change(incident_id, report_id, "return", body, revision=revision)


@router.post(ITEM + "/approve", dependencies=REVIEW)
async def approve_report(
    incident_id: UUID, report_id: UUID, ops: Ops, body: m.Approval, revision: Revision = None
) -> m.ReportDetail:
    return await ops.change(incident_id, report_id, "approve", body, revision=revision)


@router.post(ITEM + "/publish", dependencies=REVIEW)
async def publish_report(
    incident_id: UUID, report_id: UUID, ops: Ops, revision: Revision = None
) -> m.ReportDetail:
    return await ops.change(incident_id, report_id, "publish", revision=revision)


@router.post(ITEM + "/shares", dependencies=SHARE, status_code=201)
async def share_report(
    incident_id: UUID, report_id: UUID, ops: Ops, body: m.Share, revision: Revision = None
) -> m.ReportDetail:
    return await ops.change(incident_id, report_id, "share", body, revision=revision)


@router.post("/incidents/{incident_id}/similar-incidents", dependencies=VIEW)
async def similar_incidents(incident_id: UUID, body: m.Similar, ops: Ops) -> list[m.Match]:
    return await ops.similar(incident_id, body)
