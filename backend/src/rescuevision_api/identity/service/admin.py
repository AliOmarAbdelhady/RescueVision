"""Agency and user administration and the audit log (step 3.1, UC-16, UC-18).

The database is the wall: RLS, the users and agencies column guards (OD-36)
and the MIG-20 functions refuse anything this module lets through by mistake.
The checks here come first so that each refusal gets its own status and code:

- Anyone signed in may list agencies and roles, and see the users RLS shows
  them (their own agency and the agencies they share an incident with). A
  user's e-mail, phone and last sign-in are shown only to the user, to whoever
  manages them, and to the platform admin.
- A user is managed by the platform admin, or by a holder of ``user.manage``
  in the user's own agency when the user is not a platform admin.
- Only ``agency.manage`` (the platform admin) creates agencies, changes their
  type or turns them off. An agency admin edits the name, phone, jurisdiction
  and parent of their own agency only.
- Nobody suspends themself or changes their own role, so an agency is never
  left without the admin who made the change. Suspension ends every session
  and every unused link at once; reactivation clears the lockout, and a user
  who never set a password goes back to INVITED with a new invitation.
"""

from __future__ import annotations

import json
from dataclasses import dataclass, field
from typing import Annotated, Any, Final, Literal, Self
from uuid import UUID

from pydantic import AwareDatetime, Field, model_validator
from sqlalchemy.ext.asyncio import AsyncSession

from rescuevision_api.core import tokens
from rescuevision_api.core.auth import PLATFORM_ADMIN, AuthServices, Principal
from rescuevision_api.core.email import EmailMessage
from rescuevision_api.core.errors import (
    ConflictError,
    ForbiddenError,
    InvalidInputError,
    NotFoundError,
)
from rescuevision_api.core.inputs import Code
from rescuevision_api.core.logging import get_logger
from rescuevision_api.core.pagination import (
    CursorCodec,
    Page,
    PageQuery,
    Position,
    page_of,
    position,
)
from rescuevision_api.identity import repository as sign_in_repo
from rescuevision_api.identity.repository import admin as repo

log = get_logger(__name__)

# The rows the router turns into responses.
AgencyRow = repo.AgencyRow
UserRow = repo.UserRow

AgencyType = Literal["GOVERNMENT", "POLICE", "EMS", "FIRE"]
UserStatus = Literal["INVITED", "ACTIVE", "SUSPENDED"]
AgencySort = Literal["name", "-created_at"]
UserSort = Literal["-created_at", "created_at"]
PLATFORM_SCOPE: Final = "PLATFORM"
# An audited row's id: a UUID, a number, or "incident/agency" pairs.
ENTITY_ID: Final = r"^[A-Za-z0-9/_.:-]+$"
# The fields only agency.manage may change (OD-36).
PLATFORM_ONLY_AGENCY_FIELDS: Final = frozenset({"agency_type", "is_active"})


# --- Who may do what ------------------------------------------------------------------


def manages(principal: Principal, agency_id: UUID | None, role_code: str) -> bool:
    """The rule of users_agency_admin and platform.may_manage_user."""
    if principal.is_platform_admin:
        return True
    return (
        principal.can("user.manage")
        and agency_id is not None
        and agency_id == principal.agency_id
        and role_code != PLATFORM_ADMIN
    )


def sees_contact(principal: Principal, user: repo.UserRow) -> bool:
    return user.id == principal.user_id or manages(principal, user.agency_id, user.role_code)


# --- Roles ------------------------------------------------------------------------------


async def roles(
    services: AuthServices, principal: Principal
) -> tuple[list[repo.RoleRow], list[repo.PermissionRow]]:
    async with services.db.as_user(principal.user_id) as session:
        return await repo.roles(session)


# --- Agencies ---------------------------------------------------------------------------


class AgencyQuery(PageQuery):
    agency_type: AgencyType | None = None
    is_active: bool | None = None
    sort: AgencySort = "name"


def _agency_position(row: repo.AgencyRow, sort: AgencySort) -> Position:
    return Position(row.name if sort == "name" else row.created_at, row.id)


async def list_agencies(
    services: AuthServices, principal: Principal, query: AgencyQuery, codec: CursorCodec
) -> Page[repo.AgencyRow]:
    scope = query.scope("agencies.list", actor=principal.user_id)
    async with services.db.as_user(principal.user_id) as session:
        rows = await repo.list_agencies(
            session,
            repo.AGENCY_SORTS[query.sort],
            position(query, scope, codec),
            query.limit,
            repo.AgencyFilter(query.agency_type, query.is_active),
        )
    return page_of(
        rows,
        query=query,
        scope=scope,
        codec=codec,
        position_of=lambda row: _agency_position(row, query.sort),
    )


async def get_agency(
    services: AuthServices, principal: Principal, agency_id: UUID
) -> repo.AgencyRow:
    async with services.db.as_user(principal.user_id) as session:
        found = await repo.get_agency(session, agency_id)
    if found is None:
        raise NotFoundError("agency_not_found")
    return found


@dataclass(frozen=True, slots=True)
class NewAgency:
    name: str
    agency_type: AgencyType
    parent_agency_id: UUID | None = None
    jurisdiction: str | None = None  # GeoJSON MultiPolygon
    phone: str | None = None


async def _check_area(session: AsyncSession, geojson: str | None) -> None:
    if geojson is not None and not await repo.geometry_is_valid(session, geojson):
        raise InvalidInputError("invalid_geometry")


def _agency_refusal(err: repo.RefusedError) -> Exception:
    if isinstance(err, repo.DuplicateError):
        return ConflictError("agency_name_taken")
    if isinstance(err, repo.MissingReferenceError):
        return InvalidInputError("agency_parent_unknown")
    if isinstance(err, repo.CheckFailedError):
        return ConflictError("agency_parent_loop")
    return ForbiddenError("agency_not_managed")


async def create_agency(
    services: AuthServices, principal: Principal, new: NewAgency
) -> repo.AgencyRow:
    async with services.db.as_user(principal.user_id) as session:
        await _check_area(session, new.jurisdiction)
        try:
            agency_id = await repo.create_agency(
                session,
                {
                    "name": new.name,
                    "agency_type": new.agency_type,
                    "parent_agency_id": new.parent_agency_id,
                    "jurisdiction": new.jurisdiction,
                    "phone": new.phone,
                },
            )
        except repo.RefusedError as err:
            raise _agency_refusal(err) from None
        created = await repo.get_agency(session, agency_id)
    if created is None:
        msg = "the new agency is not readable by its creator"
        raise RuntimeError(msg)
    log.info("agency_created", agency_id=str(agency_id))
    return created


def _check_agency_edit(principal: Principal, agency_id: UUID, changes: dict[str, Any]) -> None:
    """Without agency.manage: one's own agency, and not its type or state (OD-36)."""
    if principal.can("agency.manage"):
        return
    if agency_id != principal.agency_id:
        raise ForbiddenError("agency_not_managed")
    if changes.keys() & PLATFORM_ONLY_AGENCY_FIELDS:
        raise ForbiddenError("agency_field_forbidden")


async def update_agency(
    services: AuthServices, principal: Principal, agency_id: UUID, changes: dict[str, Any]
) -> repo.AgencyRow:
    """``changes`` holds only the fields the caller sent (a null clears a field)."""
    async with services.db.as_user(principal.user_id) as session:
        if await repo.get_agency(session, agency_id) is None:
            raise NotFoundError("agency_not_found")
        _check_agency_edit(principal, agency_id, changes)
        if changes.get("parent_agency_id") == agency_id:
            raise ConflictError("agency_parent_loop")
        await _check_area(session, changes.get("jurisdiction"))
        if changes:
            try:
                updated = await repo.update_agency(session, agency_id, changes)
            except repo.NotAllowedError:
                raise ForbiddenError("agency_field_forbidden") from None
            except repo.RefusedError as err:
                raise _agency_refusal(err) from None
            if not updated:
                raise ForbiddenError("agency_not_managed")
        found = await repo.get_agency(session, agency_id)
    if found is None:
        raise NotFoundError("agency_not_found")
    return found


# --- Users ------------------------------------------------------------------------------


class UserQuery(PageQuery):
    agency_id: UUID | None = None
    role_code: Code | None = None
    status: UserStatus | None = None
    on_team: bool | None = Field(
        default=None,
        description="true: only users on an active team; false: only users on none.",
    )
    sort: UserSort = "-created_at"


async def list_users(
    services: AuthServices, principal: Principal, query: UserQuery, codec: CursorCodec
) -> Page[repo.UserRow]:
    scope = query.scope("users.list", actor=principal.user_id)
    async with services.db.as_user(principal.user_id) as session:
        rows = await repo.list_users(
            session,
            repo.USER_SORTS[query.sort],
            position(query, scope, codec),
            query.limit,
            repo.UserFilter(query.agency_id, query.role_code, query.status, query.on_team),
        )
    return page_of(
        rows,
        query=query,
        scope=scope,
        codec=codec,
        position_of=lambda row: Position(row.created_at, row.id),
    )


async def get_user(services: AuthServices, principal: Principal, user_id: UUID) -> repo.UserRow:
    async with services.db.as_user(principal.user_id) as session:
        found = await repo.get_user(session, user_id)
    if found is None:
        raise NotFoundError("user_not_found")
    return found


async def _managed_user(session: AsyncSession, principal: Principal, user_id: UUID) -> repo.UserRow:
    """The user, visible and managed by the caller: else 404 or 403."""
    found = await repo.get_user(session, user_id)
    if found is None:
        raise NotFoundError("user_not_found")
    if not manages(principal, found.agency_id, found.role_code):
        raise ForbiddenError("user_not_managed")
    return found


async def _check_role(
    session: AsyncSession, principal: Principal, role_code: str, agency_id: UUID | None
) -> None:
    """The role exists, the caller may give it, and it fits the user's agency."""
    scope = await repo.role_scope(session, role_code)
    if scope is None:
        raise InvalidInputError("role_unknown")
    if scope == PLATFORM_SCOPE and not principal.is_platform_admin:
        raise ForbiddenError("role_not_assignable")
    if (scope == PLATFORM_SCOPE) != (agency_id is None):
        raise InvalidInputError("role_scope_mismatch")


@dataclass(frozen=True, slots=True)
class Invitation:
    full_name: str
    email: str
    role_code: str
    agency_id: UUID | None = None
    phone: str | None = None
    job_title: str | None = None
    badge_number: str | None = None


@dataclass(frozen=True, slots=True)
class Invited:
    user: repo.UserRow
    # False when the e-mail could not be queued (the server is busy): resend it.
    invitation_queued: bool


def _detail(**values: str) -> str:
    return json.dumps(values, separators=(",", ":"), sort_keys=True)


async def _issue_invitation(services: AuthServices, session: AsyncSession, user_id: UUID) -> str:
    """A new single-use invitation link for an INVITED user (replaces older ones)."""
    secret = tokens.new_secret()
    try:
        token_id = await sign_in_repo.issue_action_token(
            session, user_id, "INVITE", services.tokens.hash(secret)
        )
    except sign_in_repo.ActionTokenRefusedError:
        raise ConflictError("user_not_invited") from None
    # The audit row's actor is the signed-in inviter.
    await sign_in_repo.write_security_audit(session, "INVITATION_SENT", user_id, None)
    return f"{services.console_origin}/accept-invitation#token={tokens.compose(token_id, secret)}"


def _queue_invitation(services: AuthServices, email: str, link: str) -> bool:
    """Send after the commit, off the request; False when the queue is full."""
    message = EmailMessage(to=email, template="invitation", params={"link": link})
    return services.background.spawn("invitation_email", lambda: services.email.send(message))


async def _invitation_agency(
    session: AsyncSession, principal: Principal, invitation: Invitation, scope: str
) -> UUID | None:
    if scope == PLATFORM_SCOPE:
        return invitation.agency_id
    agency_id = invitation.agency_id or principal.agency_id
    if agency_id is None:
        raise InvalidInputError("agency_required")
    if not principal.is_platform_admin and agency_id != principal.agency_id:
        raise ForbiddenError("agency_not_managed")
    agency = await repo.get_agency(session, agency_id)
    if agency is None:
        raise InvalidInputError("agency_unknown")
    if not agency.is_active:
        raise ConflictError("agency_inactive")
    return agency_id


async def invite_user(
    services: AuthServices, principal: Principal, invitation: Invitation
) -> Invited:
    async with services.db.as_user(principal.user_id) as session:
        scope = await repo.role_scope(session, invitation.role_code)
        if scope is None:
            raise InvalidInputError("role_unknown")
        agency_id = await _invitation_agency(session, principal, invitation, scope)
        await _check_role(session, principal, invitation.role_code, agency_id)
        try:
            user_id = await repo.insert_user(
                session,
                {
                    "agency_id": agency_id,
                    "role_code": invitation.role_code,
                    "full_name": invitation.full_name,
                    "email": invitation.email,
                    "phone": invitation.phone,
                    "job_title": invitation.job_title,
                    "badge_number": invitation.badge_number,
                },
            )
        except repo.DuplicateError:
            raise ConflictError("email_taken") from None
        except repo.NotAllowedError:
            raise ForbiddenError("agency_not_managed") from None
        link = await _issue_invitation(services, session, user_id)
        user = await repo.get_user(session, user_id)
    if user is None:
        msg = "the invited user is not readable by the inviter"
        raise RuntimeError(msg)
    log.info("user_invited", user_id=str(user_id))
    return Invited(user, _queue_invitation(services, invitation.email, link))


async def resend_invitation(services: AuthServices, principal: Principal, user_id: UUID) -> Invited:
    async with services.db.as_user(principal.user_id) as session:
        user = await _managed_user(session, principal, user_id)
        if user.status != "INVITED":
            raise ConflictError("user_not_invited")
        link = await _issue_invitation(services, session, user_id)
    return Invited(user, _queue_invitation(services, user.email, link))


@dataclass(frozen=True, slots=True)
class UserChange:
    """Only the fields the caller sent; a null clears an optional field."""

    values: dict[str, Any] = field(default_factory=dict)


async def update_user(
    services: AuthServices, principal: Principal, user_id: UUID, change: UserChange
) -> repo.UserRow:
    values = change.values
    async with services.db.as_user(principal.user_id) as session:
        user = await _managed_user(session, principal, user_id)
        role = values.get("role_code")
        if role is not None and role != user.role_code:
            if user_id == principal.user_id:
                raise ConflictError("cannot_change_own_role")
            await _check_role(session, principal, role, user.agency_id)
        if values:
            try:
                updated = await repo.update_user(session, user_id, values)
            except repo.NotAllowedError:
                raise ForbiddenError("user_not_managed") from None
            except repo.CheckFailedError:
                raise InvalidInputError("role_scope_mismatch") from None
            if not updated:
                raise ForbiddenError("user_not_managed")
        found = await repo.get_user(session, user_id)
    if found is None:
        raise NotFoundError("user_not_found")
    return found


@dataclass(frozen=True, slots=True)
class Suspended:
    user: repo.UserRow
    sessions_ended: int


async def suspend_user(services: AuthServices, principal: Principal, user_id: UUID) -> Suspended:
    async with services.db.as_user(principal.user_id) as session:
        await _managed_user(session, principal, user_id)
        if user_id == principal.user_id:
            raise ConflictError("cannot_suspend_self")
        try:
            ended = await repo.suspend(session, user_id)
        except repo.WrongStateError:
            raise ConflictError("user_already_suspended") from None
        except repo.UnknownUserError:
            raise NotFoundError("user_not_found") from None
        except repo.NotAllowedError:
            raise ForbiddenError("user_not_managed") from None
        await sign_in_repo.write_security_audit(
            session, "SESSIONS_REVOKED", user_id, _detail(reason="suspended")
        )
        found = await repo.get_user(session, user_id)
    if found is None:
        raise NotFoundError("user_not_found")
    log.info("user_suspended", user_id=str(user_id), sessions_ended=ended)
    return Suspended(found, ended)


@dataclass(frozen=True, slots=True)
class Reactivated:
    user: repo.UserRow
    # Set when the user never chose a password: a new invitation was issued.
    invitation_queued: bool | None


async def reactivate_user(
    services: AuthServices, principal: Principal, user_id: UUID
) -> Reactivated:
    link: str | None = None
    async with services.db.as_user(principal.user_id) as session:
        await _managed_user(session, principal, user_id)
        try:
            status = await repo.reactivate(session, user_id)
        except repo.WrongStateError:
            raise ConflictError("user_not_suspended") from None
        except repo.UnknownUserError:
            raise NotFoundError("user_not_found") from None
        except repo.NotAllowedError:
            raise ForbiddenError("user_not_managed") from None
        if status == "INVITED":
            link = await _issue_invitation(services, session, user_id)
        found = await repo.get_user(session, user_id)
    if found is None:
        raise NotFoundError("user_not_found")
    log.info("user_reactivated", user_id=str(user_id), status=status)
    queued = _queue_invitation(services, found.email, link) if link is not None else None
    return Reactivated(found, queued)


# --- Audit log --------------------------------------------------------------------------


class AuditQuery(PageQuery):
    """Newest first. ``since`` is inclusive and ``until`` exclusive; both need a
    time zone, and a range must not be empty."""

    entity_table: Code | None = None
    entity_id: Annotated[str | None, Field(min_length=1, max_length=200, pattern=ENTITY_ID)] = None
    actor_user_id: UUID | None = None
    action: Code | None = None
    since: AwareDatetime | None = None
    until: AwareDatetime | None = None

    @model_validator(mode="after")
    def _range_not_empty(self) -> Self:
        if self.since is not None and self.until is not None and self.since >= self.until:
            msg = "since must be before until"
            raise ValueError(msg)
        return self


async def list_audit(
    services: AuthServices, principal: Principal, query: AuditQuery, codec: CursorCodec
) -> Page[repo.AuditRow]:
    scope = query.scope("audit_log.list", actor=principal.user_id)
    async with services.db.as_user(principal.user_id) as session:
        rows = await repo.list_audit(
            session,
            position(query, scope, codec),
            query.limit,
            repo.AuditFilter(
                query.entity_table,
                query.entity_id,
                query.actor_user_id,
                query.action,
                query.since,
                query.until,
            ),
        )
    return page_of(
        rows,
        query=query,
        scope=scope,
        codec=codec,
        position_of=lambda row: Position(row.id, row.id),
    )


async def current_preset(services: AuthServices, principal: Principal) -> dict[str, Any]:
    async with services.db.as_user(principal.user_id) as session:
        preset = await repo.current_preset(session)
    if preset is None:
        raise NotFoundError("preset_not_found")
    return preset
