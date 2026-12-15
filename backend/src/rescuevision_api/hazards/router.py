"""Hazard operations under the authenticated staff session."""

from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Query, Request
from fastapi.responses import JSONResponse

from rescuevision_api.core.auth import (
    AuthServices,
    Principal,
    RequirePermission,
    auth_services,
    current_principal,
    require,
)
from rescuevision_api.core.errors import CORRELATION_STATE_KEY, ForbiddenError
from rescuevision_api.core.idempotency import idempotency_key
from rescuevision_api.core.pagination import CursorCodec, Page, cursor_codec
from rescuevision_api.core.ratelimit import LimitedRoute, limited
from rescuevision_api.hazards import schemas as m
from rescuevision_api.hazards.service import Operations

router = APIRouter(tags=["hazards"], route_class=LimitedRoute)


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
ASSETS = [*limited("write"), Depends(RequirePermission("analysis.run", "alert.resolve"))]
VERIFY = [*limited("write"), Depends(RequirePermission("case.verify", "alert.resolve"))]
HAZARD = "/incidents/{incident_id}/hazards"
ASSET = "/incidents/{incident_id}/infrastructure-assets"


@router.get(HAZARD, dependencies=READ)
async def list_hazards(
    incident_id: UUID, query: Annotated[m.HazardQuery, Query()], ops: Ops
) -> Page[m.Hazard]:
    return await ops.hazards(incident_id, query)


@router.post(HAZARD, dependencies=REPORT, response_model=m.Reported, status_code=201)
async def report_hazard(
    incident_id: UUID, body: m.Report, key: Annotated[str, Depends(idempotency_key)], ops: Ops
) -> JSONResponse:
    return (await ops.report(incident_id, body, key)).response()


@router.get(HAZARD + "/{hazard_id}", dependencies=READ)
async def hazard_detail(incident_id: UUID, hazard_id: UUID, ops: Ops) -> m.Detail:
    return await ops.detail(incident_id, hazard_id)


@router.post(HAZARD + "/{hazard_id}/status", dependencies=VERIFY)
async def change_hazard(incident_id: UUID, hazard_id: UUID, body: m.Change, ops: Ops) -> m.Reported:
    return await ops.change(incident_id, hazard_id, body)


@router.get(ASSET, dependencies=READ)
async def list_assets(
    incident_id: UUID, query: Annotated[m.AssetQuery, Query()], ops: Ops
) -> Page[m.Asset]:
    return await ops.assets(incident_id, query)


@router.post(ASSET, dependencies=ASSETS, status_code=201)
async def create_asset(incident_id: UUID, body: m.AssetCreate, ops: Ops) -> m.Asset:
    return await ops.create(incident_id, body)


@router.patch(ASSET + "/{asset_id}", dependencies=ASSETS)
async def edit_asset(incident_id: UUID, asset_id: UUID, body: m.Edit, ops: Ops) -> m.Asset:
    return await ops.update(incident_id, asset_id, body)


@router.post(ASSET + "/{asset_id}/power-state", dependencies=ASSETS)
async def set_power(incident_id: UUID, asset_id: UUID, body: m.SetPower, ops: Ops) -> m.Asset:
    return await ops.update(incident_id, asset_id, body)


@router.post(
    "/integrations/utility/power-states", dependencies=limited("utility_feed"), status_code=403
)
async def utility_unavailable() -> None:
    raise ForbiddenError("utility_owner_required")
