"""Route planning under the authenticated staff session."""

from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Query, Request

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
from rescuevision_api.routing import schemas as m
from rescuevision_api.routing.service import Operations

router = APIRouter(tags=["routing"], route_class=LimitedRoute)


def _operations(
    request: Request,
    services: Annotated[AuthServices, Depends(auth_services)],
    actor: Annotated[Principal, Depends(current_principal)],
    codec: Annotated[CursorCodec, Depends(cursor_codec)],
) -> Operations:
    return Operations(services, actor, UUID(getattr(request.state, CORRELATION_STATE_KEY)), codec)


Ops = Annotated[Operations, Depends(_operations)]
READ = [*limited("read"), Depends(require("incident.view"))]
PLAN = [*limited("write"), Depends(require("route.plan"))]
ROOT = "/incidents/{incident_id}/routes"


@router.post(ROOT + "/plan", dependencies=PLAN)
async def plan_route(incident_id: UUID, body: m.Request, ops: Ops) -> m.Plan:
    return await ops.plan(incident_id, body)


@router.post(ROOT, dependencies=PLAN, status_code=201)
async def save_route(incident_id: UUID, body: m.Save, ops: Ops) -> m.Detail:
    return await ops.save(incident_id, body)


@router.get(ROOT, dependencies=READ)
async def list_routes(
    incident_id: UUID, query: Annotated[m.RouteQuery, Query()], ops: Ops
) -> Page[m.Summary]:
    return await ops.list_routes(incident_id, query)


@router.get(ROOT + "/{route_id}", dependencies=READ)
async def get_route(incident_id: UUID, route_id: UUID, ops: Ops) -> m.Detail:
    return await ops.detail(incident_id, route_id)


@router.get("/me/missions/{mission_id}/route", dependencies=READ)
async def assigned_route(mission_id: UUID, ops: Ops) -> m.Detail:
    return await ops.mine(mission_id)
