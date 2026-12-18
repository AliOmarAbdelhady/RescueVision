"""Bounded damage, evidence and repair-price contracts."""

from datetime import date, datetime
from decimal import Decimal
from typing import Annotated, Literal, Self
from uuid import UUID

from pydantic import BaseModel, Field, model_validator

from rescuevision_api.core.idempotency import StorableAnswer
from rescuevision_api.core.inputs import BBoxParam, MultiPolygonIn, PolygonRings, StrictInput
from rescuevision_api.core.pagination import PageQuery

Occupancy = Literal[
    "RESIDENTIAL",
    "COMMERCIAL",
    "HOSPITAL",
    "SCHOOL",
    "GOVERNMENT",
    "INDUSTRIAL",
    "RELIGIOUS",
    "UNKNOWN",
]
Construction = Literal["REINFORCED_CONCRETE", "MASONRY", "STEEL", "WOOD", "UNKNOWN"]
Grade = Literal["NO_DAMAGE", "MINOR", "MAJOR", "DESTROYED", "UNCLASSIFIED"]
Decision = Literal["CONFIRMED", "CORRECTED", "REJECTED"]
ReviewStatus = Decision | Literal["PENDING"]
Floors = Annotated[int, Field(strict=True, ge=1, le=200)]
Reason = Annotated[str, Field(min_length=3, max_length=500, pattern=r"\S")]
Title = Annotated[str, Field(min_length=1, max_length=120, pattern=r"\S")]
Description = Annotated[str, Field(min_length=1, max_length=300, pattern=r"\S")]
Rate = Annotated[Decimal, Field(ge=0, max_digits=12, decimal_places=2)]
Ratio = Annotated[Decimal, Field(ge=0, le=1, max_digits=4, decimal_places=3)]


class Polygon(StrictInput):
    type: Literal["Polygon"]
    coordinates: PolygonRings

    @model_validator(mode="after")
    def geometry(self) -> Self:
        MultiPolygonIn(type="MultiPolygon", coordinates=[self.coordinates])
        return self


class BuildingEdit(StrictInput):
    floors: Floors | None = None
    height_m: Annotated[float, Field(gt=0, le=1000)] | None = None
    occupancy: Occupancy | None = None
    construction: Construction | None = None
    est_occupants: Annotated[int, Field(strict=True, ge=0, le=1000000)] | None = None
    address: Description | None = None


class BuildingCreate(BuildingEdit):
    footprint: Polygon


class Building(BaseModel):
    id: UUID
    incident_id: UUID
    footprint: Polygon
    area_m2: float
    floors: int | None
    height_m: float | None
    occupancy: Occupancy
    construction: Construction
    est_occupants: int | None
    address: str | None
    source: str
    created_at: datetime
    assessment_id: UUID | None
    damage_grade: Grade | None
    review_status: ReviewStatus | None


class Query(PageQuery):
    occupancy: Occupancy | None = None
    damage_grade: Grade | None = None
    review_status: ReviewStatus | None = None
    bbox: BBoxParam | None = None
    zone_id: UUID | None = None


class BuildingImport(StrictInput):
    source: Literal["OSM", "OVERTURE"]
    intent_id: UUID


class Receipt(StorableAnswer):
    job_id: UUID


class BuildingAccepted(BaseModel):
    job_id: UUID
    status_url: str


class BuildingImage(BaseModel):
    image_id: UUID
    session_id: UUID
    phase: Literal["PRE_EVENT", "POST_EVENT"]
    captured_at: datetime | None


class Assessment(BaseModel):
    id: UUID
    building_id: UUID
    method: str
    damage_grade: Grade
    review_status: ReviewStatus
    review_note: str | None
    reviewed_by: UUID | None
    reviewed_at: datetime | None
    inference_run_id: UUID | None
    assessed_by: UUID | None
    is_current: bool
    created_at: datetime


class AssessmentReview(StrictInput):
    decision: Decision
    reason: Reason | None = None
    damage_grade: Grade | None = None
    cost_profile_id: UUID | None = None

    @model_validator(mode="after")
    def consistent(self) -> Self:
        if self.decision != "CONFIRMED" and (not self.reason or len(self.reason.strip()) < 3):
            msg = "a correction or rejection requires a reason"
            raise ValueError(msg)
        if (self.decision == "CORRECTED") != (self.damage_grade is not None):
            msg = "supply a grade only for a correction"
            raise ValueError(msg)
        if self.cost_profile_id and self.decision == "REJECTED":
            msg = "a rejected assessment cannot be costed"
            raise ValueError(msg)
        return self


class Proposal(StrictInput):
    damage_grade: Grade
    reason: Reason


class Proposed(StorableAnswer):
    assessment_id: UUID


class Compute(StrictInput):
    cost_profile_id: UUID
    default_floors: Floors | None = None


class Cost(BaseModel):
    id: UUID
    building_id: UUID
    assessment_id: UUID
    cost_profile_id: UUID
    floor_area_m2: Decimal
    repair_ratio_low: Decimal
    repair_ratio_high: Decimal
    cost_low: Decimal
    cost_high: Decimal
    currency: str
    assumptions: dict[str, object]
    computed_at: datetime


class ReviewResult(BaseModel):
    assessment: Assessment
    estimate: Cost | None = None


class DamageSummary(BaseModel):
    damage_grade: Grade
    count: int
    confirmed: int
    pending: int


class UnitRate(StrictInput):
    occupancy: Occupancy
    construction: Construction
    cost_per_m2_low: Rate
    cost_per_m2_high: Rate

    @model_validator(mode="after")
    def ordered(self) -> Self:
        if self.cost_per_m2_low > self.cost_per_m2_high:
            msg = "inverted unit rate"
            raise ValueError(msg)
        return self


class Repair(StrictInput):
    damage_grade: Grade
    ratio_low: Ratio
    ratio_high: Ratio

    @model_validator(mode="after")
    def ordered(self) -> Self:
        if self.ratio_low > self.ratio_high:
            msg = "inverted repair ratio"
            raise ValueError(msg)
        return self


class Prices(StrictInput):
    unit_rates: Annotated[list[UnitRate], Field(max_length=40)] = Field(default_factory=list)
    repair_ratios: Annotated[list[Repair], Field(max_length=5)] = Field(default_factory=list)

    @model_validator(mode="after")
    def unique(self) -> Self:
        if len({(r.occupancy, r.construction) for r in self.unit_rates}) != len(
            self.unit_rates
        ) or len({p.damage_grade for p in self.repair_ratios}) != len(self.repair_ratios):
            msg = "duplicate price key"
            raise ValueError(msg)
        return self


class NewProfile(Prices):
    name: Title
    region: Title
    source: Description
    valid_from: date
    currency: Annotated[str, Field(pattern=r"^[A-Z]{3}$")]


class UpdateProfile(Prices):
    name: Title | None = None
    region: Title | None = None
    source: Description | None = None
    valid_from: date | None = None


class ProfileQuery(PageQuery):
    region: Title | None = None
    currency: Annotated[str, Field(pattern=r"^[A-Z]{3}$")] | None = None


class CostProfile(BaseModel):
    id: UUID
    name: str
    region: str
    source: str
    currency: str
    valid_from: date


class ProfileDetail(CostProfile):
    unit_rates: list[UnitRate]
    repair_ratios: list[Repair]
