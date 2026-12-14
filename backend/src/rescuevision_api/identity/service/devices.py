"""Staff device ownership and replay."""

from uuid import UUID

from rescuevision_api.core.auth import AuthServices, Principal
from rescuevision_api.core.errors import ConflictError, NotFoundError
from rescuevision_api.core.idempotency import Answer, claim, run_once
from rescuevision_api.identity.device_models import DeviceInput, DeviceReceipt
from rescuevision_api.identity.repository import devices


async def register(services: AuthServices, actor: Principal, body: DeviceInput, key: str) -> Answer:
    request = claim("devices.register", key, body=body)
    async with services.db.as_user(actor.user_id) as session:

        async def effect() -> tuple[int, DeviceReceipt]:
            result = await devices.register(session, body)
            if result is None:
                raise ConflictError("device_unavailable")
            device, created = result
            return (201 if created else 200), DeviceReceipt(device_id=device)

        return await run_once(session, request, effect)


async def remove(services: AuthServices, actor: Principal, device: UUID) -> DeviceReceipt:
    async with services.db.as_user(actor.user_id) as session:
        if not await devices.remove(session, device):
            raise NotFoundError("device_not_found")
    return DeviceReceipt(device_id=device)
