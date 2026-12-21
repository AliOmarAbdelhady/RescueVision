"""Bounded route requests and ordered, vehicle-specific alternatives."""

from datetime import datetime
from typing import Annotated, Literal, Self
from uuid import UUID

from pydantic import BaseModel, Field, model_validator

from rescuevision_api.core.inputs import Point, StrictInput
from rescuevision_api.core.pagination import PageQuery

Algorithm = Literal["ASTAR", "DIJKSTRA"]
Status = Literal["ACTIVE", "INVALIDATED", "SUPERSEDED"]
Turn = Literal[
    "DEPART",
    "CONTINUE",
    "SLIGHT_LEFT",
    "LEFT",
    "SHARP_LEFT",
    "SLIGHT_RIGHT",
    "RIGHT",
    "SHARP_RIGHT",
    "UTURN",
]
SegmentId = Annotated[int, Field(gt=0, le=9223372036854775807)]


class Request(StrictInput):
    mission_id: UUID | None = None
    vehicle_id: UUID | None = None
    origin: Point
    destination: Point | None = None
    destination_case_id: UUID | None = None
    destination_facility_id: UUID | None = None
    algorithm: Algorithm = "ASTAR"

    @model_validator(mode="after")
    def target(self) -> Self:
        targets = (self.destination, self.destination_case_id, self.destination_facility_id)
        if sum(t is not None for t in targets) != 1:
            msg = "Choose exactly one route destination"
            raise ValueError(msg)
        if not self.vehicle_id and not self.mission_id:
            msg = "Choose a vehicle or an assigned mission"
            raise ValueError(msg)
        return self


class Save(Request):
    rank: Annotated[int, Field(ge=1, le=3)]
    segment_ids: Annotated[list[SegmentId], Field(min_length=1, max_length=5000)]

    @model_validator(mode="after")
    def mission_required(self) -> Self:
        if not self.mission_id:
            msg = "A saved route needs a mission"
            raise ValueError(msg)
        return self


class Endpoints(BaseModel):
    start_id: int
    end_id: int
    vehicle_id: UUID
    max_depth: int
    vehicle_type: str
    destination: Point


class Leg(BaseModel):
    """One directed edge of a path, before edges are joined into steps."""

    street: str | None
    length_m: float
    start: Point
    heading_start: float
    heading_end: float


class Step(BaseModel):
    turn: Turn
    street: str | None
    length_m: float
    at: Point


class Option(BaseModel):
    rank: int
    segment_ids: list[int]
    reversed_edges: list[bool]
    unverified: list[int]
    length_m: float
    est_travel_s: float
    coordinates: list[tuple[float, float]]
    steps: list[Step] = []


class Plan(BaseModel):
    options: list[Option]
    blocking_segments: list[int]


class RouteQuery(PageQuery):
    mission_id: UUID | None = None
    status: Status | None = None
    invalidated_by_alert_id: UUID | None = None


class Summary(BaseModel):
    id: UUID
    mission_id: UUID | None
    status: Status
    algorithm: Algorithm
    rank: int
    length_m: float
    est_travel_s: float
    vehicle_type: str
    computed_at: datetime
    invalidated_by_alert_id: UUID | None


class Detail(Summary):
    coordinates: list[tuple[float, float]]
    segment_ids: list[int]
    unverified: list[int]
    steps: list[Step] = []
    alert_title: str | None
