"""Typed capture metadata. Raw EXIF and object keys never leave the repository."""

from datetime import datetime
from typing import Annotated, Literal, Self
from uuid import UUID

from pydantic import AwareDatetime, BaseModel, Field, model_validator

from rescuevision_api.core.inputs import Point, StrictInput
from rescuevision_api.core.pagination import PageQuery

Source = Literal["DRONE", "SATELLITE", "SIMULATION", "FIELD_PHONE"]
Phase = Literal["PRE_EVENT", "POST_EVENT"]
Status = Literal["UPLOADING", "PROCESSING", "READY", "FAILED"]
Band = Literal["RGB", "THERMAL"]
Kind = Literal["PHOTO", "VIDEO_FRAME"]


class CaptureIn(StrictInput):
    source_type: Source
    phase: Phase
    provider: Annotated[str, Field(min_length=1, max_length=120, pattern=r"\S")] | None = None
    mission_id: UUID | None = None
    captured_from: AwareDatetime | None = None
    captured_to: AwareDatetime | None = None

    @model_validator(mode="after")
    def ordered(self) -> Self:
        if self.captured_from and self.captured_to and self.captured_from > self.captured_to:
            msg = "capture end precedes start"
            raise ValueError(msg)
        return self


class CaptureQuery(PageQuery):
    phase: Phase | None = None
    source_type: Source | None = None
    status: Status | None = None


class Capture(BaseModel):
    id: UUID
    incident_id: UUID
    mission_id: UUID | None
    source_type: Source
    phase: Phase
    provider: str | None
    captured_from: datetime | None
    captured_to: datetime | None
    status: Status
    created_at: datetime


class Summary(Capture):
    valid: int
    missing_gps: int
    excluded: int
    own_duplicates: int
    raster_count: int


class ImageQuery(PageQuery):
    spectral_band: Band | None = None
    media_kind: Kind | None = None
    needs_geolocation: bool | None = None
    include_excluded: bool = False


class Pose(Point):
    altitude: Annotated[float, Field(ge=-1000, le=100000)]


class Correction(StrictInput):
    camera_position: Pose
    altitude_agl_m: Annotated[float, Field(ge=0, le=99999)] | None = None
    gps_accuracy_m: Annotated[float, Field(ge=0, le=10000)]


class Image(BaseModel):
    id: UUID
    session_id: UUID
    media_kind: Kind
    frame_index: int | None
    width_px: int
    height_px: int
    spectral_band: Band
    captured_at: datetime | None
    camera_position: Pose | None
    altitude_agl_m: float | None
    gps_accuracy_m: float | None
    gimbal_pitch: float | None
    gimbal_yaw: float | None
    gimbal_roll: float | None
    gsd_cm: float | None
    excluded: bool
    excluded_reason: str | None


class ImageDetail(Image):
    download_url: str | None = Field(default=None, repr=False)
