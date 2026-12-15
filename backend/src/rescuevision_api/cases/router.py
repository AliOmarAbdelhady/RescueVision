"""Detection and track views under the authenticated staff session."""

from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Path, Query, Request

from rescuevision_api.cases import schemas as m
from rescuevision_api.cases.service import Operations
from rescuevision_api.core.auth import (
    AuthServices,
    Principal,
    auth_services,
    current_principal,
    require,
)
from rescuevision_api.core.errors import CORRELATION_STATE_KEY
from rescuevision_api.core.pagination import CursorCodec, Page, cursor_codec
from rescuevision_api.core.ratelimit import LimitedRoute, limited

router = APIRouter(tags=["cases"], route_class=LimitedRoute)


def _operations(
    request: Request,
    services: Annotated[AuthServices, Depends(auth_services)],
    actor: Annotated[Principal, Depends(current_principal)],
    codec: Annotated[CursorCodec, Depends(cursor_codec)],
) -> Operations:
    return Operations(services, actor, UUID(getattr(request.state, CORRELATION_STATE_KEY)), codec)


Ops = Annotated[Operations, Depends(_operations)]
READ = [*limited("read"), Depends(require("incident.view"))]
DETECTIONS = "/incidents/{incident_id}/detections"
TRACKS = "/incidents/{incident_id}/tracks"
VERIFY = [*limited("write"), Depends(require("case.verify"))]
DetectionId = Annotated[int, Path(gt=0, le=9223372036854775807)]


@router.get(DETECTIONS, dependencies=READ)
async def list_detections(
    incident_id: UUID, query: Annotated[m.DetectionQuery, Query()], ops: Ops
) -> Page[m.Detection]:
    return await ops.detections(incident_id, query)


@router.get(DETECTIONS + "/{detection_id}", dependencies=READ)
async def get_detection(incident_id: UUID, detection_id: DetectionId, ops: Ops) -> m.Detail:
    return await ops.detection(incident_id, detection_id)


@router.post(DETECTIONS + "/{detection_id}/review", dependencies=VERIFY, status_code=403)
async def review_detection(
    incident_id: UUID, detection_id: DetectionId, body: m.Review, ops: Ops
) -> None:
    await ops.review(incident_id, detection_id, body)


@router.get(TRACKS, dependencies=READ)
async def list_tracks(
    incident_id: UUID, query: Annotated[m.TrackQuery, Query()], ops: Ops
) -> Page[m.Track]:
    return await ops.tracks(incident_id, query)


@router.get(TRACKS + "/{track_id}", dependencies=READ)
async def get_track(incident_id: UUID, track_id: UUID, ops: Ops) -> m.TrackDetail:
    return await ops.track(incident_id, track_id)
