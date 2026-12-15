"""Hazard reports and infrastructure assets in WGS 84."""

from datetime import datetime
from typing import Annotated, Literal, Self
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
