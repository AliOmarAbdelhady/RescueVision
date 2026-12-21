"""The event envelope, audiences, payloads and the catch-up answer (C2, step 2.7).

Every payload is an ``EventPayload`` subclass that names its ``event_type`` and
``schema_version``; ``rescuevision-events`` exports them with the envelope to
``contracts/events/`` so the web and mobile clients replay the same fixtures.
Payloads carry IDs and a few display fields, never names, phone numbers or
free text (docs/BACKEND.md, "Events and live updates").
"""

from __future__ import annotations

import re
from datetime import datetime
from typing import Annotated, Any, ClassVar, Final, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, JsonValue

# The same rule as the incident_events_type_format constraint (MIG-01).
EVENT_TYPE: Final = re.compile(r"^[a-z][a-z_]{0,31}(\.[a-z][a-z_]{0,31}){1,2}$")
# The largest cursor PostgreSQL's bigint can hold.
MAX_SEQ: Final = 2**63 - 1


class EventPayload(BaseModel):
    """The payload of one event type. Subclasses set ``event_type``."""

    model_config = ConfigDict(extra="forbid", frozen=True)

    event_type: ClassVar[str]
    schema_version: ClassVar[int] = 1

    @classmethod
    def __pydantic_init_subclass__(cls, **kwargs: Any) -> None:
        super().__pydantic_init_subclass__(**kwargs)
        event_type = cls.__dict__.get("event_type")
        if not isinstance(event_type, str) or EVENT_TYPE.fullmatch(event_type) is None:
            msg = f"{cls.__name__}.event_type must match {EVENT_TYPE.pattern}"
            raise TypeError(msg)
        # The database allows versions 1 to 100.
        if not 1 <= cls.schema_version <= 100:
            msg = f"{cls.__name__}.schema_version must be between 1 and 100"
            raise TypeError(msg)


# --- audiences (docs/BACKEND.md, "Events and live updates"; platform.is_valid_audience) ---


class ToEveryone(BaseModel):
    """Every user whose agency actively takes part in the incident."""

    model_config = ConfigDict(extra="forbid", frozen=True)
    all: Literal[True] = True


class ToAgency(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)
    agency: UUID


class ToUsers(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)
    users: Annotated[tuple[UUID, ...], Field(min_length=1, max_length=200)]


class ToPermission(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)
    permission: Annotated[str, Field(pattern=r"^[a-z_]{1,32}\.[a-z_]{1,32}$")]


AudienceEntry = ToEveryone | ToAgency | ToUsers | ToPermission
Audience = Annotated[tuple[AudienceEntry, ...], Field(min_length=1, max_length=16)]


class NewEvent(BaseModel):
    """One event to append: what, for whom, and the request it came from."""

    model_config = ConfigDict(frozen=True)

    incident_id: UUID
    payload: EventPayload
    audience: Audience
    correlation_id: UUID
    # Positions expire after 24 hours (OD-20); most events never do.
    expires_at: datetime | None = None


# --- what clients receive ---


class EventOut(BaseModel):
    """The envelope of one event, as sent on the stream and in a catch-up."""

    id: int = Field(
        ge=1, le=MAX_SEQ, description="The per-incident cursor, gap-free in commit order."
    )
    schema_version: int = Field(ge=1, le=100)
    incident_id: UUID
    type: str = Field(pattern=EVENT_TYPE.pattern)
    occurred_at: datetime
    correlation_id: UUID
    payload: dict[str, JsonValue]


class ResyncOut(BaseModel):
    """The ``resync.required`` frame of a stream whose cursor is older than the
    retained events (or newer than the log). Reload the incident, then continue
    from ``next_since``; the frame's ``id`` is set to it. Never stored."""

    type: Literal["resync.required"] = "resync.required"
    incident_id: UUID
    next_since: int = Field(ge=0, le=MAX_SEQ)


class CatchUpOut(BaseModel):
    """Missed events after ``since``, filtered exactly like the stream."""

    events: list[EventOut]
    next_since: int = Field(
        ge=0, le=MAX_SEQ, description="Send as ?since= next time; moves past filtered events."
    )
    resync_required: bool = Field(
        description="The cursor is older than the retained events: reload the incident, "
        "then continue from next_since."
    )


class IncidentUpdated(EventPayload):
    event_type: ClassVar[str] = "incident.updated"
    status: Literal["ACTIVE", "CONTAINED", "CLOSED"]


class ParticipationChanged(EventPayload):
    event_type: ClassVar[str] = "participation.changed"
    agency_id: UUID
    status: Literal["ACTIVE", "INVITED", "WITHDRAWN"]


class IncidentAssignmentChanged(EventPayload):
    """For the roster managers of one agency. Written by the database (07, 3)."""

    event_type: ClassVar[str] = "incident.assignment.changed"
    assignment_id: UUID
    version: int
    state: Literal["PENDING", "ACTIVE", "DECLINED", "REVOKED", "EXPIRED"]


class ZoneChanged(EventPayload):
    event_type: ClassVar[str] = "zone.changed"
    zone_id: UUID
    action: Literal["created", "updated", "deleted"]


class MissionCreated(EventPayload):
    event_type: ClassVar[str] = "mission.created"
    mission_id: UUID


class MissionUpdated(EventPayload):
    event_type: ClassVar[str] = "mission.updated"
    mission_id: UUID
    status: Literal["PLANNED", "ASSIGNED", "IN_PROGRESS", "COMPLETED", "CANCELLED"]


class AssignmentCreated(EventPayload):
    event_type: ClassVar[str] = "assignment.created"
    mission_id: UUID
    assignment_id: UUID


class AssignmentResponded(EventPayload):
    event_type: ClassVar[str] = "assignment.responded"
    mission_id: UUID
    assignment_id: UUID
    response: Literal["ACCEPTED", "DECLINED"]


class PositionUpdated(EventPayload):
    event_type: ClassVar[str] = "position.updated"
    user_id: UUID


class SosRaised(EventPayload):
    event_type: ClassVar[str] = "sos.raised"
    sos_id: UUID


class SosAcknowledged(EventPayload):
    event_type: ClassVar[str] = "sos.acknowledged"
    sos_id: UUID


class SosResolved(EventPayload):
    event_type: ClassVar[str] = "sos.resolved"
    sos_id: UUID


class RoadConditionChanged(EventPayload):
    event_type: ClassVar[str] = "road.condition_changed"
    segment_id: int


class RouteInvalidated(EventPayload):
    event_type: ClassVar[str] = "route.invalidated"
    route_id: UUID


class LayerAvailable(EventPayload):
    event_type: ClassVar[str] = "layer.available"
    job_id: UUID
    layer: Literal["roads", "damage", "detections", "buildings", "rasters"]


class HazardReported(EventPayload):
    event_type: ClassVar[str] = "hazard.reported"
    hazard_id: UUID


class HazardUpdated(EventPayload):
    event_type: ClassVar[str] = "hazard.updated"
    hazard_id: UUID


class AssetUpdated(EventPayload):
    event_type: ClassVar[str] = "asset.updated"
    asset_id: UUID


class AlertRaised(EventPayload):
    event_type: ClassVar[str] = "alert.raised"
    alert_id: UUID


class RoadsClosed(EventPayload):
    event_type: ClassVar[str] = "roads.closed"
    alert_id: UUID


class AlertAcknowledged(EventPayload):
    event_type: ClassVar[str] = "alert.acknowledged"
    alert_id: UUID


class AlertResolved(EventPayload):
    event_type: ClassVar[str] = "alert.resolved"
    alert_id: UUID
    false_alarm: bool


class RoadsReopened(EventPayload):
    event_type: ClassVar[str] = "roads.reopened"
    alert_id: UUID
    count: int


class RoutePlanned(EventPayload):
    event_type: ClassVar[str] = "route.planned"
    mission_id: UUID
    route_id: UUID


class CitizenRequestReceived(EventPayload):
    event_type: ClassVar[str] = "citizen_request.received"
    citizen_request_id: UUID
    request_type: str


class CitizenRequestUpdated(EventPayload):
    event_type: ClassVar[str] = "citizen_request.updated"
    citizen_request_id: UUID
    status: str


class TrackStationary(EventPayload):
    event_type: ClassVar[str] = "track.stationary"
    track_id: UUID


class CaseCreated(EventPayload):
    event_type: ClassVar[str] = "case.created"
    case_id: UUID


class CaseUpdated(EventPayload):
    event_type: ClassVar[str] = "case.updated"
    case_id: UUID


class CaseClosed(EventPayload):
    event_type: ClassVar[str] = "case.closed"
    case_id: UUID


class JobProgress(EventPayload):
    event_type: ClassVar[str] = "job.progress"
    job_id: UUID
    progress_pct: int


class JobFinished(EventPayload):
    event_type: ClassVar[str] = "job.finished"
    job_id: UUID
    status: Literal["SUCCEEDED", "FAILED"]


class DetectionReviewed(EventPayload):
    event_type: ClassVar[str] = "detection.reviewed"
    detection_id: int
    status: Literal["CONFIRMED", "REJECTED"]


class AssessmentCreated(EventPayload):
    """A responder proposed a grade for a reviewer to decide (OD-26)."""

    event_type: ClassVar[str] = "assessment.created"
    building_id: UUID
    assessment_id: UUID


class AssessmentReviewed(EventPayload):
    event_type: ClassVar[str] = "assessment.reviewed"
    building_id: UUID
    assessment_id: UUID


class CostEstimated(EventPayload):
    event_type: ClassVar[str] = "cost.estimated"
    building_id: UUID
    estimate_id: UUID


class ReportUpdated(EventPayload):
    event_type: ClassVar[str] = "report.updated"
    report_id: UUID
    status: Literal["DRAFT", "PENDING_APPROVAL", "APPROVED", "PUBLISHED"]


class IngestBatchChanged(EventPayload):
    """Bulk ingest batch state or counts changed; never carries links or filenames."""

    event_type: ClassVar[str] = "ingest.batch.changed"
    batch_id: UUID
    revision: int
    state: Literal[
        "DRAFT",
        "UPLOADING",
        "PREFLIGHT",
        "READY",
        "RUNNING",
        "WAITING",
        "COMPLETED",
        "FAILED",
        "CANCELLED",
    ]
    counts: dict[str, int]


class IngestStepChanged(EventPayload):
    """One pipeline step moved state or progress."""

    event_type: ClassVar[str] = "ingest.step.changed"
    batch_id: UUID
    step_id: UUID
    attempt: int
    units_done: int
    units_total: int
    state: Literal[
        "PENDING",
        "RUNNING",
        "SUCCEEDED",
        "FAILED",
        "CANCELLED",
        "WAITING_MODEL",
        "WAITING_CAPABILITY",
        "WAITING_INPUT",
    ]
    reason_code: str | None = None


class IngestArtifactReady(EventPayload):
    """A derived map or preview artifact is ready to fetch through authorized APIs."""

    event_type: ClassVar[str] = "ingest.artifact.ready"
    batch_id: UUID
    artifact_id: UUID
    kind: Literal["ORTHOMOSAIC", "MESH_3D_TILES", "PREVIEW", "DETECTIONS", "BUILDINGS"]
    layer_revision: int


class IngestProposalChanged(EventPayload):
    """A person reviewed a proposal produced by an ingest batch."""

    event_type: ClassVar[str] = "ingest.proposal.changed"
    batch_id: UUID
    proposal_id: UUID
    review_state: Literal["PENDING", "CONFIRMED", "CORRECTED", "REJECTED"]
