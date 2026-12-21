"""Hazard reports and infrastructure assets in WGS 84."""

from datetime import datetime
from typing import Annotated, Literal, Self, get_args
from uuid import UUID

from pydantic import AwareDatetime, BaseModel, Field, model_validator

from rescuevision_api.core.idempotency import StorableAnswer
from rescuevision_api.core.inputs import (
    BBoxParam,
    LonLat,
    MultiPolygonIn,
    Name,
    PolygonRings,
    StrictInput,
)
from rescuevision_api.core.pagination import PageQuery

HazardType = Literal[
    "FLOOD_WATER",
    "FIRE",
    "SMOKE",
    "DOWNED_POWER_LINE",
    "GAS_LEAK",
    "COLLAPSE_RISK",
    "DEBRIS",
    "SINKHOLE",
    "CHEMICAL_SPILL",
]
AssetType = Literal["POWER_LINE", "TRANSFORMER", "SUBSTATION", "GAS_PIPELINE", "FUEL_STATION"]
Power = Literal["UNKNOWN", "ENERGIZED", "DE_ENERGIZED"]
Status = Literal["SUSPECTED", "CONFIRMED", "MITIGATED", "EXPIRED"]
Origin = Literal["AI_DETECTED", "RESPONDER_REPORTED", "CITIZEN_REPORTED"]
Severity = Annotated[int, Field(ge=1, le=5)]
Voltage = Annotated[float, Field(ge=0, le=1500)]


class Point(StrictInput):
    type: Literal["Point"]
    coordinates: LonLat


class Polygon(StrictInput):
    type: Literal["Polygon"]
    coordinates: PolygonRings

    @model_validator(mode="after")
    def closed(self) -> Self:
        MultiPolygonIn(type="MultiPolygon", coordinates=[self.coordinates])
        return self


class Line(StrictInput):
    type: Literal["LineString"]
    coordinates: Annotated[list[LonLat], Field(min_length=2, max_length=2048)]


class HazardQuery(PageQuery):
    bbox: BBoxParam | None = None
    hazard_type: HazardType | None = None
    status: Status | None = None
    origin: Origin | None = None
    min_severity: Severity = 1


class AssetQuery(PageQuery):
    bbox: BBoxParam | None = None
    asset_type: AssetType | None = None
    power_state: Power | None = None


class Attributes(StrictInput):
    water_depth_cm: Annotated[int, Field(ge=0, le=2000)] | None = None


class Report(StrictInput):
    hazard_type: HazardType
    geom: Point | Polygon
    severity: Severity
    location_error_m: Annotated[float, Field(ge=0.01, le=10000)]
    attributes: Attributes = Field(default_factory=Attributes)
    expires_at: AwareDatetime | None = None
    media_id: UUID | None = None


class Reported(StorableAnswer):
    hazard_id: UUID


class Change(StrictInput):
    status: Literal["CONFIRMED", "MITIGATED", "EXPIRED"]
    note: Annotated[str, Field(min_length=1, max_length=500)] | None = None


class AssetCreate(StrictInput):
    asset_type: AssetType
    geom: Point | Line | Polygon
    voltage_kv: Voltage | None = None
    operator: Name | None = None
    power_state: Power = "UNKNOWN"


class Edit(StrictInput):
    geom: Point | Line | Polygon | None = None
    voltage_kv: Voltage | None = None
    operator: Name | None = None

    @model_validator(mode="after")
    def supplied(self) -> Self:
        if not self.model_fields_set or ("geom" in self.model_fields_set and self.geom is None):
            msg = "Supply a change and keep the asset geometry"
            raise ValueError(msg)
        return self


class SetPower(StrictInput):
    power_state: Power
    note: Annotated[str, Field(min_length=1, max_length=300)] | None = None


class Asset(BaseModel):
    id: UUID
    asset_type: AssetType
    geom: Point | Line | Polygon
    voltage_kv: float | None
    operator: str | None
    power_state: Power
    state_updated_at: datetime | None


class Hazard(BaseModel):
    id: UUID
    hazard_type: HazardType
    geom: Point | Polygon | MultiPolygonIn
    origin: Origin
    severity: Severity
    status: Status
    location_error_m: float | None
    observed_at: datetime
    expires_at: datetime | None


class Detail(Hazard):
    alert_ids: list[UUID]
    media_ids: list[UUID] = Field(
        description="Photos: open one through /media/{media_id}/download-url."
    )


class PowerState(StrictInput):
    asset_id: UUID
    power_state: Power
    observed_at: AwareDatetime


class PowerStates(StrictInput):
    updates: Annotated[list[PowerState], Field(min_length=1, max_length=100)]


class PowerStatesApplied(BaseModel):
    accepted: int = Field(description="Assets changed. An older reading changes nothing.")
    alert_ids: list[UUID]


AlertStatus = Literal["ACTIVE", "ACKNOWLEDGED", "RESOLVED", "FALSE_ALARM"]


class AlertQuery(PageQuery):
    bbox: BBoxParam | None = None
    status: AlertStatus | None = None
    min_severity: Severity = 1


class Alert(BaseModel):
    id: UUID
    title: str
    severity: Severity
    status: AlertStatus
    triggered_at: datetime
    rule_code: str


class ActiveAlert(Alert):
    incident_id: UUID
    incident_name: str


class Partner(BaseModel):
    asset_id: UUID
    power_state: Power
    treated_as_energized: bool


class Zone(BaseModel):
    type: Literal["MultiPolygon"]
    coordinates: list[list[list[tuple[float, float]]]]


class AlertDetail(Alert):
    hazard_ids: list[UUID]
    assets: list[Partner]
    distance_m: float | None
    danger_zone: Zone
    closed_segments: list[int]
    acknowledged_at: datetime | None
    resolved_at: datetime | None
    resolution_note: str | None


class Resolution(StrictInput):
    resolution_note: Annotated[str, Field(min_length=3, max_length=500, pattern=r"\S")]
    false_alarm: bool = False


class Transition(BaseModel):
    alert_id: UUID
    status: AlertStatus
    reopened: int = 0


Operand = Literal["ASSET", "HAZARD", "ROAD"]
Distance = Annotated[float, Field(ge=0, le=5000)]
RuleText = Annotated[str, Field(min_length=1, max_length=500, pattern=r"\S")]
Secondary = Annotated[
    list[Annotated[str, Field(min_length=1, max_length=40)]], Field(min_length=1, max_length=10)
]


class RuleQuery(PageQuery):
    is_active: bool | None = None
    primary_hazard_type: HazardType | None = None


class RuleInput(StrictInput):
    code: Annotated[str, Field(min_length=1, max_length=64, pattern=r"^[A-Z][A-Z0-9_]*$")]
    name: Name
    description: RuleText
    primary_hazard_type: HazardType
    secondary_kind: Operand
    secondary_types: Secondary
    max_distance_m: Distance
    danger_buffer_m: Distance
    resulting_severity: Severity
    closes_roads: bool
    warning_template: RuleText

    @model_validator(mode="after")
    def valid(self) -> Self:
        kinds = {
            "ASSET": set(get_args(AssetType)),
            "HAZARD": set(get_args(HazardType)),
            "ROAD": {"ANY"},
        }
        selected = set(self.secondary_types)
        if not selected <= kinds[self.secondary_kind] or len(selected) != len(self.secondary_types):
            msg = "Choose distinct types matching the secondary operand"
            raise ValueError(msg)
        rest = self.warning_template.replace("{street}", "")
        if "{" in rest or "}" in rest:
            msg = "Only the street placeholder is supported"
            raise ValueError(msg)
        return self


class Rule(RuleInput):
    id: UUID
    is_active: bool


class RulePatch(StrictInput):
    name: Name | None = None
    description: RuleText | None = None
    secondary_types: Secondary | None = None
    max_distance_m: Distance | None = None
    danger_buffer_m: Distance | None = None
    resulting_severity: Severity | None = None
    closes_roads: bool | None = None
    warning_template: RuleText | None = None
    is_active: bool | None = None

    @model_validator(mode="after")
    def changes(self) -> Self:
        if not self.model_fields_set or any(
            getattr(self, key) is None for key in self.model_fields_set
        ):
            msg = "Supply at least one non-null change"
            raise ValueError(msg)
        return self
