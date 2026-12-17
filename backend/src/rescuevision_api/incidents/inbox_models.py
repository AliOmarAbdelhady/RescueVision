"""Typed filters and read acknowledgements."""

from datetime import datetime
from typing import Annotated, Literal, Self
from uuid import UUID

from pydantic import AwareDatetime, BaseModel, Field, model_validator

from rescuevision_api.core.inputs import StrictInput
from rescuevision_api.core.pagination import PageQuery

Kind = Literal["HAZARD_ALERT", "SOS", "ASSIGNMENT", "ROUTE_CHANGED", "CASE_UPDATE", "INVITATION"]


class InboxQuery(PageQuery):
    unread_only: bool = False
    kind: Kind | None = None
    incident_id: UUID | None = None


class MarkRead(StrictInput):
    notification_ids: Annotated[list[UUID], Field(min_length=1, max_length=100)] | None = None
    all_before: AwareDatetime | None = None
    incident_id: UUID | None = None

    @model_validator(mode="after")
    def one_selection(self) -> Self:
        if (self.notification_ids is None) == (self.all_before is None):
            msg = "Specify notification IDs or a timestamp"
            raise ValueError(msg)
        return self


class Notification(BaseModel):
    id: UUID
    incident_id: UUID | None
    kind: Kind
    title: str
    body: str
    severity: int
    created_at: datetime
    read_at: datetime | None
    alert_id: UUID | None
    mission_id: UUID | None
    case_id: UUID | None
    sos_id: UUID | None
    route_id: UUID | None


class Marked(BaseModel):
    updated: int
