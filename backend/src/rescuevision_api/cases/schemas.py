"""Human-visible detection provenance and bounded track reads."""

from datetime import datetime
from typing import Annotated, Literal
from uuid import UUID

from pydantic import BaseModel, Field

from rescuevision_api.core.inputs import BBoxParam, Point, StrictInput
from rescuevision_api.core.pagination import PageQuery

Visibility = Literal["FULL", "PARTIAL", "HEAD_ONLY", "LIMBS_ONLY"]
Posture = Literal["STANDING", "SITTING", "LYING", "UNKNOWN"]
ReviewStatus = Literal["PENDING", "CONFIRMED", "REJECTED"]
Movement = Literal["MOVING", "STATIONARY", "UNKNOWN"]


class DetectionQuery(PageQuery):
    bbox: BBoxParam | None = None
    visibility: Visibility | None = None
    posture: Posture | None = None
    min_confidence: Annotated[float, Field(ge=0, le=1)] = 0
    review_status: ReviewStatus | None = None
    track_id: UUID | None = None
    image_id: UUID | None = None


class Detection(BaseModel):
    id: int
    image_id: UUID
    track_id: UUID | None
    confidence: float
    location: Point
    location_error_m: float
    detected_at: datetime
    visibility: Visibility
    posture: Posture
    review_status: ReviewStatus


class Detail(Detection):
    bbox_x: int
    bbox_y: int
    bbox_w: int
    bbox_h: int
    occlusion_ratio: float | None
    model_name: str
    model_version: str
    reviewed_at: datetime | None
    reviewed_by: UUID | None
    review_note: str | None


class Review(StrictInput):
    decision: Literal["CONFIRMED", "REJECTED"]
    note: Annotated[str, Field(min_length=1, max_length=500)] | None = None


class TrackQuery(PageQuery):
    bbox: BBoxParam | None = None
    movement_state: Movement | None = None
    sort: Literal["priority", "last_seen"] = "last_seen"
    outdated_only: bool = False


class Track(BaseModel):
    id: UUID
    first_seen_at: datetime
    last_seen_at: datetime
    last_position: Point
    last_position_error_m: float | None
    age_seconds: int
    is_outdated: bool
    movement_state: Movement
    detection_count: int
    max_confidence: float | None


class TrackDetail(Track):
    detection_ids: list[int]
    path: list[Point]
    nearby_request_ids: list[UUID]
