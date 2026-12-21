"""Who of an agency works in an incident, and the account inbox of offers."""

from datetime import datetime
from typing import Annotated, Literal
from uuid import UUID

from pydantic import AwareDatetime, BaseModel, Field, StrictBool

from rescuevision_api.core.idempotency import StorableAnswer
from rescuevision_api.core.inputs import LongText, ShortText, StrictInput
from rescuevision_api.core.pagination import PageQuery

GrantState = Literal["PENDING", "ACTIVE", "DECLINED", "REVOKED", "EXPIRED"]
StaffRole = Literal["ANALYST", "FIELD_RESPONDER"]
Access = Literal["NONE", "PENDING", "ACTIVE"]
Version = Annotated[int, Field(strict=True, ge=1, le=2**63 - 1)]


class RosterQuery(PageQuery):
    state: GrantState | None = None


class CandidateQuery(PageQuery):
    q: Annotated[ShortText | None, Field(max_length=100)] = None
    role_code: StaffRole | None = None
    team_id: UUID | None = None
    access: Access | None = None


class RosterEntry(BaseModel):
    id: UUID
    user_id: UUID
    full_name: str
    role_code: StaffRole
    state: GrantState
    version: int
    invited_at: datetime
    accepted_at: datetime | None
    expires_at: datetime | None = Field(
        description="When the offer or the access ends; null for access without an end."
    )
    closed_at: datetime | None
    closed_reason: str | None = Field(
        description="What a manager wrote, or participation_ended or account_changed."
    )


class AssignmentCandidate(BaseModel):
    user_id: UUID
    full_name: str
    role_code: StaffRole
    access: Access
    assignment_id: UUID | None = Field(description="The open offer or access, if any.")


class GrantAccess(StrictInput):
    user_id: UUID
    mode: Literal["DIRECT", "INVITE"] = "DIRECT"
    expires_at: AwareDatetime | None = Field(
        default=None,
        description="DIRECT: when access ends. INVITE: the deadline to answer, 24 hours if unset.",
    )


class RevokeAccess(StrictInput):
    version: Version
    reason: Annotated[LongText, Field(min_length=3, max_length=500)]


class AccessReceipt(StorableAnswer):
    id: UUID
    user_id: UUID
    state: GrantState
    version: int
    expires_at: datetime | None


class RevokeReceipt(AccessReceipt):
    closed_at: datetime
    open_mission_count: int = Field(
        ge=0, description="Unfinished missions still assigned to the person or their team."
    )


class AccountInvitation(BaseModel):
    id: UUID
    kind: Literal["STAFF", "AGENCY"] = Field(
        description="STAFF: access offered to you. AGENCY: your agency is asked to join."
    )
    version: int
    invited_at: datetime
    expires_at: datetime | None


class InvitationAnswer(StrictInput):
    accept: StrictBool
    version: Version


class InvitationReceipt(StorableAnswer):
    id: UUID
    kind: Literal["STAFF", "AGENCY"]
    accepted: bool
    incident_id: UUID | None = Field(description="Only after acceptance.")
