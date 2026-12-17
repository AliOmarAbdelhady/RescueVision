"""Parameterised SQLAlchemy queries for this domain; never commits (B1).

Sign-in goes only through the narrow ``SECURITY DEFINER`` functions of MIG-04:
the API never reads or writes session, lockout or token rows itself. Each call
is one whole statement with bound arguments, the shape the identity guard lets
through before a user is known (step 2.1).
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime
from typing import Any, Final, Literal, cast
from uuid import UUID

from sqlalchemy import text
from sqlalchemy.exc import DBAPIError
from sqlalchemy.ext.asyncio import AsyncSession

ClientKind = Literal["WEB", "MOBILE"]
SecurityAction = Literal[
    "LOGIN_SUCCEEDED",
    "LOGIN_FAILED",
    "LOCKED_OUT",
    "LOGGED_OUT",
    "SESSIONS_REVOKED",
    "REFRESH_REUSED",
    "PASSWORD_RESET_REQUESTED",
    "PASSWORD_RESET",
    "INVITATION_SENT",
    "INVITATION_ACCEPTED",
    "MFA_FAILED",
    "MFA_ENABLED",
]
# 28000: the database refused the sign-in (inactive user, locked account).
_SIGN_IN_REFUSED: Final = "28000"

_GET_LOGIN = text("SELECT * FROM app.get_login(CAST(:email AS citext))")
_LOGIN_STATE = text("SELECT * FROM platform.login_state(:user_id)")
_RECORD = text("SELECT * FROM platform.record_login_result(:user_id, :ok)")
_CREATE = text(
    "SELECT * FROM platform.create_session(:user_id, :kind, :access_hash, :refresh_hash, :device)"
)
_ROTATE = text(
    "SELECT * FROM platform.rotate_session(:session, :refresh_hash, :new_access, :new_refresh)"
)
_REVOKE = text("SELECT platform.revoke_session(:session)")
_REVOKE_ALL = text("SELECT platform.revoke_user_sessions(:user_id)")
_ISSUE = text("SELECT * FROM platform.issue_action_token(:user_id, :purpose, :token_hash)")
_ACCEPT = text("SELECT platform.accept_invitation(:token, :token_hash, :password_hash)")
_RESET = text("SELECT platform.reset_password(:token, :token_hash, :password_hash)")
_AUDIT = text("SELECT platform.write_security_audit(:action, :user_id, CAST(:detail AS jsonb))")
_UPDATE_PROFILE = text(
    "UPDATE users SET full_name = coalesce(:full_name, full_name),"
    " phone = CASE WHEN :set_phone THEN :phone ELSE phone END"
    " WHERE id = :user_id RETURNING full_name, phone"
)
_SET_PASSWORD = text(
    "UPDATE users SET password_hash = :password_hash WHERE id = :user_id RETURNING id"
)
_NOT_ALLOWED = "42501"


class SignInRefusedError(Exception):
    """The database refused to record a success or open a session."""


class ActionTokenRefusedError(Exception):
    """The database refused to issue the token: the user is in the wrong state,
    or the caller may not invite them (SQLSTATE 42501)."""


class UserGoneError(Exception):
    """The user stopped being active during the request: RLS hid their row, or
    a session function refused (SQLSTATE 42501)."""


@dataclass(frozen=True, slots=True)
class Login:
    user_id: UUID
    password_hash: str
    status: str


@dataclass(frozen=True, slots=True)
class SessionRequest:
    """A session to open: token hashes only, never the tokens."""

    user_id: UUID
    kind: ClientKind
    access_hash: str
    refresh_hash: str | None
    device: str | None


@dataclass(frozen=True, slots=True)
class LoginState:
    failed_logins: int
    locked_until: datetime | None


@dataclass(frozen=True, slots=True)
class LoginResult:
    failed_logins: int
    locked_until: datetime | None
    just_locked: bool  # this result set the lock (decided under the user lock)


@dataclass(frozen=True, slots=True)
class NewSession:
    session_id: UUID
    access_expires_at: datetime
    idle_expires_at: datetime | None
    expires_at: datetime


@dataclass(frozen=True, slots=True)
class Rotation:
    session_id: UUID | None
    access_expires_at: datetime | None
    expires_at: datetime | None
    reused: bool


def _refused(err: DBAPIError) -> bool:
    return getattr(err.orig, "sqlstate", None) == _SIGN_IN_REFUSED


async def get_login(session: AsyncSession, email: str) -> Login | None:
    row = (await session.execute(_GET_LOGIN, {"email": email})).one_or_none()
    if row is None:
        return None
    return Login(cast("UUID", row.user_id), row.password_hash, str(row.status))


async def login_state(session: AsyncSession, user_id: UUID) -> LoginState:
    row = (await session.execute(_LOGIN_STATE, {"user_id": user_id})).one()
    return LoginState(int(row.failed_logins), row.locked_until)


async def record_login_result(session: AsyncSession, user_id: UUID, *, ok: bool) -> LoginResult:
    try:
        row = (await session.execute(_RECORD, {"user_id": user_id, "ok": ok})).one()
    except DBAPIError as err:
        if _refused(err):
            raise SignInRefusedError from err
        raise
    return LoginResult(int(row.failed_logins), row.locked_until, bool(row.just_locked))


async def create_session(session: AsyncSession, request: SessionRequest) -> NewSession:
    params: dict[str, Any] = {
        "user_id": request.user_id,
        "kind": request.kind,
        "access_hash": request.access_hash,
        "refresh_hash": request.refresh_hash,
        "device": request.device,
    }
    try:
        row = (await session.execute(_CREATE, params)).one()
    except DBAPIError as err:
        if _refused(err):
            raise SignInRefusedError from err
        raise
    return NewSession(row.session_id, row.access_expires_at, row.idle_expires_at, row.expires_at)


async def rotate_session(
    session: AsyncSession, session_id: UUID, refresh_hash: str, new_access: str, new_refresh: str
) -> Rotation | None:
    row = (
        await session.execute(
            _ROTATE,
            {
                "session": session_id,
                "refresh_hash": refresh_hash,
                "new_access": new_access,
                "new_refresh": new_refresh,
            },
        )
    ).one_or_none()
    if row is None:
        return None
    return Rotation(row.session_id, row.access_expires_at, row.expires_at, bool(row.reused))


async def revoke_session(session: AsyncSession, session_id: UUID) -> bool:
    return bool(await session.scalar(_REVOKE, {"session": session_id}))


async def revoke_user_sessions(session: AsyncSession, user_id: UUID) -> int:
    try:
        return int(await session.scalar(_REVOKE_ALL, {"user_id": user_id}) or 0)
    except DBAPIError as err:
        if getattr(err.orig, "sqlstate", None) == _NOT_ALLOWED:
            raise UserGoneError from err
        raise


async def issue_action_token(
    session: AsyncSession, user_id: UUID, purpose: str, token_hash: str
) -> UUID:
    try:
        row = (
            await session.execute(
                _ISSUE, {"user_id": user_id, "purpose": purpose, "token_hash": token_hash}
            )
        ).one()
    except DBAPIError as err:
        if getattr(err.orig, "sqlstate", None) == _NOT_ALLOWED:
            raise ActionTokenRefusedError from err
        raise
    return cast("UUID", row.token_id)


async def accept_invitation(
    session: AsyncSession, token_id: UUID, token_hash: str, password_hash: str
) -> UUID | None:
    params = {"token": token_id, "token_hash": token_hash, "password_hash": password_hash}
    return cast("UUID | None", await session.scalar(_ACCEPT, params))


async def reset_password(
    session: AsyncSession, token_id: UUID, token_hash: str, password_hash: str
) -> UUID | None:
    params = {"token": token_id, "token_hash": token_hash, "password_hash": password_hash}
    return cast("UUID | None", await session.scalar(_RESET, params))


async def write_security_audit(
    session: AsyncSession, action: SecurityAction, user_id: UUID | None, detail: str | None
) -> None:
    """``detail`` is a JSON object as text (never personal data or secrets)."""
    await session.execute(_AUDIT, {"action": action, "user_id": user_id, "detail": detail})


async def update_profile(
    session: AsyncSession,
    user_id: UUID,
    *,
    full_name: str | None,
    set_phone: bool,
    phone: str | None,
) -> tuple[str, str | None]:
    """The stored name and phone after the change, as the database has them."""
    row = (
        await session.execute(
            _UPDATE_PROFILE,
            {"user_id": user_id, "full_name": full_name, "set_phone": set_phone, "phone": phone},
        )
    ).one_or_none()
    if row is None:
        raise UserGoneError
    return str(row.full_name), row.phone


async def set_password_hash(session: AsyncSession, user_id: UUID, password_hash: str) -> None:
    updated = await session.scalar(
        _SET_PASSWORD, {"user_id": user_id, "password_hash": password_hash}
    )
    if updated is None:
        raise UserGoneError
