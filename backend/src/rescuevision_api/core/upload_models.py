"""Upload declarations and the replay-safe portion of a receipt."""

from datetime import datetime
from typing import Annotated, Literal, Self
from uuid import UUID

from pydantic import BaseModel, Field, model_validator

from rescuevision_api.core.idempotency import StorableAnswer
from rescuevision_api.core.inputs import StrictInput

MIB = 1024 * 1024
PART_SIZE = 8 * MIB
MULTIPART_THRESHOLD = 100 * MIB
type PhotoPurpose = Literal["CASE_PHOTO", "SOS_PHOTO", "HAZARD_PHOTO"]


class Declaration(StrictInput):
    size_bytes: Annotated[int, Field(ge=1, le=2048 * MIB)]
    multipart: bool = False
    client_sha256: Annotated[str, Field(pattern=r"^[a-f0-9]{64}$")] | None = None


class Photo(Declaration):
    purpose: PhotoPurpose
    incident_id: UUID
    declared_mime: Literal["image/jpeg", "image/png", "image/webp"]
    size_bytes: Annotated[int, Field(ge=1, le=15 * MIB)]


class Capture(Declaration):
    declared_mime: Literal["image/jpeg", "image/tiff", "image/png"]
    size_bytes: Annotated[int, Field(ge=1, le=500 * MIB)]
    media_kind: Literal["PHOTO", "VIDEO_FRAME"]
    frame_index: Annotated[int, Field(ge=0, le=2147483647)] | None = None
    spectral_band: Literal["RGB", "THERMAL"]

    @model_validator(mode="after")
    def validate_frame(self) -> Self:
        if (self.frame_index is not None) != (self.media_kind == "VIDEO_FRAME"):
            msg = "Provide a frame index only for video frames"
            raise ValueError(msg)
        return self


class Import(Declaration):
    purpose: Literal["RASTER_PRODUCT", "BASE_MAP_IMPORT"]
    declared_mime: Literal["image/tiff", "application/geo+json", "application/zip"]

    @model_validator(mode="after")
    def validate_type(self) -> Self:
        if (self.purpose == "RASTER_PRODUCT") != (
            self.declared_mime in {"image/tiff", "application/zip"}
        ):
            msg = "Raster products require GeoTIFF or a tile archive and base maps require GeoJSON"
            raise ValueError(msg)
        return self


class Part(StrictInput):
    part_number: Annotated[int, Field(ge=1, le=256)]
    etag: Annotated[str, Field(pattern=r'^"?[a-fA-F0-9]{32}"?$')]


class Complete(StrictInput):
    multipart_etags: Annotated[list[Part], Field(min_length=1, max_length=256)] | None = None


class Receipt(StorableAnswer):
    intent_id: UUID


class Upload(BaseModel):
    intent_id: UUID
    expires_at: datetime
    put_urls: list[str]
    part_size: int | None


class Accepted(BaseModel):
    intent_id: UUID
    status_url: str


class Status(BaseModel):
    intent_id: UUID
    status: Literal["PENDING", "UPLOADED", "VERIFYING", "ACCEPTED", "REJECTED", "EXPIRED"]
    result_id: UUID | None
    reject_code: str | None
    expires_at: datetime


class CitizenIntent(Status):
    purpose: str
    quarantine_key: str
    declared_mime: str
    declared_size: int
    s3_upload_id: str | None
    remaining: int


class Intent(CitizenIntent):
    incident_id: UUID
    session_id: UUID | None
