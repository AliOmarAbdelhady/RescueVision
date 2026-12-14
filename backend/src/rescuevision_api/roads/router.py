"""Road operations under the authenticated staff session."""

from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Path, Query, Request
from fastapi.responses import JSONResponse

from rescuevision_api.core.auth import (
    AuthServices,
    Principal,
    auth_services,
    current_principal,
    require,
)
from rescuevision_api.core.errors import CORRELATION_STATE_KEY
from rescuevision_api.core.idempotency import idempotency_key
from rescuevision_api.core.pagination import CursorCodec, Page, PageQuery, cursor_codec
from rescuevision_api.core.ratelimit import LimitedRoute, limited
from rescuevision_api.roads import schemas as m
from rescuevision_api.roads.service import Operations, Roads

router = APIRouter(
    prefix="/incidents/{incident_id}/roads", tags=["roads"], route_class=LimitedRoute
)


def _operations(
    request: Request,
    services: Annotated[AuthServices, Depends(auth_services)],
    actor: Annotated[Principal, Depends(current_principal)],
    codec: Annotated[CursorCodec, Depends(cursor_codec)],
) -> Operations:
    return Operations(services, actor, UUID(getattr(request.state, CORRELATION_STATE_KEY)), codec)


Ops = Annotated[Operations, Depends(_operations)]
READ = [*limited("read"), Depends(require("incident.view"))]
REPORT = [*limited("write"), Depends(require("hazard.report"))]
IMPORT = [*limited("write"), Depends(require("analysis.run"))]
SegmentId = Annotated[int, Path(gt=0, le=9223372036854775807)]
Key = Annotated[str, Depends(idempotency_key)]


@router.get("", dependencies=READ)
async def list_roads(
    incident_id: UUID, query: Annotated[m.RoadQuery, Query()], ops: Ops
) -> Page[m.Segment]:
    return await Roads(ops, incident_id).segments(query)


@router.post("/import", dependencies=IMPORT, status_code=202, response_model=m.Accepted)
async def import_roads(incident_id: UUID, body: m.ImportInput, key: Key, ops: Ops) -> m.Accepted:
    return await Roads(ops, incident_id).enqueue(body, key)


@router.get("/{segment_id}", dependencies=READ)
async def road_detail(incident_id: UUID, segment_id: SegmentId, ops: Ops) -> m.Detail:
    return await Roads(ops, incident_id).detail(segment_id)


@router.get("/{segment_id}/observations", dependencies=READ)
async def road_history(
    incident_id: UUID, segment_id: SegmentId, query: Annotated[PageQuery, Query()], ops: Ops
) -> Page[m.Observation]:
    return await Roads(ops, incident_id).history(segment_id, query)


@router.post(
    "/{segment_id}/observations", dependencies=REPORT, status_code=201, response_model=m.Reported
)
async def report_road(
    incident_id: UUID, segment_id: SegmentId, body: m.ObservationInput, key: Key, ops: Ops
) -> JSONResponse:
    return (await Roads(ops, incident_id).report(segment_id, body, key)).response()
