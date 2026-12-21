"""Minimal citizen sign-in and language preference."""

from datetime import datetime
from typing import Annotated, Literal, Self
from uuid import UUID

from pydantic import BaseModel, Field, model_validator

from rescuevision_api.core.idempotency import StorableAnswer
from rescuevision_api.core.inputs import BBoxParam, Point, StrictInput
from rescuevision_api.core.pagination import PageQuery
from rescuevision_api.core.upload_models import Declaration
from rescuevision_api.hazards.schemas import HazardType, Severity
from rescuevision_api.roads.schemas import Condition

E164 = Annotated[str, Field(pattern=r"^\+[1-9][0-9]{6,14}$")]
Language = Literal["ar", "en"]


class Send(StrictInput):
    phone: E164
    preferred_language: Language = "ar"


class Challenge(BaseModel):
    challenge_id: UUID


class CitizenVerify(StrictInput):
    challenge_id: UUID
    phone: E164
    code: Annotated[str, Field(pattern=r"^[0-9]{6}$", repr=False)]


class Session(BaseModel):
    access_token: str = Field(repr=False)
    expires_at: datetime


class CitizenProfile(BaseModel):
    preferred_language: Language
    phone_verified_at: datetime | None


class Preference(StrictInput):
    preferred_language: Language


class LoggedOut(BaseModel):
    revoked: Literal[True] = True


RequestType = Literal["TRAPPED", "INJURED", "MEDICAL", "FIRE", "HAZARD", "MISSING_PERSON", "OTHER"]
Status = Literal["RECEIVED", "VERIFYING", "VERIFIED", "DUPLICATE", "REJECTED", "CONVERTED"]


class Help(StrictInput):
    request_type: RequestType
    location: Point
    location_accuracy_m: Annotated[float, Field(ge=0.01, le=10000)]
    people_count: Annotated[int, Field(ge=1, le=500)] | None = None
    description: Annotated[str, Field(min_length=1, max_length=1000)] | None = None
    media_ids: Annotated[list[UUID], Field(max_length=5)] = Field(default_factory=list)


class HelpReceipt(StorableAnswer):
    request_id: UUID


class Query(PageQuery):
    status: Status | None = None


class HelpRequest(BaseModel):
    id: UUID
    request_type: RequestType
    created_at: datetime
    status: Status
    rejection_reason: str | None


class HelpPhoto(Declaration):
    declared_mime: Literal["image/jpeg", "image/png", "image/webp"]
    size_bytes: Annotated[int, Field(ge=1, le=15 * 1024 * 1024)]


class StaffQuery(Query):
    request_type: RequestType | None = None
    bbox: BBoxParam | None = None


class Intake(HelpRequest):
    location: Point
    location_accuracy_m: float | None
    people_count: int | None
    description: str | None


class IntakeDetail(Intake):
    citizen_id: UUID = Field(description="For the platform admin, if the account is abusive.")
    media_ids: list[UUID]
    candidates: list[UUID]


class Reject(StrictInput):
    reason: Annotated[str, Field(min_length=3, max_length=500, pattern=r"\S")]


class Duplicate(StrictInput):
    duplicate_of_id: UUID


class NewCase(StrictInput):
    outcome: Literal["NEW_CASE"]
    people_count: Annotated[int, Field(ge=1, le=500)] | None = None
    triage: Literal["IMMEDIATE", "DELAYED", "MINOR", "EXPECTANT", "UNTRIAGED"] = "UNTRIAGED"


class LinkCase(StrictInput):
    outcome: Literal["LINK_CASE"]
    existing_case_id: UUID


Depth = Annotated[int, Field(ge=0, le=2000)]


class AsHazard(StrictInput):
    outcome: Literal["HAZARD"]
    hazard_type: HazardType
    severity: Severity
    water_depth_cm: Depth | None = None


class AsRoadObservation(StrictInput):
    outcome: Literal["ROAD_OBSERVATION"]
    segment_id: Annotated[int, Field(gt=0, le=9223372036854775807)]
    road_condition: Condition
    water_depth_cm: Depth | None = None

    @model_validator(mode="after")
    def depth(self) -> Self:
        if self.road_condition == "FLOODED" and self.water_depth_cm is None:
            msg = "Flooded roads require a water depth"
            raise ValueError(msg)
        return self


class Decision(BaseModel):
    request_id: UUID
    status: Status
    case_id: UUID | None = None
    hazard_id: UUID | None = None
    observation_id: int | None = None


class UnmatchedQuery(PageQuery):
    request_type: RequestType | None = None


class Unmatched(Intake):
    citizen_id: UUID


class AssignIncident(StrictInput):
    action: Literal["ASSIGN_INCIDENT"]
    incident_id: UUID


class RejectUnmatched(StrictInput):
    action: Literal["REJECT"]
    reason: Annotated[str, Field(min_length=3, max_length=500, pattern=r"\S")]


class Triaged(BaseModel):
    request_id: UUID
    status: Status
    incident_id: UUID | None


class Standing(BaseModel):
    """Whether a citizen account may send requests."""

    citizen_id: UUID
    is_blocked: bool
    blocked_at: datetime | None


class MediaDownload(BaseModel):
    url: str = Field(repr=False)
    expires_in: int


class Unblock(StrictInput):
    reason: Annotated[str, Field(min_length=3, max_length=500, pattern=r"\S")] | None = None
