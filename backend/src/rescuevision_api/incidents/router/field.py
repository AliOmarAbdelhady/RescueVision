"""Responder position and SOS routes (INC-23 through INC-29)."""

from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Query
from fastapi.responses import JSONResponse

from rescuevision_api.core.auth import require
from rescuevision_api.core.idempotency import idempotency_key
from rescuevision_api.core.pagination import Page
from rescuevision_api.core.ratelimit import LimitedRoute, limited
from rescuevision_api.incidents import field_models as m
from rescuevision_api.incidents.router import READ, Ops
from rescuevision_api.incidents.service.field import Field

router = APIRouter(tags=["field"], route_class=LimitedRoute)
POSITIONS = "/incidents/{incident_id}/positions"
SOS = "/incidents/{incident_id}/sos"
SHARE = [*limited("position"), Depends(require("position.share"))]
RAISE = [*limited("sos"), Depends(require("sos.raise"))]
RESPOND = [*limited("sos"), Depends(require("sos.respond"))]
Key = Annotated[str, Depends(idempotency_key)]


@router.post(POSITIONS, status_code=201, dependencies=SHARE, response_model=m.Accepted)
async def submit_positions(incident_id: UUID, body: m.Batch, key: Key, ops: Ops) -> JSONResponse:
    return (await Field(ops, incident_id).submit(body, key)).response()


@router.get(POSITIONS + "/latest", dependencies=READ)
async def latest_positions(
    incident_id: UUID, query: Annotated[m.LatestQuery, Query()], ops: Ops
) -> Page[m.Latest]:
    return await Field(ops, incident_id).latest(query)


@router.get(POSITIONS + "/history", dependencies=READ)
async def position_history(
    incident_id: UUID, query: Annotated[m.HistoryQuery, Query()], ops: Ops
) -> Page[m.Sample]:
    return await Field(ops, incident_id).history(query)


@router.post(SOS, status_code=201, dependencies=RAISE, response_model=m.Receipt)
async def raise_sos(incident_id: UUID, body: m.RaiseAlert, key: Key, ops: Ops) -> JSONResponse:
    return (await Field(ops, incident_id).raise_alert(body, key)).response()


@router.get(SOS, dependencies=READ)
async def list_sos(
    incident_id: UUID, query: Annotated[m.AlertQuery, Query()], ops: Ops
) -> Page[m.Alert]:
    return await Field(ops, incident_id).alerts(query)


@router.post(SOS + "/{sos_id}/acknowledge", dependencies=RESPOND)
async def acknowledge_sos(incident_id: UUID, sos_id: UUID, ops: Ops) -> m.Receipt:
    return await Field(ops, incident_id).respond(sos_id, None)


@router.post(SOS + "/{sos_id}/resolve", dependencies=RESPOND)
async def resolve_sos(incident_id: UUID, sos_id: UUID, body: m.Resolution, ops: Ops) -> m.Receipt:
    return await Field(ops, incident_id).respond(sos_id, body)
