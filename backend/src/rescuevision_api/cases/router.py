"""Detection and track views under the authenticated staff session."""

from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Path, Query, Request
from fastapi.responses import JSONResponse

from rescuevision_api.cases import schemas as m
from rescuevision_api.cases.service import Operations, Target
from rescuevision_api.core.auth import (
    AuthServices,
    Principal,
    RequirePermission,
    auth_services,
    current_principal,
    require,
)
from rescuevision_api.core.errors import CORRELATION_STATE_KEY
from rescuevision_api.core.idempotency import idempotency_key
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
async def get_detection(
    incident_id: UUID, detection_id: DetectionId, ops: Ops
) -> m.DetectionDetail:
    return await ops.detection(incident_id, detection_id)


@router.post(DETECTIONS + "/{detection_id}/review", dependencies=VERIFY)
async def review_detection(
    incident_id: UUID, detection_id: DetectionId, body: m.DetectionReview, ops: Ops
) -> m.DetectionDetail:
    return await ops.review(incident_id, detection_id, body)


@router.get(TRACKS, dependencies=READ)
async def list_tracks(
    incident_id: UUID, query: Annotated[m.TrackQuery, Query()], ops: Ops
) -> Page[m.Track]:
    return await ops.tracks(incident_id, query)


@router.get(TRACKS + "/{track_id}", dependencies=READ)
async def get_track(incident_id: UUID, track_id: UUID, ops: Ops) -> m.TrackDetail:
    return await ops.track(incident_id, track_id)


CASES = "/incidents/{incident_id}/cases"
ITEM = CASES + "/{case_id}"
EDIT = [*limited("write"), Depends(RequirePermission("case.verify", "case.update"))]
MANAGE = [*limited("admin"), Depends(require("team.manage"))]
Key = Annotated[str, Depends(idempotency_key)]


@router.post(TRACKS + "/{track_id}/convert-to-case", dependencies=VERIFY, status_code=201)
async def convert_track(
    incident_id: UUID, track_id: UUID, body: m.Convert, ops: Ops
) -> m.CaseReceipt:
    return await ops.convert(incident_id, track_id, body)


@router.get(CASES, dependencies=READ)
async def list_cases(
    incident_id: UUID, query: Annotated[m.CaseQuery, Query()], ops: Ops
) -> Page[m.Case]:
    return await ops.cases(incident_id, query)


@router.get("/me/cases", dependencies=READ)
async def my_cases(query: Annotated[m.Mine, Query()], ops: Ops) -> Page[m.Case]:
    return await ops.cases(None, query)


@router.post(
    CASES,
    dependencies=[*limited("write"), Depends(require("hazard.report"))],
    status_code=201,
    response_model=m.CaseReceipt,
)
async def report_case(incident_id: UUID, body: m.CaseReport, key: Key, ops: Ops) -> JSONResponse:
    return (await ops.report(incident_id, body, key)).response()


@router.get(ITEM, dependencies=READ)
async def get_case(incident_id: UUID, case_id: UUID, ops: Ops) -> m.Case:
    return await ops.detail(Target(incident_id, case_id))


@router.patch(ITEM, dependencies=EDIT, response_model=m.CaseReceipt)
async def edit_case(
    incident_id: UUID, case_id: UUID, body: m.Patch, key: Key, ops: Ops
) -> JSONResponse:
    return (await ops.change(Target(incident_id, case_id), body, key)).response()


@router.post(ITEM + "/verify", dependencies=VERIFY)
async def verify_case(
    incident_id: UUID, case_id: UUID, body: m.CaseVerify, ops: Ops
) -> m.CaseReceipt:
    return await ops.decide(Target(incident_id, case_id), body)


@router.post(ITEM + "/assign", dependencies=VERIFY)
async def assign_case(
    incident_id: UUID, case_id: UUID, body: m.CaseAssign, ops: Ops
) -> m.CaseReceipt:
    return await ops.decide(Target(incident_id, case_id), body)


@router.post(
    ITEM + "/triage",
    dependencies=[*limited("write"), Depends(require("case.triage"))],
    response_model=m.CaseReceipt,
)
async def triage_case(
    incident_id: UUID, case_id: UUID, body: m.SetTriage, key: Key, ops: Ops
) -> JSONResponse:
    return (await ops.change(Target(incident_id, case_id), body, key)).response()


@router.post(ITEM + "/status", dependencies=EDIT, response_model=m.CaseReceipt)
async def progress_case(
    incident_id: UUID, case_id: UUID, body: m.Progress, key: Key, ops: Ops
) -> JSONResponse:
    return (await ops.change(Target(incident_id, case_id), body, key)).response()


@router.get(ITEM + "/events", dependencies=READ)
async def case_history(
    incident_id: UUID, case_id: UUID, query: Annotated[m.EventQuery, Query()], ops: Ops
) -> Page[m.Event]:
    return await ops.history(Target(incident_id, case_id), query)


@router.post(
    ITEM + "/events",
    dependencies=[*limited("write"), Depends(require("incident.view"))],
    response_model=m.CaseReceipt,
    status_code=201,
)
async def record_event(
    incident_id: UUID, case_id: UUID, body: m.EventInput, key: Key, ops: Ops
) -> JSONResponse:
    return (await ops.change(Target(incident_id, case_id), body, key)).response()


@router.get("/facilities", dependencies=limited("read"))
async def list_facilities(query: Annotated[m.FacilityQuery, Query()], ops: Ops) -> Page[m.Facility]:
    return await ops.facilities(query)


@router.post("/facilities", dependencies=MANAGE, status_code=201)
async def create_facility(body: m.CreateFacility, ops: Ops) -> m.Facility:
    return await ops.save_facility(body)


@router.patch("/facilities/{facility_id}", dependencies=MANAGE)
async def edit_facility(facility_id: UUID, body: m.EditFacility, ops: Ops) -> m.Facility:
    return await ops.save_facility(body, facility_id)
