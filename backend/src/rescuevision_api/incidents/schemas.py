"""Incident operations and WGS 84 zone geometry (INC-01 through INC-12)."""

from datetime import datetime
from typing import Annotated, Literal, Self
from uuid import UUID

from pydantic import BaseModel, Field, StrictBool, field_validator, model_validator

from rescuevision_api.core.inputs import (
    BBox,
    LonLat,
    MultiPolygonIn,
    Name,
    PolygonRings,
    ShortText,
    StrictInput,
)
from rescuevision_api.core.pagination import PageQuery

Disaster = Literal[
    "EARTHQUAKE", "FLOOD", "FIRE", "STORM", "TSUNAMI", "LANDSLIDE", "EXPLOSION", "OTHER"
]
State = Literal["ACTIVE", "CONTAINED", "CLOSED"]
Participation = Literal["ACTIVE", "INVITED", "WITHDRAWN"]
ZoneType = Literal["SECTOR", "STAGING_AREA", "SAFE_ZONE", "EVACUATION_POINT", "NO_ENTRY"]
Severity = Annotated[int, Field(strict=True, ge=1, le=5)]


class IncidentQuery(PageQuery):
    status: State | None = None
    disaster_type: Disaster | None = None
    is_historical: bool | None = None
    participation_status: Participation | None = None
    q: Annotated[ShortText | None, Field(max_length=100)] = None


IncidentName = Annotated[ShortText, Field(max_length=160)]


class IncidentCreate(StrictInput):
    name: IncidentName
    disaster_type: Disaster
    severity: Severity
    area: MultiPolygonIn
    confirm_overlap: StrictBool = False


class IncidentEdit(StrictInput):
    name: IncidentName | None = None
    severity: Severity | None = None
    area: MultiPolygonIn | None = None

    @model_validator(mode="after")
    def nonempty(self) -> Self:
        _check_patch(self)
        return self


def _check_patch(model: StrictInput) -> None:
    if not model.model_fields_set or any(getattr(model, k) is None for k in model.model_fields_set):
        msg = "An edit must set at least one field and cannot clear a required field"
        raise ValueError(msg)


class Transition(StrictInput):
    status: Literal["CONTAINED", "CLOSED"]


class Invite(StrictInput):
    agency_id: UUID


class Answer(StrictInput):
    accept: StrictBool


class Participant(BaseModel):
    agency_id: UUID
    agency_name: str
    participation: Literal["LEAD", "SUPPORT"]
    status: Participation
    invited_at: datetime
    joined_at: datetime | None
    agency_type: Literal["GOVERNMENT", "POLICE", "EMS", "FIRE"] | None = None


class Capabilities(BaseModel):
    """What the reader may do in this incident now."""

    operations: bool = Field(description="Read its operational content, not only this header.")
    manage_roster: bool
    upload: bool
    analyze: bool


class Summary(BaseModel):
    id: UUID
    code: str
    name: str
    disaster_type: Disaster
    status: State
    severity: int
    lead_agency_id: UUID
    is_historical: bool
    started_at: datetime
    closed_at: datetime | None
    participation_status: Participation | None
    capabilities: Capabilities
    access_expires_at: datetime | None = Field(
        description="When the reader's own assignment ends; null without an end."
    )


class Detail(Summary):
    area: MultiPolygonIn
    agencies: list[Participant]
    next_cursor: str | None


class ZonePoint(StrictInput):
    type: Literal["Point"]
    coordinates: LonLat


class ZonePolygon(StrictInput):
    type: Literal["Polygon"]
    coordinates: PolygonRings

    @model_validator(mode="after")
    def valid(self) -> Self:
        MultiPolygonIn(type="MultiPolygon", coordinates=[self.coordinates])
        return self


Shape = ZonePoint | ZonePolygon


class ZoneQuery(PageQuery):
    zone_type: ZoneType | None = None
    bbox: Annotated[str | None, Field(max_length=100)] = None

    @field_validator("bbox")
    @classmethod
    def bounded(cls, value: str | None) -> str | None:
        if value is not None:
            BBox.parse(value)
        return value


class ZoneCreate(StrictInput):
    name: Name
    zone_type: ZoneType
    geom: Shape


class ZoneEdit(StrictInput):
    name: Name | None = None
    zone_type: ZoneType | None = None
    geom: Shape | None = None

    @model_validator(mode="after")
    def nonempty(self) -> Self:
        _check_patch(self)
        return self


class Zone(BaseModel):
    id: UUID
    incident_id: UUID
    zone_type: ZoneType
    name: str
    geom: Shape
