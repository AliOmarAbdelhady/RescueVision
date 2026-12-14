"""Road network viewports and single-source observations."""

from datetime import datetime
from typing import Annotated, Literal, Self
from uuid import UUID

from pydantic import AwareDatetime, BaseModel, Field, model_validator

from rescuevision_api.core.idempotency import StorableAnswer
from rescuevision_api.core.inputs import BBox, Point, StrictInput
from rescuevision_api.core.pagination import PageQuery

Condition = Literal["CLEAR", "DAMAGED", "DEBRIS", "FLOODED", "BLOCKED", "UNKNOWN"]
RoadClass = Literal["PRIMARY", "SECONDARY", "RESIDENTIAL", "SERVICE", "PATH"]


class RoadQuery(PageQuery):
    bbox: Annotated[str, Field(max_length=100)] | None = None
    near: Annotated[str, Field(max_length=60)] | None = None
    radius_m: Annotated[int, Field(ge=1, le=500)] = 25
    condition: Condition | Literal["HAZARD_CLOSED"] | None = None
    road_class: RoadClass | None = None
    closed_only: bool = False

    def point(self) -> Point | None:
        if self.near is None:
            return None
        lon, lat = self.near.split(",")
        return Point(lon=float(lon), lat=float(lat))

    @model_validator(mode="after")
    def area(self) -> Self:
        if self.bbox is not None:
            BBox.parse(self.bbox)
            if self.near is not None:
                msg = "Choose a viewport or a nearby point"
                raise ValueError(msg)
        self.point()
        return self


class Segment(BaseModel):
    id: int
    name: str | None
    road_class: RoadClass
    condition: Condition | Literal["HAZARD_CLOSED"]
    length_m: float
    water_depth_cm: int | None
    cost: float
    reverse_cost: float
    coordinates: list[tuple[float, float]]
    distance_m: float | None


class Detail(Segment):
    closing_alerts: list[UUID]


class ObservationInput(StrictInput):
    condition: Condition
    water_depth_cm: Annotated[int, Field(ge=0, le=2000)] | None = None
    observed_at: AwareDatetime | None = None

    @model_validator(mode="after")
    def depth(self) -> Self:
        if self.condition == "FLOODED" and self.water_depth_cm is None:
            msg = "Flooded roads require a water depth"
            raise ValueError(msg)
        return self


class Observation(BaseModel):
    id: int
    condition: Condition | Literal["HAZARD_CLOSED"]
    water_depth_cm: int | None
    observed_at: datetime
    reported_by: UUID | None
    inference_run_id: UUID | None
    citizen_request_id: UUID | None


class Reported(StorableAnswer):
    observation_id: int


class ImportInput(StrictInput):
    source: Literal["OSM", "OVERTURE"]
    intent_id: UUID | None = None


class JobReceipt(StorableAnswer):
    job_id: UUID


class Accepted(BaseModel):
    job_id: UUID
    status_url: str
