"""Business rules and the transaction; the only module other domains may import (B1).

Staff sign-in (step 2.2, ID-01 and ID-03 to ID-09). Rules that matter here:

- An unknown e-mail, a wrong password and a locked account with a wrong
  password all give the same 401 ``invalid_credentials`` after the same
  Argon2id work, so the answer reveals nothing (NFR-SC-01). Only someone who
  knows the password learns that the account is locked or not active.
- Failures of active accounts are recorded in their own committed
  transaction before the answer (the lockout). Invited and suspended accounts
  are never locked, so nobody can lock an invitation before it is accepted.
- Each failure after the third for the same e-mail waits longer before
  answering (07, "Lockout"). The count lives in ``AuthServices.failures`` and
  treats unknown, inactive and active accounts alike, so the delay reveals
  nothing either. A wrong current password on ``PATCH /me`` counts as a failed
  sign-in, and a lockout there ends every session of the user.
- No transaction is open while a password is hashed.
- Tokens are created here, stored only as peppered hashes, and returned once.
"""

from __future__ import annotations

import json
from dataclasses import dataclass
from datetime import datetime
from typing import Final, Literal
from uuid import UUID

from sqlalchemy.ext.asyncio import AsyncSession

from rescuevision_api.core import tokens
from rescuevision_api.core.auth import AuthServices, Principal
from rescuevision_api.core.email import EmailMessage
from rescuevision_api.core.errors import ForbiddenError, InvalidInputError, UnauthenticatedError
from rescuevision_api.core.logging import get_logger
from rescuevision_api.core.passwords import policy_problem
from rescuevision_api.identity import repository as repo
from rescuevision_api.identity.service import mfa

ClientKind = Literal["WEB", "MOBILE"]
FREE_FAILURES: Final = 3
FIRST_DELAY_S: Final = 0.5
MAX_DELAY_S: Final = 8.0
_MAX_DOUBLINGS: Final = 16

log = get_logger(__name__)


def failure_delay(failed_logins: int) -> float:
    """Seconds to wait before answering a failed sign-in: none for the first
    three failures, then 0.5 s doubling up to 8 s."""
    if failed_logins <= FREE_FAILURES:
        return 0.0
    # The exponent is capped, so any count, however large, gives MAX_DELAY_S.
    doublings = min(failed_logins - FREE_FAILURES - 1, _MAX_DOUBLINGS)
    return min(FIRST_DELAY_S * float(1 << doublings), MAX_DELAY_S)


@dataclass(frozen=True, slots=True)
class IssuedSession:
    client_kind: ClientKind
    access_token: str
    refresh_token: str | None
    access_expires_at: datetime
    idle_expires_at: datetime | None
    expires_at: datetime


def _detail(**values: str | int) -> str:
    return json.dumps(values, separators=(",", ":"), sort_keys=True)


def _check_password_policy(password: str) -> None:
    problem = policy_problem(password)
    if problem is not None:
        raise InvalidInputError(problem)


def _failure_key(services: AuthServices, email: str) -> str:
    # A peppered hash: the counter never holds an address.
    return services.tokens.hash(f"sign-in:{email.strip().casefold()}")


async def _record_failure(
    services: AuthServices, login: repo.Login | None, detail: str | None = None
) -> bool:
    """Audit a failed password check and count it towards the lockout when the
    account is active. Returns whether this failure locked the account (a lock
    that was already in place is not counted again and not audited again)."""
    async with services.db.pre_identity() as session:
        if login is None:
            await repo.write_security_audit(session, "LOGIN_FAILED", None, detail)
            return False
        just_locked = False
        if login.status == "ACTIVE":
            result = await repo.record_login_result(session, login.user_id, ok=False)
            just_locked = result.just_locked
        await repo.write_security_audit(session, "LOGIN_FAILED", login.user_id, detail)
        if just_locked:
            await repo.write_security_audit(session, "LOCKED_OUT", login.user_id, detail)
    return just_locked


async def _wait_after_failure(services: AuthServices, email: str) -> None:
    await services.sleep(failure_delay(services.failures.fail(_failure_key(services, email))))


async def _refusal(
    services: AuthServices, email: str, login: repo.Login | None
) -> UnauthenticatedError:
    """Record a failed sign-in and wait the progressive delay; returns the error to raise."""
    await _record_failure(services, login)
    await _wait_after_failure(services, email)
    return UnauthenticatedError("invalid_credentials")


async def login(
    services: AuthServices,
    *,
    email: str,
    password: str,
    client_kind: ClientKind,
    device_info: str | None,
) -> IssuedSession | mfa.Challenge:
    async with services.db.pre_identity() as session:
        found = await repo.get_login(session, email)
    ok, rehashed = await services.passwords.verify(
        password, found.password_hash if found is not None else None
    )
    if found is None or not ok:
        raise await _refusal(services, email, found)
    services.failures.clear(_failure_key(services, email))
    if found.status != "ACTIVE":
        raise ForbiddenError("account_inactive")

    try:
        async with services.db.pre_identity() as session:
            challenge = await mfa.challenge(session, services, found.user_id, client_kind)
            if challenge is not None:
                return challenge
            issued = await _issue(session, services, found.user_id, client_kind, device_info)
    except (repo.SignInRefusedError, repo.ActionTokenRefusedError):
        raise ForbiddenError("account_locked") from None

    if rehashed is not None:
        try:
            async with services.db.as_user(found.user_id) as session:
                await repo.set_password_hash(session, found.user_id, rehashed)
        except repo.UserGoneError:
            # Suspended a moment ago: the new session will not resolve either.
            log.info("password_rehash_skipped")
    return issued


async def verify_mfa(services: AuthServices, proof: mfa.Proof) -> IssuedSession:
    try:
        async with services.db.pre_identity() as session:
            user = await mfa.verify(session, services, proof)
            if user is not None:
                return await _issue(session, services, user, proof.client, None)
    except repo.SignInRefusedError:
        raise ForbiddenError("account_locked") from None
    raise UnauthenticatedError("invalid_token")


async def _issue(
    session: AsyncSession,
    services: AuthServices,
    user_id: UUID,
    client_kind: ClientKind,
    device_info: str | None,
) -> IssuedSession:
    access_secret = tokens.new_secret()
    refresh_secret = tokens.new_secret() if client_kind == "MOBILE" else None
    await repo.record_login_result(session, user_id, ok=True)
    created = await repo.create_session(
        session,
        repo.SessionRequest(
            user_id=user_id,
            kind=client_kind,
            access_hash=services.tokens.hash(access_secret),
            refresh_hash=(
                services.tokens.hash(refresh_secret) if refresh_secret is not None else None
            ),
            device=device_info,
        ),
    )
    await repo.write_security_audit(
        session, "LOGIN_SUCCEEDED", user_id, _detail(client=client_kind)
    )
    return IssuedSession(
        client_kind=client_kind,
        access_token=tokens.compose(created.session_id, access_secret),
        refresh_token=(
            tokens.compose(created.session_id, refresh_secret)
            if refresh_secret is not None
            else None
        ),
        access_expires_at=created.access_expires_at,
        idle_expires_at=created.idle_expires_at,
        expires_at=created.expires_at,
    )


async def refresh(services: AuthServices, *, refresh_token: str) -> IssuedSession:
    presented = tokens.parse(refresh_token)
    if presented is None:
        raise UnauthenticatedError("invalid_token")
    access_secret, refresh_secret = tokens.new_secret(), tokens.new_secret()
    async with services.db.pre_identity() as session:
        rotated = await repo.rotate_session(
            session,
            presented.row_id,
            services.tokens.hash(presented.secret),
            services.tokens.hash(access_secret),
            services.tokens.hash(refresh_secret),
        )
    if (
        rotated is None
        or rotated.reused
        or rotated.session_id is None
        or rotated.access_expires_at is None
        or rotated.expires_at is None
    ):
        raise UnauthenticatedError("invalid_token")
    # A reused token has already revoked its family and been audited by the database.
    return IssuedSession(
        client_kind="MOBILE",
        access_token=tokens.compose(rotated.session_id, access_secret),
        refresh_token=tokens.compose(rotated.session_id, refresh_secret),
        access_expires_at=rotated.access_expires_at,
        idle_expires_at=None,
        expires_at=rotated.expires_at,
    )


async def logout(services: AuthServices, principal: Principal, *, all_sessions: bool) -> None:
    try:
        await _logout(services, principal, all_sessions=all_sessions)
    except repo.UserGoneError:
        # Suspended during the request: their sessions are already ended.
        raise UnauthenticatedError from None


async def _logout(services: AuthServices, principal: Principal, *, all_sessions: bool) -> None:
    async with services.db.as_user(principal.user_id) as session:
        if all_sessions:
            await repo.revoke_user_sessions(session, principal.user_id)
            await repo.write_security_audit(
                session, "SESSIONS_REVOKED", principal.user_id, _detail(reason="sign_out_all")
            )
        else:
            await repo.revoke_session(session, principal.session_id)
            await repo.write_security_audit(session, "LOGGED_OUT", principal.user_id, None)


async def accept_invitation(services: AuthServices, *, token: str, password: str) -> None:
    _check_password_policy(password)
    presented = tokens.parse(token)
    if presented is None:
        raise UnauthenticatedError("invalid_token")
    password_hash = await services.passwords.hash(password)
    async with services.db.pre_identity() as session:
        user = await repo.accept_invitation(
            session, presented.row_id, services.tokens.hash(presented.secret), password_hash
        )
        if user is not None:
            await repo.write_security_audit(session, "INVITATION_ACCEPTED", user, None)
    if user is None:
        raise UnauthenticatedError("invalid_token")


async def request_password_reset(services: AuthServices, *, email: str) -> None:
    """Send a reset link if an active account has this e-mail. The caller
    answers the same either way and runs this after the response is sent, so
    neither the answer nor its timing reveals whether the account exists."""
    async with services.db.pre_identity() as session:
        found = await repo.get_login(session, email)
        if found is None or found.status != "ACTIVE":
            return
        secret = tokens.new_secret()
        token_id = await repo.issue_action_token(
            session, found.user_id, "PASSWORD_RESET", services.tokens.hash(secret)
        )
        await repo.write_security_audit(session, "PASSWORD_RESET_REQUESTED", found.user_id, None)
    link = f"{services.console_origin}/reset-password#token={tokens.compose(token_id, secret)}"
    await services.email.send(
        EmailMessage(to=email, template="password_reset", params={"link": link})
    )


async def confirm_password_reset(services: AuthServices, *, token: str, password: str) -> None:
    _check_password_policy(password)
    presented = tokens.parse(token)
    if presented is None:
        raise UnauthenticatedError("invalid_token")
    password_hash = await services.passwords.hash(password)
    async with services.db.pre_identity() as session:
        user = await repo.reset_password(
            session, presented.row_id, services.tokens.hash(presented.secret), password_hash
        )
        if user is not None:
            await repo.write_security_audit(session, "PASSWORD_RESET", user, None)
    if user is None:
        raise UnauthenticatedError("invalid_token")


@dataclass(frozen=True, slots=True)
class ProfileChange:
    """What the caller asked to change; ``set_phone`` tells "clear" from "keep"."""

    full_name: str | None = None
    set_phone: bool = False
    phone: str | None = None
    current_password: str | None = None
    new_password: str | None = None


@dataclass(frozen=True, slots=True)
class ProfileResult:
    """The profile as stored after the change."""

    full_name: str
    phone: str | None
    signed_out: bool


async def update_me(
    services: AuthServices, principal: Principal, change: ProfileChange
) -> ProfileResult:
    """Update the caller's own profile. When the password changes, every
    session of the user ends (07, "Revocation") and ``signed_out`` is true."""
    try:
        return await _update_me(services, principal, change)
    except repo.UserGoneError:
        # Suspended or removed during the request.
        raise UnauthenticatedError from None


async def _check_current_password(
    services: AuthServices, principal: Principal, current_password: str
) -> None:
    async with services.db.as_user(principal.user_id) as session:
        found = await repo.get_login(session, principal.email)
        state = await repo.login_state(session, principal.user_id)
    if state.locked_until is not None:
        # While the account is locked nobody may test a password, from the
        # sign-in form or from here; the session itself stays (07, lockout).
        raise ForbiddenError("account_locked")
    ok, _ = await services.passwords.verify(
        current_password, found.password_hash if found is not None else None
    )
    if ok:
        services.failures.clear(_failure_key(services, principal.email))
        return
    # Someone holding the session is guessing the password: count it like a
    # failed sign-in, and a lockout ends every session.
    locked = await _record_failure(services, found, _detail(reason="wrong_current_password"))
    if locked:
        # End every session before the delay: a client that disconnects during
        # the wait must not keep a session that this failure ended.
        async with services.db.as_user(principal.user_id) as session:
            await repo.revoke_user_sessions(session, principal.user_id)
            await repo.write_security_audit(
                session, "SESSIONS_REVOKED", principal.user_id, _detail(reason="locked_out")
            )
    await _wait_after_failure(services, principal.email)
    if locked:
        raise UnauthenticatedError("account_locked")
    raise ForbiddenError("current_password_wrong")


async def _update_me(
    services: AuthServices, principal: Principal, change: ProfileChange
) -> ProfileResult:
    new_hash: str | None = None
    if change.new_password is None and change.current_password is not None:
        raise InvalidInputError("new_password_required")
    if change.new_password is not None:
        _check_password_policy(change.new_password)
        if change.current_password is None:
            raise InvalidInputError("current_password_required")
        await _check_current_password(services, principal, change.current_password)
        new_hash = await services.passwords.hash(change.new_password)
    full_name, phone = principal.full_name, principal.phone
    async with services.db.as_user(principal.user_id) as session:
        if change.full_name is not None or change.set_phone:
            full_name, phone = await repo.update_profile(
                session,
                principal.user_id,
                full_name=change.full_name,
                set_phone=change.set_phone,
                phone=change.phone,
            )
        if new_hash is not None:
            await repo.set_password_hash(session, principal.user_id, new_hash)
            await repo.revoke_user_sessions(session, principal.user_id)
            await repo.write_security_audit(
                session, "SESSIONS_REVOKED", principal.user_id, _detail(reason="password_changed")
            )
    if new_hash is not None:
        log.info("password_changed")
    return ProfileResult(full_name=full_name, phone=phone, signed_out=new_hash is not None)
