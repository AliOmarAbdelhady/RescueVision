"""Device registration never echoes the push credential."""

from typing import Annotated, Literal
from uuid import UUID

from pydantic import Field

from rescuevision_api.core.idempotency import StorableAnswer
from rescuevision_api.core.inputs import StrictInput


class DeviceInput(StrictInput):
    platform: Literal["IOS", "ANDROID", "WEB"]
    push_token: Annotated[str, Field(min_length=1, max_length=512, pattern=r"^\S+$", repr=False)]


class DeviceReceipt(StorableAnswer):
    device_id: UUID
