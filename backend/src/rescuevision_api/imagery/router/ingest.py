"""Bulk imagery ingest routes (docs/ingest-plan/06-api-and-events.md, steps 09–18)."""

from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Query, Request, Response
from fastapi.responses import JSONResponse

from rescuevision_api.core.auth import Principal, current_principal, require
from rescuevision_api.core.errors import CORRELATION_STATE_KEY
from rescuevision_api.core.idempotency import idempotency_key
from rescuevision_api.core.pagination import CursorCodec, Page, cursor_codec
from rescuevision_api.core.ratelimit import LimitedRoute, limited
from rescuevision_api.imagery import ingest_models as m
from rescuevision_api.imagery.service.ingest import Batches

router = APIRouter(tags=["bulk ingest"], route_class=LimitedRoute)
BASE = "/incidents/{incident_id}/ingest-batches"
BATCH = BASE + "/{batch_id}"
READ = [*limited("read"), Depends(require("incident.view"))]
UPLOAD_READ = [*limited("read"), Depends(require("imagery.upload"))]
UPLOAD_WRITE = [*limited("write"), Depends(require("imagery.upload"))]
UPLOAD_SIGN = [*limited("upload"), Depends(require("imagery.upload"))]
ANALYZE = [*limited("write"), Depends(require("analysis.run"))]
REVIEW = [*limited("write"), Depends(require("assessment.review"))]
Key = Annotated[str, Depends(idempotency_key)]


def _batches(
    incident_id: UUID,
    request: Request,
    actor: Annotated[Principal, Depends(current_principal)],
    codec: Annotated[CursorCodec, Depends(cursor_codec)],
) -> Batches:
    return Batches(
        db=request.app.state.db,
        actor=actor,
        incident=incident_id,
        correlation=UUID(getattr(request.state, CORRELATION_STATE_KEY)),
        codec=codec,
        storage=request.app.state.quarantine,
        vision_enabled=bool(getattr(request.app.state, "vision_enabled", False)),
    )


Service = Annotated[Batches, Depends(_batches)]


@router.get(BASE, dependencies=READ)
async def list_ingest_batches(
    query: Annotated[m.BatchQuery, Query()], service: Service
) -> Page[m.BatchSummary]:
    return await service.list_batches(query)


@router.post(BASE, status_code=201, dependencies=UPLOAD_WRITE, response_model=m.BatchSummary)
async def create_ingest_batch(body: m.BatchCreate, key: Key, service: Service) -> JSONResponse:
    return (await service.create_batch(body, key)).response()


@router.get(BATCH, dependencies=READ)
async def get_ingest_batch(batch_id: UUID, service: Service) -> m.BatchSummary:
    return await service.get_batch(batch_id)


@router.patch(BATCH, dependencies=UPLOAD_WRITE, response_model=m.BatchSummary)
async def update_ingest_batch(
    batch_id: UUID, body: m.BatchEdit, key: Key, service: Service
) -> JSONResponse:
    return (await service.edit_batch(batch_id, body, key)).response()


@router.post(
    BATCH + "/files", status_code=201, dependencies=UPLOAD_SIGN, response_model=m.BatchFilesReceipt
)
async def add_batch_files(
    batch_id: UUID, body: m.BatchFilesAdd, key: Key, service: Service
) -> JSONResponse:
    return (await service.add_files(batch_id, body, key)).response()


@router.get(BATCH + "/files", dependencies=READ)
async def list_batch_files(
    batch_id: UUID, query: Annotated[m.BatchFileQuery, Query()], service: Service
) -> Page[m.BatchFile]:
    return await service.list_files(batch_id, query)


@router.patch(
    BATCH + "/files/{file_id}", dependencies=UPLOAD_WRITE, response_model=m.BatchFileCorrected
)
async def correct_batch_file(
    batch_id: UUID,
    file_id: UUID,
    body: m.BatchFileCorrection,
    key: Key,
    service: Service,
) -> JSONResponse:
    return (await service.correct_file(batch_id, file_id, body, key)).response()


@router.get(BATCH + "/files/{file_id}/download", dependencies=READ)
async def download_batch_file(
    batch_id: UUID, file_id: UUID, response: Response, service: Service
) -> m.FileDownload:
    response.headers["Cache-Control"] = "private, no-store"
    return await service.download_file(batch_id, file_id)


@router.get(BATCH + "/files/{file_id}/parts", dependencies=UPLOAD_READ)
async def list_file_parts(batch_id: UUID, file_id: UUID, service: Service) -> m.FileParts:
    return await service.list_parts(batch_id, file_id)


@router.post(BATCH + "/files/{file_id}/sign", dependencies=UPLOAD_SIGN)
async def sign_file_parts(
    batch_id: UUID,
    file_id: UUID,
    body: m.SignPartsRequest,
    key: Key,
    service: Service,
) -> m.SignedParts:
    del key
    return await service.sign_parts(batch_id, file_id, body)


@router.post(BATCH + "/files/{file_id}/complete", status_code=202, dependencies=UPLOAD_SIGN)
async def complete_batch_file(
    batch_id: UUID,
    file_id: UUID,
    body: m.CompleteFileRequest,
    key: Key,
    service: Service,
) -> m.FileAccepted:
    return await service.complete_file(batch_id, file_id, body, key)


@router.post(BATCH + "/preflight", status_code=202, dependencies=UPLOAD_WRITE)
async def preflight_batch(
    batch_id: UUID, body: m.PreflightRequest, key: Key, service: Service
) -> m.PreflightAccepted:
    return await service.preflight(batch_id, body, key)


@router.post(BATCH + "/analyze", status_code=202, dependencies=ANALYZE)
async def analyze_batch(
    batch_id: UUID, body: m.AnalyzeRequest, key: Key, service: Service
) -> m.AnalyzeAccepted:
    return await service.analyze(batch_id, body, key)


@router.get(BATCH + "/steps", dependencies=READ)
async def list_batch_steps(
    batch_id: UUID, query: Annotated[m.BatchStepQuery, Query()], service: Service
) -> Page[m.BatchStep]:
    return await service.list_steps(batch_id, query)


@router.get(BATCH + "/artifacts", dependencies=READ)
async def list_batch_artifacts(
    batch_id: UUID, query: Annotated[m.BatchArtifactQuery, Query()], service: Service
) -> Page[m.BatchArtifact]:
    return await service.list_artifacts(batch_id, query)


@router.post(BATCH + "/steps/{step_id}/retry", status_code=202, dependencies=ANALYZE)
async def retry_batch_step(
    batch_id: UUID,
    step_id: UUID,
    body: m.StepRetryRequest,
    key: Key,
    service: Service,
) -> m.StepAccepted:
    return await service.retry_step(batch_id, step_id, body, key)


@router.post(BATCH + "/resume", status_code=202, dependencies=ANALYZE)
async def resume_batch(
    batch_id: UUID, body: m.BatchResumeRequest, key: Key, service: Service
) -> m.BatchActionReceipt:
    return await service.resume(batch_id, body, key)


@router.post(BATCH + "/cancel", status_code=202, dependencies=UPLOAD_WRITE)
async def cancel_batch(
    batch_id: UUID, body: m.BatchCancelRequest, key: Key, service: Service
) -> m.BatchActionReceipt:
    return await service.cancel(batch_id, body, key)


@router.get(BATCH + "/proposals", dependencies=READ)
async def list_batch_proposals(
    batch_id: UUID, query: Annotated[m.BatchProposalQuery, Query()], service: Service
) -> Page[m.BatchProposal]:
    return await service.list_proposals(batch_id, query)


@router.post(
    BATCH + "/proposals/{proposal_id}/review",
    dependencies=REVIEW,
    response_model=m.ProposalReviewed,
)
async def review_batch_proposal(
    batch_id: UUID,
    proposal_id: UUID,
    body: m.ProposalReviewRequest,
    key: Key,
    service: Service,
) -> JSONResponse:
    return (await service.review_proposal(batch_id, proposal_id, body, key)).response()
