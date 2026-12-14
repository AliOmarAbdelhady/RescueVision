"""Register or release a device belonging to the current staff user."""

from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends
from fastapi.responses import JSONResponse

from rescuevision_api.core.idempotency import idempotency_key
from rescuevision_api.core.ratelimit import LimitedRoute, limited
from rescuevision_api.identity.device_models import DeviceInput, DeviceReceipt
from rescuevision_api.identity.router.admin import CurrentUser, Services
from rescuevision_api.identity.service import devices

router = APIRouter(tags=["devices"], route_class=LimitedRoute)


@router.post(
    "/me/devices",
    status_code=201,
    responses={200: {"model": DeviceReceipt}},
    response_model=DeviceReceipt,
    dependencies=limited("write"),
)
async def register_device(
    body: DeviceInput,
    actor: CurrentUser,
    services: Services,
    key: Annotated[str, Depends(idempotency_key)],
) -> JSONResponse:
    return (await devices.register(services, actor, body, key)).response()


@router.delete("/me/devices/{device_id}", dependencies=limited("write"))
async def remove_device(device_id: UUID, actor: CurrentUser, services: Services) -> DeviceReceipt:
    return await devices.remove(services, actor, device_id)
