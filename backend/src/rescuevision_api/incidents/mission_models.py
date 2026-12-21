"""Inputs and responses for incident missions, assignments and history."""

from datetime import datetime
from typing import Annotated, Literal, Self
from uuid import UUID

from pydantic import BaseModel, Field, StrictBool, model_validator

from rescuevision_api.core.idempotency import StorableAnswer
from rescuevision_api.core.inputs import LongText, StrictInput
from rescuevision_api.core.pagination import PageQuery
from rescuevision_api.incidents.schemas import IncidentName, Shape

Kind = Literal[
    "SEARCH_RESCUE",
    "MEDICAL_EVACUATION",
    "FIRE_SUPPRESSION",
    "ROAD_SECURITY",
    "DAMAGE_SURVEY",
    "DRONE_SURVEY",
    "EVACUATION",
]
State = Literal["PLANNED", "ASSIGNED", "IN_PROGRESS", "COMPLETED", "CANCELLED"]
Priority = Annotated[int, Field(ge=1, le=4, strict=True)]


class MissionQuery(PageQuery):
    status: State | None = None
    agency_id: UUID | None = None
    mission_type: Kind | None = None
    priority: Annotated[int | None, Field(ge=1, le=4)] = None
    assigned_to_me: bool = False


class MyQuery(PageQuery):
    incident_id: UUID | None = None
    status: State | None = None


class Create(StrictInput):
    title: IncidentName
    mission_type: Kind
    priority: Priority = 3
    target_zone_id: UUID | None = None
    target_geom: Shape | None = None


class Edit(StrictInput):
    title: IncidentName | None = None
    priority: Priority | None = None
    target_zone_id: UUID | None = None
    target_geom: Shape | None = None

    @model_validator(mode="after")
    def required(self) -> Self:
        if not self.model_fields_set or any(
            getattr(self, k) is None for k in self.model_fields_set & {"priority", "title"}
        ):
            msg = "Provide at least one change and keep the title and priority"
            raise ValueError(msg)
        return self


class StatusChange(StrictInput):
    status: Literal["IN_PROGRESS", "COMPLETED", "CANCELLED"]
    note: Annotated[LongText | None, Field(min_length=3, max_length=500)] = None


class Assign(StrictInput):
    team_id: UUID | None = None
    user_id: UUID | None = None
    vehicle_id: UUID | None = None
    grant_access: StrictBool = Field(
        default=False,
        description="Also give the people who need it access to this incident. Without it, "
        "missing access is refused with assignee_access_missing.",
    )

    @model_validator(mode="after")
    def one_target(self) -> Self:
        if (self.team_id is None) == (self.user_id is None):
            msg = "Choose exactly one team or responder"
            raise ValueError(msg)
        return self


class Response(StrictInput):
    response: Literal["ACCEPTED", "DECLINED"]
    note: Annotated[LongText | None, Field(max_length=300)] = None


class Mission(BaseModel):
    id: UUID
    incident_id: UUID
    agency_id: UUID
    code: str
    title: str
    mission_type: Kind
    priority: int
    status: State
    target_zone_id: UUID | None
    target_geom: Shape | None
    started_at: datetime | None
    completed_at: datetime | None


class Assignment(BaseModel):
    id: UUID
    mission_id: UUID
    team_id: UUID | None
    user_id: UUID | None
    vehicle_id: UUID | None
    assigned_at: datetime
    released_at: datetime | None
    response: Literal["PENDING", "ACCEPTED", "DECLINED"]
    responded_at: datetime | None


class History(BaseModel):
    id: int
    from_status: State | None
    to_status: State
    changed_at: datetime
    changed_by: UUID | None
    note: str | None


class Detail(Mission):
    assignments: list[Assignment]
    next_cursor: str | None
    linked_cases: int
    active_route_id: UUID | None


class Receipt(StorableAnswer):
    mission_id: UUID
    status: State
    assignment_id: UUID | None = None
    response: Literal["ACCEPTED", "DECLINED"] | None = None
