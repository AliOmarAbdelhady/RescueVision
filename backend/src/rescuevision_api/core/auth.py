"""Who is calling: the session credential, the browser origin rule, and the ``Principal``.

A request presents exactly one credential: ``Authorization: Bearer <token>``
(the mobile app) or the ``__Host-rv_session`` cookie (the web console). A
bearer header wins, and a malformed one is refused rather than ignored. Each
credential only works for its own kind of session, so a web token cannot be
replayed as a bearer token and the other way round.

Cookie writes must come from the console itself: ``Origin`` equal to the
configured console origin and ``Sec-Fetch-Site: same-origin``, or 403 (07,
"CSRF and browser rules"). Bearer requests are not cookie-based and skip it.

Resolving the session runs in its own short transaction and commits before the
request's unit of work, because it takes the user's session lock (MIG-04). The
profile and permissions are then read once under the user's own RLS identity.
"""

from __future__ import annotations

import asyncio
from collections.abc import Awaitable, Callable
from dataclasses import dataclass, field
from typing import TYPE_CHECKING, Annotated, Final, Literal, cast, get_args
from uuid import UUID

from fastapi import Depends, Request
from sqlalchemy import text

from rescuevision_api.core import tokens
from rescuevision_api.core.background import BackgroundRunner
from rescuevision_api.core.errors import ForbiddenError, UnauthenticatedError
from rescuevision_api.core.throttle import FailureCounter

if TYPE_CHECKING:
    from pydantic import SecretStr

    from rescuevision_api.core.email import EmailSender
    from rescuevision_api.core.passwords import PasswordHasher
    from rescuevision_api.core.uow import Database

SESSION_COOKIE: Final = "__Host-rv_session"
AUTH_STATE_KEY: Final = "auth"
UNSAFE_METHODS: Final = frozenset({"POST", "PUT", "PATCH", "DELETE"})
PLATFORM_ADMIN: Final = "PLATFORM_ADMIN"

# The permission codes of database/seed/01_reference_data.sql; a test keeps
# them equal to the permissions table.
Permission = Literal[
    "agency.manage",
    "model.manage",
    "rule.manage",
    "user.manage",
    "team.manage",
    "incident.create",
    "incident.invite",
    "incident.view",
    "incident.assign",
    "mission.create",
    "mission.assign",
    "mission.update_status",
    "imagery.upload",
    "analysis.run",
    "assessment.review",
    "assessment.propose",
    "cost.edit_profile",
    "route.plan",
    "case.verify",
    "case.triage",
    "case.update",
    "citizen.block",
    "hazard.report",
    "alert.resolve",
    "sos.raise",
    "sos.respond",
    "position.share",
    "report.generate",
    "report.approve",
    "report.share",
]
KNOWN_PERMISSIONS: Final[frozenset[str]] = frozenset(get_args(Permission))
ClientKind = Literal["WEB", "MOBILE"]

_RESOLVE = text("SELECT * FROM platform.resolve_session(:session, :access_hash)")
_PROFILE = text(
    "SELECT u.id, u.agency_id, a.name AS agency_name, u.role_code, u.full_name,"
    " u.email::text AS email, u.phone,platform.mfa_enabled(u.id) AS mfa_enabled,"
    " ARRAY(SELECT rp.permission_code FROM role_permissions rp"
    "       WHERE rp.role_code = u.role_code ORDER BY rp.permission_code) AS permissions"
    " FROM users u LEFT JOIN agencies a ON a.id = u.agency_id"
    " WHERE u.id = :user_id AND u.status = 'ACTIVE' AND u.deleted_at IS NULL"
)


@dataclass(frozen=True, slots=True)
class AuthServices:
    """What sign-in needs, built once at startup and kept on ``app.state``."""

    db: Database
    tokens: tokens.TokenHasher
    passwords: PasswordHasher
    email: EmailSender
    console_origin: str
    # Waits before answering a failed sign-in; tests replace it.
    sleep: Callable[[float], Awaitable[None]] = field(default=asyncio.sleep)
    # Recent failures per e-mail, for the progressive delay.
    failures: FailureCounter = field(default_factory=FailureCounter)
    # Work after the response (the password-reset e-mail).
    background: BackgroundRunner = field(default_factory=BackgroundRunner)
    dev_fixed_mfa_code: SecretStr | None = field(default=None, repr=False)


@dataclass(frozen=True, slots=True)
class Principal:
    """The signed-in staff user of one request, loaded once (B4)."""

    user_id: UUID
    session_id: UUID
    client_kind: ClientKind
    agency_id: UUID | None
    agency_name: str | None
    role_code: str
    full_name: str
    email: str
    phone: str | None
    permissions: frozenset[str]
    mfa_enabled: bool = False

    def can(self, permission: Permission) -> bool:
        return permission in self.permissions

    @property
    def is_platform_admin(self) -> bool:
        return self.role_code == PLATFORM_ADMIN


def auth_services(request: Request) -> AuthServices:
    return cast("AuthServices", getattr(request.app.state, AUTH_STATE_KEY))


def require_same_origin(request: Request, console_origin: str) -> None:
    """Refuse a browser write that did not come from the console (CSRF)."""
    if (
        request.headers.get("origin") != console_origin
        or request.headers.get("sec-fetch-site") != "same-origin"
    ):
        raise ForbiddenError("origin_not_allowed")


def presented_credential(request: Request) -> tuple[str, ClientKind]:
    """The raw token and the kind of session it may open, or 401."""
    header = request.headers.get("authorization")
    if header is not None:
        scheme, _, value = header.partition(" ")
        if scheme.lower() != "bearer" or not value.strip():
            raise UnauthenticatedError
        return value.strip(), "MOBILE"
    cookie = request.cookies.get(SESSION_COOKIE)
    if cookie is None:
        raise UnauthenticatedError
    return cookie, "WEB"


async def current_principal(request: Request) -> Principal:
    """FastAPI dependency: the signed-in staff user, or 401 (403 for a cross-site write)."""
    services = auth_services(request)
    raw, kind = presented_credential(request)
    if kind == "WEB" and request.method in UNSAFE_METHODS:
        require_same_origin(request, services.console_origin)
    presented = tokens.parse(raw)
    if presented is None:
        raise UnauthenticatedError
    async with services.db.pre_identity() as session:
        row = (
            await session.execute(
                _RESOLVE,
                {
                    "session": presented.row_id,
                    "access_hash": services.tokens.hash(presented.secret),
                },
            )
        ).one_or_none()
    if row is None or row.client_kind != kind:
        raise UnauthenticatedError
    user_id = cast("UUID", row.user_id)
    async with services.db.as_user(user_id) as session:
        profile = (await session.execute(_PROFILE, {"user_id": user_id})).one_or_none()
    if profile is None:
        raise UnauthenticatedError
    if (
        not profile.mfa_enabled
        and profile.role_code in {"PLATFORM_ADMIN", "AGENCY_ADMIN", "COMMANDER"}
        and (request.method, request.url.path)
        not in {
            ("GET", "/api/v1/me"),
            ("POST", "/api/v1/me/mfa/enroll"),
            ("POST", "/api/v1/me/mfa/confirm"),
            ("POST", "/api/v1/auth/logout"),
        }
    ):
        raise ForbiddenError("mfa_enrollment_required")
    return Principal(
        mfa_enabled=profile.mfa_enabled,
        user_id=user_id,
        session_id=presented.row_id,
        client_kind=kind,
        agency_id=profile.agency_id,
        agency_name=profile.agency_name,
        role_code=profile.role_code,
        full_name=profile.full_name,
        email=profile.email,
        phone=profile.phone,
        permissions=frozenset(profile.permissions),
    )


@dataclass(frozen=True, slots=True)
class RequirePermission:
    """The route dependency ``require`` returns; the route matrix reads ``permission``."""

    permission: Permission
    alternate: Permission | None = None

    async def __call__(
        self, principal: Annotated[Principal, Depends(current_principal)]
    ) -> Principal:
        if not principal.can(self.permission) and not (
            self.alternate and principal.can(self.alternate)
        ):
            raise ForbiddenError("permission_denied")
        return principal


def require(permission: Permission) -> RequirePermission:
    """FastAPI dependency: the signed-in user if their role grants ``permission``.

    No session is 401; a role without the permission is 403 ``permission_denied``.
    The incident and the object are checked by the service (``core.access``), in
    the same transaction as the change. An unknown permission fails when the
    route is declared, not on every request (the type already says so to mypy).
    """
    if permission not in KNOWN_PERMISSIONS:
        msg = f"unknown permission {permission!r}: see Permission"
        raise ValueError(msg)
    return RequirePermission(permission)
