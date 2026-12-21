"""Bounded GPS and SOS requests and responses."""

from datetime import datetime, timedelta
from typing import Annotated, Literal, Self
from uuid import UUID

from pydantic import AwareDatetime, BaseModel, Field, field_validator, model_validator

from rescuevision_api.core.idempotency import StorableAnswer
from rescuevision_api.core.inputs import BBox, LongText, Point, StrictInput
from rescuevision_api.core.pagination import PageQuery

Accuracy = Annotated[float, Field(ge=0.01, le=10000, allow_inf_nan=False)]
Message = Annotated[LongText, Field(max_length=500)]
AgencyType = Literal["GOVERNMENT", "POLICE", "EMS", "FIRE"]
State = Literal["TRIGGERED", "ACKNOWLEDGED", "RESOLVED"]


class Fix(StrictInput):
    geom: Point
    recorded_at: AwareDatetime
    accuracy_m: Accuracy
    speed_mps: Annotated[float, Field(ge=0, le=9999.99)] | None = None
    heading_deg: Annotated[float, Field(ge=0, le=359.99)] | None = None
    battery_pct: Annotated[int, Field(ge=0, le=100)] | None = None
    mission_id: UUID | None = None


class Batch(StrictInput):
    positions: Annotated[list[Fix], Field(min_length=1, max_length=50)]


class Accepted(StorableAnswer):
    accepted: int


class LatestQuery(PageQuery):
    bbox: Annotated[str, Field(max_length=100)] | None = None
    mission_id: UUID | None = None
    stale_only: bool = False

    @field_validator("bbox")
    @classmethod
    def validate_box(cls, value: str | None) -> str | None:
        if value is not None:
            BBox.parse(value)
        return value


class HistoryQuery(PageQuery):
    user_id: UUID | None = None
    mission_id: UUID | None = None
    start: AwareDatetime = Field(alias="from")
    to: AwareDatetime

    @model_validator(mode="after")
    def bounded(self) -> Self:
        if not timedelta() < self.to - self.start <= timedelta(days=1):
            msg = "Choose a positive time window of at most 24 hours"
            raise ValueError(msg)
        return self


class Latest(BaseModel):
    user_id: UUID
    mission_id: UUID | None
    geom: Point
    accuracy_m: float
    recorded_at: datetime
    age_seconds: int
    is_stale: bool
    full_name: str | None = None
    agency_type: AgencyType | None = None
    team_name: str | None = None
    call_sign: str | None = None


class Sample(Fix):
    id: int
    user_id: UUID


class RaiseAlert(StrictInput):
    media_id: UUID | None = None
    location: Point
    location_error_m: Accuracy
    message: Message | None = None


class Resolution(StrictInput):
    note: Message | None = None


class AlertQuery(PageQuery):
    status: State | None = None


class Receipt(StorableAnswer):
    sos_id: UUID
    status: State


class Alert(BaseModel):
    media_id: UUID | None
    id: UUID
    user_id: UUID
    location: Point
    location_error_m: float | None
    message: str | None
    status: State
    triggered_at: datetime
    acknowledged_at: datetime | None
    acknowledged_by: UUID | None
    resolved_at: datetime | None
    resolution_note: str | None
