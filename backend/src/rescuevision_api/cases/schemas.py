"""Human-visible detection provenance and bounded track reads."""

from datetime import datetime
from typing import Annotated, Literal
from uuid import UUID

from pydantic import BaseModel, Field

from rescuevision_api.core.idempotency import StorableAnswer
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


class DetectionDetail(Detection):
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


class DetectionReview(StrictInput):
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


Status = Literal[
    "DETECTED",
    "VERIFIED",
    "ASSIGNED",
    "EN_ROUTE",
    "ON_SCENE",
    "RESCUED",
    "TRANSPORTED",
    "DECEASED",
    "FALSE_ALARM",
]
Triage = Literal["IMMEDIATE", "DELAYED", "MINOR", "EXPECTANT"]
Source = Literal["AI_DETECTION", "CITIZEN_REQUEST", "RESPONDER_REPORT"]
FacilityType = Literal["HOSPITAL", "FIELD_HOSPITAL", "SHELTER", "FIRE_STATION", "POLICE_STATION"]
EventType = Literal["STATUS", "TRIAGE", "NOTE", "PHOTO", "LOCATION"]
People = Annotated[int, Field(ge=1, le=500)]
Accuracy = Annotated[float, Field(gt=0, le=10000)]
Capacity = Annotated[int, Field(ge=0, le=10000000)]
Name = Annotated[str, Field(min_length=1, max_length=160, pattern=r"\S")]
Note = Annotated[str, Field(min_length=1, max_length=1000, pattern=r"\S")]


class CaseQuery(PageQuery):
    bbox: BBoxParam | None = None
    status: Status | None = None
    triage: Triage | Literal["UNTRIAGED"] | None = None
    source: Source | None = None
    assigned_mission_id: UUID | None = None
    open_only: bool = False


class Mine(PageQuery):
    incident_id: UUID | None = None
    status: Status | None = None


class Case(BaseModel):
    id: UUID
    incident_id: UUID
    code: str
    source: Source
    track_id: UUID | None
    citizen_request_id: UUID | None
    reported_by: UUID | None
    location: Point
    location_error_m: float | None
    people_count: int
    building_id: UUID | None
    assigned_mission_id: UUID | None
    transported_to_facility_id: UUID | None
    triage: Triage | Literal["UNTRIAGED"]
    triage_colour: str
    status: Status
    verified_by: UUID | None
    verified_at: datetime | None
    closed_at: datetime | None
    created_at: datetime
    inside_danger_zone: bool
    last_seen_at: datetime | None
    is_outdated: bool


class Convert(StrictInput):
    people_count: People = 1
    building_id: UUID | None = None
    triage: Triage | None = None
    force_create: bool = False


class CaseReport(StrictInput):
    people_count: People
    location: Point
    location_error_m: Accuracy
    triage: Triage | None = None
    building_id: UUID | None = None
    note: Note | None = None


class Patch(StrictInput):
    people_count: People | None = None
    location: Point | None = None
    location_error_m: Accuracy | None = None
    building_id: UUID | None = None
    transported_to_facility_id: UUID | None = None


class CaseVerify(StrictInput):
    note: Annotated[str, Field(max_length=500)] | None = None


class CaseAssign(StrictInput):
    mission_id: UUID


class SetTriage(StrictInput):
    people_count: People | None = None
    triage: Triage
    note: Note | None = None


class Progress(StrictInput):
    status: Literal["EN_ROUTE", "ON_SCENE", "RESCUED", "TRANSPORTED", "DECEASED", "FALSE_ALARM"]
    triage: Triage | None = None
    transported_to_facility_id: UUID | None = None
    note: Note | None = None


class NoteEvent(StrictInput):
    event_type: Literal["NOTE"]
    note: Note


class PhotoEvent(StrictInput):
    event_type: Literal["PHOTO"]
    media_id: UUID
    note: Note | None = None


class LocationEvent(StrictInput):
    event_type: Literal["LOCATION"]
    location: Point
    note: Note | None = None


EventInput = NoteEvent | PhotoEvent | LocationEvent
Change = Patch | CaseVerify | CaseAssign | SetTriage | Progress | EventInput


class CaseReceipt(StorableAnswer):
    case_id: UUID
    event_id: int | None = None


class EventQuery(PageQuery):
    event_type: EventType | None = None


class Event(BaseModel):
    id: int
    event_type: EventType
    from_status: Status | None
    to_status: Status | None
    triage: Triage | Literal["UNTRIAGED"] | None
    note: str | None
    media_id: UUID | None
    actor_id: UUID | None
    created_at: datetime
    location: Point | None


class FacilityQuery(PageQuery):
    facility_type: FacilityType | None = None
    has_capacity: bool | None = None
    near: (
        Annotated[str, Field(max_length=50, pattern=r"^-?\d{1,3}(\.\d+)?,-?\d{1,2}(\.\d+)?$")]
        | None
    ) = None


class CreateFacility(StrictInput):
    name: Name
    facility_type: FacilityType
    geom: Point
    agency_id: UUID | None = None
    capacity_total: Capacity | None = None
    capacity_available: Capacity | None = None


class EditFacility(StrictInput):
    name: Name | None = None
    geom: Point | None = None
    capacity_total: Capacity | None = None
    capacity_available: Capacity | None = None


class Facility(BaseModel):
    id: UUID
    agency_id: UUID | None
    name: str
    facility_type: FacilityType
    geom: Point
    capacity_total: int | None
    capacity_available: int | None
    distance_m: float | None
