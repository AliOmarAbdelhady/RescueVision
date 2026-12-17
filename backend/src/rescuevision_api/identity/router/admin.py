"""HTTP only: agencies, users, roles and the audit log (step 3.1; ID-15 to ID-24, ID-35).

Each handler parses, calls one service function and returns the response model
(B1). Writes take the ``admin`` rate-limit bucket, reads ``read`` (OD-21).
"""

from __future__ import annotations

import json
from datetime import datetime
from typing import Annotated, Any, Literal, Self
from uuid import UUID

from fastapi import APIRouter, Depends, Query, status
from pydantic import BaseModel, ConfigDict, Field, model_validator

from rescuevision_api.core.auth import (
    AuthServices,
    Principal,
    auth_services,
    current_principal,
    require,
)
from rescuevision_api.core.inputs import Code, MultiPolygonIn, Name, Phone, StrictInput
from rescuevision_api.core.pagination import CursorCodec, Page, cursor_codec
from rescuevision_api.core.ratelimit import LimitedRoute, limited
from rescuevision_api.identity.router import Email
from rescuevision_api.identity.service import admin as service

router = APIRouter(tags=["administration"], route_class=LimitedRoute)

Services = Annotated[AuthServices, Depends(auth_services)]
CurrentUser = Annotated[Principal, Depends(current_principal)]
Codec = Annotated[CursorCodec, Depends(cursor_codec)]
ManagesUsers = Annotated[Principal, Depends(require("user.manage"))]
ManagesAgencies = Annotated[Principal, Depends(require("agency.manage"))]
BadgeNumber = Annotated[
    str, Field(min_length=1, max_length=40, pattern=r"^[A-Za-z0-9][A-Za-z0-9 ./-]*$")
]
AgencyType = Literal["GOVERNMENT", "POLICE", "EMS", "FIRE"]


class _Out(BaseModel):
    model_config = ConfigDict(from_attributes=True)


def _refuse_nulls(model: BaseModel, fields: tuple[str, ...]) -> None:
    """A PATCH may leave a required field out, but not set it to null."""
    for name in fields:
        if name in model.model_fields_set and getattr(model, name) is None:
            msg = f"{name} cannot be null"
            raise ValueError(msg)


# --- Roles (ID-15) -------------------------------------------------------------------------


class RoleOut(_Out):
    code: str
    name: str
    scope: Literal["PLATFORM", "AGENCY"]
    permissions: list[str]


class PermissionOut(_Out):
    code: str
    description: str


class RolesOut(BaseModel):
    roles: list[RoleOut]
    permissions: list[PermissionOut]


@router.get("/roles", response_model=RolesOut, dependencies=limited("read"))
async def list_roles(principal: CurrentUser, services: Services) -> RolesOut:
    found, permissions = await service.roles(services, principal)
    return RolesOut(
        roles=[RoleOut.model_validate(role) for role in found],
        permissions=[PermissionOut.model_validate(p) for p in permissions],
    )


# --- Agencies (ID-16 to ID-18) -------------------------------------------------------------


class AgencySummaryOut(_Out):
    id: UUID
    name: str
    agency_type: AgencyType
    parent_agency_id: UUID | None
    phone: str | None
    is_active: bool
    created_at: datetime


class AgencyOut(AgencySummaryOut):
    jurisdiction: dict[str, Any] | None = Field(
        description="GeoJSON MultiPolygon (WGS 84), or null when none is set."
    )


def _agency_out(agency: service.AgencyRow) -> AgencyOut:
    area = json.loads(agency.jurisdiction) if agency.jurisdiction is not None else None
    summary = AgencySummaryOut.model_validate(agency)
    return AgencyOut(**summary.model_dump(), jurisdiction=area)


class AgencyCreateIn(StrictInput):
    name: Name
    agency_type: AgencyType
    parent_agency_id: UUID | None = None
    jurisdiction: MultiPolygonIn | None = None
    phone: Phone | None = None


class AgencyUpdateIn(StrictInput):
    """Send only what changes; null clears the parent, jurisdiction or phone.
    ``agency_type`` and ``is_active`` need ``agency.manage`` (OD-36)."""

    name: Name | None = None
    agency_type: AgencyType | None = None
    parent_agency_id: UUID | None = None
    jurisdiction: MultiPolygonIn | None = None
    phone: Phone | None = None
    is_active: bool | None = None

    @model_validator(mode="after")
    def _required_stay_set(self) -> Self:
        _refuse_nulls(self, ("name", "agency_type", "is_active"))
        return self

    def changes(self) -> dict[str, Any]:
        sent: dict[str, Any] = {name: getattr(self, name) for name in self.model_fields_set}
        if "jurisdiction" in sent and self.jurisdiction is not None:
            sent["jurisdiction"] = self.jurisdiction.geojson()
        return sent


@router.get("/agencies", response_model=Page[AgencySummaryOut], dependencies=limited("read"))
async def list_agencies(
    query: Annotated[service.AgencyQuery, Query()],
    principal: CurrentUser,
    services: Services,
    codec: Codec,
) -> Page[AgencySummaryOut]:
    page = await service.list_agencies(services, principal, query, codec)
    return Page[AgencySummaryOut](
        items=[AgencySummaryOut.model_validate(a) for a in page.items],
        next_cursor=page.next_cursor,
    )


@router.get("/agencies/{agency_id}", response_model=AgencyOut, dependencies=limited("read"))
async def get_agency(agency_id: UUID, principal: CurrentUser, services: Services) -> AgencyOut:
    return _agency_out(await service.get_agency(services, principal, agency_id))


@router.post(
    "/admin/agencies",
    response_model=AgencyOut,
    status_code=status.HTTP_201_CREATED,
    dependencies=limited("admin"),
)
async def create_agency(
    body: AgencyCreateIn, principal: ManagesAgencies, services: Services
) -> AgencyOut:
    created = await service.create_agency(
        services,
        principal,
        service.NewAgency(
            name=body.name,
            agency_type=body.agency_type,
            parent_agency_id=body.parent_agency_id,
            jurisdiction=body.jurisdiction.geojson() if body.jurisdiction is not None else None,
            phone=body.phone,
        ),
    )
    return _agency_out(created)


@router.patch("/agencies/{agency_id}", response_model=AgencyOut, dependencies=limited("admin"))
async def update_agency(
    agency_id: UUID, body: AgencyUpdateIn, principal: ManagesUsers, services: Services
) -> AgencyOut:
    return _agency_out(await service.update_agency(services, principal, agency_id, body.changes()))


# --- Users (ID-19 to ID-24) ----------------------------------------------------------------


class UserOut(BaseModel):
    id: UUID
    agency_id: UUID | None
    role_code: str
    full_name: str
    job_title: str | None
    badge_number: str | None
    status: Literal["INVITED", "ACTIVE", "SUSPENDED"]
    created_at: datetime
    contact_hidden: bool = Field(
        description="True when e-mail, phone and last sign-in are withheld: only the user,"
        " whoever manages them and the platform admin see them."
    )
    email: str | None
    phone: str | None
    last_login_at: datetime | None


def _user_out(principal: Principal, user: service.UserRow) -> UserOut:
    shown = service.sees_contact(principal, user)
    return UserOut.model_validate(
        {
            "id": user.id,
            "agency_id": user.agency_id,
            "role_code": user.role_code,
            "full_name": user.full_name,
            "job_title": user.job_title,
            "badge_number": user.badge_number,
            "status": user.status,
            "created_at": user.created_at,
            "contact_hidden": not shown,
            "email": user.email if shown else None,
            "phone": user.phone if shown else None,
            "last_login_at": user.last_login_at if shown else None,
        }
    )


class InviteIn(StrictInput):
    full_name: Name
    email: Email
    role_code: Code
    agency_id: UUID | None = Field(
        default=None, description="Defaults to the inviter's agency; none for a platform admin."
    )
    phone: Phone | None = None
    job_title: Name | None = None
    badge_number: BadgeNumber | None = None


class InvitedOut(BaseModel):
    user: UserOut
    invitation_queued: bool = Field(
        description="False when the e-mail could not be queued (the server is busy): resend it."
    )


class UserUpdateIn(StrictInput):
    """Send only what changes; null clears the phone, job title or badge number."""

    full_name: Name | None = None
    phone: Phone | None = None
    role_code: Code | None = None
    job_title: Name | None = None
    badge_number: BadgeNumber | None = None

    @model_validator(mode="after")
    def _required_stay_set(self) -> Self:
        _refuse_nulls(self, ("full_name", "role_code"))
        return self


class SuspendedOut(BaseModel):
    user: UserOut
    sessions_ended: int


class ReactivatedOut(BaseModel):
    user: UserOut
    invitation_queued: bool | None = Field(
        description="Set when the user never chose a password: they are INVITED again and a"
        " new invitation was issued (false: resend it). Null otherwise."
    )


@router.get("/users", response_model=Page[UserOut], dependencies=limited("read"))
async def list_users(
    query: Annotated[service.UserQuery, Query()],
    principal: CurrentUser,
    services: Services,
    codec: Codec,
) -> Page[UserOut]:
    page = await service.list_users(services, principal, query, codec)
    return Page[UserOut](
        items=[_user_out(principal, user) for user in page.items], next_cursor=page.next_cursor
    )


@router.get("/users/{user_id}", response_model=UserOut, dependencies=limited("read"))
async def get_user(user_id: UUID, principal: CurrentUser, services: Services) -> UserOut:
    return _user_out(principal, await service.get_user(services, principal, user_id))


@router.post(
    "/users",
    response_model=InvitedOut,
    status_code=status.HTTP_201_CREATED,
    dependencies=limited("admin"),
)
async def invite_user(body: InviteIn, principal: ManagesUsers, services: Services) -> InvitedOut:
    invited = await service.invite_user(
        services,
        principal,
        service.Invitation(
            full_name=body.full_name,
            email=body.email,
            role_code=body.role_code,
            agency_id=body.agency_id,
            phone=body.phone,
            job_title=body.job_title,
            badge_number=body.badge_number,
        ),
    )
    return InvitedOut(
        user=_user_out(principal, invited.user), invitation_queued=invited.invitation_queued
    )


@router.patch("/users/{user_id}", response_model=UserOut, dependencies=limited("admin"))
async def update_user(
    user_id: UUID, body: UserUpdateIn, principal: ManagesUsers, services: Services
) -> UserOut:
    change = service.UserChange({name: getattr(body, name) for name in body.model_fields_set})
    return _user_out(principal, await service.update_user(services, principal, user_id, change))


@router.post("/users/{user_id}/suspend", response_model=SuspendedOut, dependencies=limited("admin"))
async def suspend_user(user_id: UUID, principal: ManagesUsers, services: Services) -> SuspendedOut:
    done = await service.suspend_user(services, principal, user_id)
    return SuspendedOut(user=_user_out(principal, done.user), sessions_ended=done.sessions_ended)


@router.post(
    "/users/{user_id}/reactivate", response_model=ReactivatedOut, dependencies=limited("admin")
)
async def reactivate_user(
    user_id: UUID, principal: ManagesUsers, services: Services
) -> ReactivatedOut:
    done = await service.reactivate_user(services, principal, user_id)
    return ReactivatedOut(
        user=_user_out(principal, done.user), invitation_queued=done.invitation_queued
    )


@router.post(
    "/users/{user_id}/invitation", response_model=InvitedOut, dependencies=limited("admin")
)
async def resend_invitation(
    user_id: UUID, principal: ManagesUsers, services: Services
) -> InvitedOut:
    sent = await service.resend_invitation(services, principal, user_id)
    return InvitedOut(
        user=_user_out(principal, sent.user), invitation_queued=sent.invitation_queued
    )


# --- Audit log (ID-35) ---------------------------------------------------------------------


class AuditEntryOut(_Out):
    id: int
    created_at: datetime
    actor_user_id: UUID | None
    action: str
    entity_table: str
    entity_id: str | None
    before: dict[str, Any] | None
    after: dict[str, Any] | None


@router.get("/admin/audit-log", response_model=Page[AuditEntryOut], dependencies=limited("admin"))
async def list_audit_log(
    query: Annotated[service.AuditQuery, Query()],
    principal: ManagesAgencies,
    services: Services,
    codec: Codec,
) -> Page[AuditEntryOut]:
    page = await service.list_audit(services, principal, query, codec)
    return Page[AuditEntryOut](
        items=[AuditEntryOut.model_validate(entry) for entry in page.items],
        next_cursor=page.next_cursor,
    )


class Widget(BaseModel):
    key: Literal[
        "agencies",
        "teams",
        "my_missions",
        "assessments",
        "dispatch",
        "audit_log",
        "users",
        "incident_map",
    ]
    row: Annotated[int, Field(ge=1, le=24)]
    column: Annotated[int, Field(ge=1, le=12)]


class Layout(BaseModel):
    accent: Literal["platform", "government", "police", "ems", "fire"]
    widgets: Annotated[list[Widget], Field(min_length=1, max_length=24)]
    layers: Annotated[
        list[Literal["cases", "routes", "hazards", "roads", "zones", "damage"]],
        Field(max_length=24),
    ]
    filters: dict[str, str]


class Preset(BaseModel):
    version: Annotated[int, Field(ge=1)]
    layout: Layout


@router.get("/view-presets/current", dependencies=limited("read"))
async def current_preset(principal: CurrentUser, services: Services) -> Preset:
    return Preset.model_validate(await service.current_preset(services, principal))
