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


class Create(Locale):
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


class Summary(BaseModel):
    id: UUID
    incident_id: UUID
    title: str
    report_type: Kind
    status: Status
    created_at: datetime
    pdf_ready: bool


class Report(Summary):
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


class Accepted(BaseModel):
    job_id: UUID
    status_url: str


class Download(BaseModel):
    download_url: str = Field(repr=False)
    expires_in: int = 60
