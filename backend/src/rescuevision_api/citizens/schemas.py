"""Minimal citizen sign-in and language preference."""

from datetime import datetime
from typing import Annotated, Literal
from uuid import UUID

from pydantic import BaseModel, Field

from rescuevision_api.core.idempotency import StorableAnswer
from rescuevision_api.core.inputs import BBoxParam, Point, StrictInput
from rescuevision_api.core.pagination import PageQuery
from rescuevision_api.core.upload_models import Declaration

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


class OtherTarget(StrictInput):
    outcome: Literal["HAZARD", "ROAD_OBSERVATION"]
    hazard_type: Annotated[str, Field(max_length=40)] | None = None
    severity: Annotated[int, Field(ge=1, le=5)] | None = None
    segment_id: Annotated[int, Field(gt=0, le=9223372036854775807)] | None = None
    road_condition: Annotated[str, Field(max_length=40)] | None = None
    water_depth_cm: Annotated[int, Field(ge=0, le=2000)] | None = None


class Decision(BaseModel):
    request_id: UUID
    status: Status
    case_id: UUID | None = None


class Triage(StrictInput):
    action: Literal["ASSIGN_INCIDENT", "REJECT"]
    incident_id: UUID | None = None
    reason: Annotated[str, Field(min_length=3, max_length=500)] | None = None


class MediaDownload(BaseModel):
    url: str = Field(repr=False)
    expires_in: int


class Unblock(StrictInput):
    reason: Annotated[str, Field(min_length=3, max_length=500, pattern=r"\S")] | None = None
