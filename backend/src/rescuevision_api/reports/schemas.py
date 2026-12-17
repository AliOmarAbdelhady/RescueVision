"""Frozen incident report contracts."""

from datetime import datetime
from typing import Annotated, Literal, Self
from uuid import UUID

from pydantic import AwareDatetime, BaseModel, Field, JsonValue, model_validator

from rescuevision_api.core.idempotency import StorableAnswer
from rescuevision_api.core.inputs import StrictInput
from rescuevision_api.core.pagination import PageQuery

Kind = Literal[
    "SITUATION_REPORT",
    "DAMAGE_AND_COST",
    "CASUALTY_SUMMARY",
    "MISSION_AFTER_ACTION",
    "FULL_INCIDENT",
]
Status = Literal["DRAFT", "PENDING_APPROVAL", "APPROVED", "PUBLISHED"]
Title = Annotated[str, Field(min_length=1, max_length=200, pattern=r"\S")]


class Locale(StrictInput):
    locale: Literal["en", "ar"] = "en"


class ReportCreate(Locale):
    report_type: Kind
    title: Title
    period_from: AwareDatetime | None = None
    period_to: AwareDatetime | None = None
    scope_zone_id: UUID | None = None
    mission_id: UUID | None = None

    @model_validator(mode="after")
    def consistent(self) -> Self:
        if self.period_from and self.period_to and self.period_from > self.period_to:
            msg = "report interval is reversed"
            raise ValueError(msg)
        if (self.report_type == "MISSION_AFTER_ACTION") != (self.mission_id is not None):
            msg = "mission reports require a mission"
            raise ValueError(msg)
        return self


class Query(PageQuery):
    report_type: Kind | None = None
    status: Status | None = None


class ReportSummary(BaseModel):
    id: UUID
    incident_id: UUID
    title: str
    report_type: Kind
    status: Status
    created_at: datetime
    pdf_ready: bool


class ReportDetail(ReportSummary):
    revision: str = Field(pattern=r"^[0-9a-f]{64}$")
    stats_snapshot: dict[str, JsonValue]
    disclaimer: str
    commentary: str | None
    review_note: str | None
    period_from: datetime | None
    period_to: datetime | None
    scope_zone_id: UUID | None
    approved_at: datetime | None
    shares: list[UUID]


class Receipt(StorableAnswer):
    job_id: UUID


class ReportAccepted(BaseModel):
    job_id: UUID
    status_url: str


class ReportDownload(BaseModel):
    download_url: str = Field(repr=False)
    expires_in: int = 60


class ReportEdit(StrictInput):
    title: Title | None = None
    commentary: Annotated[str, Field(max_length=10000)] | None = None

    @model_validator(mode="after")
    def changed(self) -> Self:
        if not self.model_fields_set or ("title" in self.model_fields_set and self.title is None):
            msg = "provide a title or commentary"
            raise ValueError(msg)
        return self


class Return(StrictInput):
    review_note: Annotated[str, Field(min_length=3, max_length=2000, pattern=r"\S")]


class Approval(StrictInput):
    review_note: Annotated[str, Field(max_length=2000)] | None = None


class Share(StrictInput):
    agency_ids: Annotated[list[UUID], Field(min_length=1, max_length=20)]

    @model_validator(mode="after")
    def unique(self) -> Self:
        if len(set(self.agency_ids)) != len(self.agency_ids):
            msg = "each agency must be distinct"
            raise ValueError(msg)
        return self


Action = Literal["edit", "submit", "return", "approve", "publish", "share"]
Payload = ReportEdit | Return | Approval | Share | None


class Similar(StrictInput):
    image_id: UUID | None = None
    building_id: UUID | None = None
    limit: Annotated[int, Field(ge=1, le=20)] = 5

    @model_validator(mode="after")
    def distinct(self) -> Self:
        if (self.image_id is None) == (self.building_id is None):
            msg = "select exactly one source"
            raise ValueError(msg)
        return self


class Match(BaseModel):
    incident_id: UUID
    similarity: float
