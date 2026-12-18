"""Bulk imagery ingest routes (docs/ingest-plan/06-api-and-events.md, step 09)."""

from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Query, Request

from rescuevision_api.core.auth import Principal, current_principal, require
from rescuevision_api.core.idempotency import idempotency_key
from rescuevision_api.core.pagination import Page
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
) -> Batches:
    return Batches(request.app.state.db, actor, incident_id)


Service = Annotated[Batches, Depends(_batches)]


@router.get(BASE, dependencies=READ)
async def list_ingest_batches(
    query: Annotated[m.BatchQuery, Query()], service: Service
) -> Page[m.BatchSummary]:
    del query
    await service.refuse_read()


@router.post(BASE, status_code=201, dependencies=UPLOAD_WRITE)
async def create_ingest_batch(body: m.BatchCreate, key: Key, service: Service) -> m.BatchSummary:
    del body, key
    await service.refuse_write()


@router.get(BATCH, dependencies=READ)
async def get_ingest_batch(batch_id: UUID, service: Service) -> m.BatchSummary:
    del batch_id
    await service.refuse_read()


@router.patch(BATCH, dependencies=UPLOAD_WRITE)
async def update_ingest_batch(
    batch_id: UUID, body: m.BatchEdit, key: Key, service: Service
) -> m.BatchSummary:
    del batch_id, body, key
    await service.refuse_write()


@router.post(BATCH + "/files", status_code=201, dependencies=UPLOAD_SIGN)
async def add_batch_files(
    batch_id: UUID, body: m.BatchFilesAdd, key: Key, service: Service
) -> m.BatchFilesReceipt:
    del batch_id, body, key
    await service.refuse_write()


@router.get(BATCH + "/files", dependencies=READ)
async def list_batch_files(
    batch_id: UUID, query: Annotated[m.BatchFileQuery, Query()], service: Service
) -> Page[m.BatchFile]:
    del batch_id, query
    await service.refuse_read()


@router.patch(BATCH + "/files/{file_id}", dependencies=UPLOAD_WRITE)
async def correct_batch_file(
    batch_id: UUID,
    file_id: UUID,
    body: m.BatchFileCorrection,
    key: Key,
    service: Service,
) -> m.BatchFile:
    del batch_id, file_id, body, key
    await service.refuse_write()


@router.get(BATCH + "/files/{file_id}/parts", dependencies=UPLOAD_READ)
async def list_file_parts(batch_id: UUID, file_id: UUID, service: Service) -> m.FileParts:
    del batch_id, file_id
    await service.refuse_read()


@router.post(BATCH + "/files/{file_id}/sign", dependencies=UPLOAD_SIGN)
async def sign_file_parts(
    batch_id: UUID,
    file_id: UUID,
    body: m.SignPartsRequest,
    key: Key,
    service: Service,
) -> m.SignedParts:
    del batch_id, file_id, body, key
    await service.refuse_write()


@router.post(BATCH + "/files/{file_id}/complete", status_code=202, dependencies=UPLOAD_SIGN)
async def complete_batch_file(
    batch_id: UUID,
    file_id: UUID,
    body: m.CompleteFileRequest,
    key: Key,
    service: Service,
) -> m.FileAccepted:
    del batch_id, file_id, body, key
    await service.refuse_write()


@router.post(BATCH + "/preflight", status_code=202, dependencies=UPLOAD_WRITE)
async def preflight_batch(
    batch_id: UUID, body: m.PreflightRequest, key: Key, service: Service
) -> m.PreflightAccepted:
    del batch_id, body, key
    await service.refuse_write()


@router.post(BATCH + "/analyze", status_code=202, dependencies=ANALYZE)
async def analyze_batch(
    batch_id: UUID, body: m.AnalyzeRequest, key: Key, service: Service
) -> m.AnalyzeAccepted:
    del batch_id, body, key
    await service.refuse_write()


@router.get(BATCH + "/steps", dependencies=READ)
async def list_batch_steps(
    batch_id: UUID, query: Annotated[m.BatchStepQuery, Query()], service: Service
) -> Page[m.BatchStep]:
    del batch_id, query
    await service.refuse_read()


@router.get(BATCH + "/artifacts", dependencies=READ)
async def list_batch_artifacts(
    batch_id: UUID, query: Annotated[m.BatchArtifactQuery, Query()], service: Service
) -> Page[m.BatchArtifact]:
    del batch_id, query
    await service.refuse_read()


@router.post(BATCH + "/steps/{step_id}/retry", status_code=202, dependencies=ANALYZE)
async def retry_batch_step(
    batch_id: UUID,
    step_id: UUID,
    body: m.StepRetryRequest,
    key: Key,
    service: Service,
) -> m.StepAccepted:
    del batch_id, step_id, body, key
    await service.refuse_write()


@router.post(BATCH + "/resume", status_code=202, dependencies=ANALYZE)
async def resume_batch(
    batch_id: UUID, body: m.BatchResumeRequest, key: Key, service: Service
) -> m.BatchActionReceipt:
    del batch_id, body, key
    await service.refuse_write()


@router.post(BATCH + "/cancel", status_code=202, dependencies=UPLOAD_WRITE)
async def cancel_batch(
    batch_id: UUID, body: m.BatchCancelRequest, key: Key, service: Service
) -> m.BatchActionReceipt:
    del batch_id, body, key
    await service.refuse_write()


@router.post(BATCH + "/proposals/{proposal_id}/review", dependencies=REVIEW)
async def review_batch_proposal(
    batch_id: UUID,
    proposal_id: UUID,
    body: m.ProposalReviewRequest,
    key: Key,
    service: Service,
) -> m.ProposalReviewed:
    del batch_id, proposal_id, body, key
    await service.refuse_write()
