"""HTTP only: parse, call one service function, return the response model (B1).

Staff sign-in and the caller's own profile (ID-01, ID-03 to ID-09). The web
console gets the session in the ``__Host-rv_session`` cookie and never sees a
token; the mobile app gets bearer and refresh tokens in the body (W11, M4).
"""

from __future__ import annotations

from dataclasses import replace
from datetime import UTC, datetime
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Depends, Request, Response, status
from pydantic import BaseModel, Field, field_validator

from rescuevision_api.core.auth import (
    SESSION_COOKIE,
    AuthServices,
    Principal,
    auth_services,
    current_principal,
    require_same_origin,
)
from rescuevision_api.core.inputs import StrictInput
from rescuevision_api.core.passwords import MAX_LENGTH as PASSWORD_MAX
from rescuevision_api.core.ratelimit import (
    RESET_ADDRESS,
    RESET_ADDRESS_RULE,
    LimitedRoute,
    limited,
    limiter_state,
)
from rescuevision_api.core.tokens import MAX_TOKEN_LENGTH
from rescuevision_api.identity import service
from rescuevision_api.identity.service import mfa

router = APIRouter(tags=["identity"], route_class=LimitedRoute)

Services = Annotated[AuthServices, Depends(auth_services)]
CurrentUser = Annotated[Principal, Depends(current_principal)]

# A local part, then a domain of at least two dot-separated labels.
# ASCII only: Python's casefold() and PostgreSQL's citext lower() disagree on
# some non-ASCII letters (Turkish dotted I and others), which would let one
# account answer to several addresses with separate failure counters.
EMAIL_PATTERN = (
    r"^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]{1,64}@[A-Za-z0-9-]{1,63}(?:\.[A-Za-z0-9-]{1,63})+$"
)
Email = Annotated[str, Field(min_length=3, max_length=254, pattern=EMAIL_PATTERN)]
Password = Annotated[str, Field(min_length=1, max_length=PASSWORD_MAX)]
Token = Annotated[str, Field(min_length=1, max_length=MAX_TOKEN_LENGTH)]


_Input = StrictInput


class LoginIn(_Input):
    email: Email
    password: Password
    client_type: Literal["WEB", "MOBILE"]
    device_info: Annotated[str | None, Field(max_length=200)] = None


class ChallengeOut(BaseModel):
    challenge_token: str = Field(repr=False)


class EnrollOut(BaseModel):
    provisioning_uri: str = Field(repr=False)


class ConfirmIn(_Input):
    code: Annotated[str, Field(pattern=r"^[0-9]{6}$", repr=False)]


class VerifyIn(_Input):
    challenge_token: Annotated[str, Field(min_length=1, max_length=128, repr=False)]
    code: Annotated[str, Field(pattern=r"^([0-9]{6}|[a-f0-9]{16})$", repr=False)]
    kind: Literal["TOTP", "RECOVERY"]


class RecoveryOut(BaseModel):
    recovery_codes: list[str] = Field(repr=False)


class SessionOut(BaseModel):
    """A new session. Tokens appear only for the mobile app."""

    client_type: Literal["WEB", "MOBILE"]
    access_token: str | None = None
    refresh_token: str | None = None
    access_expires_at: datetime
    idle_expires_at: datetime | None = None
    expires_at: datetime


class RefreshIn(_Input):
    refresh_token: Token


class LogoutIn(_Input):
    all_sessions: bool = False


class AcceptInvitationIn(_Input):
    token: Token
    password: Password


class ResetRequestIn(_Input):
    email: Email


class ResetConfirmIn(_Input):
    token: Token
    new_password: Password


class AgencyOut(BaseModel):
    id: UUID
    name: str


class MeOut(BaseModel):
    mfa_enabled: bool
    id: UUID
    email: str
    full_name: str
    phone: str | None
    role_code: str
    agency: AgencyOut | None
    permissions: list[str]


class MeUpdateIn(_Input):
    full_name: Annotated[str | None, Field(min_length=1, max_length=120)] = None
    # Empty or blank clears the phone; otherwise it must hold a digit.
    phone: Annotated[str | None, Field(max_length=32, pattern=r"^[0-9+()\- ]*$")] = None
    current_password: Password | None = None
    new_password: Password | None = None

    @field_validator("full_name", mode="after")
    @classmethod
    def _name_is_not_blank(cls, value: str | None) -> str | None:
        if value is None:
            return None
        if not value.strip():
            msg = "the name may not be blank"
            raise ValueError(msg)
        return value.strip()

    @field_validator("phone", mode="after")
    @classmethod
    def _phone_has_a_digit(cls, value: str | None) -> str | None:
        if value is None or not value.strip():
            return None
        if not any(c.isdigit() for c in value):
            msg = "a phone number needs digits"
            raise ValueError(msg)
        return value.strip()


class MeUpdateOut(BaseModel):
    me: MeOut
    signed_out: bool = Field(description="True when the password changed: every session has ended.")


def _session_out(issued: service.IssuedSession) -> SessionOut:
    return SessionOut(
        client_type=issued.client_kind,
        access_token=issued.access_token if issued.client_kind == "MOBILE" else None,
        refresh_token=issued.refresh_token,
        access_expires_at=issued.access_expires_at,
        idle_expires_at=issued.idle_expires_at,
        expires_at=issued.expires_at,
    )


def _set_session_cookie(response: Response, token: str, expires_at: datetime) -> None:
    max_age = max(0, int((expires_at - datetime.now(UTC)).total_seconds()))
    response.set_cookie(
        SESSION_COOKIE,
        token,
        max_age=max_age,
        path="/",
        secure=True,
        httponly=True,
        samesite="lax",
    )


def _clear_session_cookie(response: Response) -> None:
    response.delete_cookie(SESSION_COOKIE, path="/", secure=True, httponly=True, samesite="lax")


def _me(principal: Principal) -> MeOut:
    agency = (
        AgencyOut(id=principal.agency_id, name=principal.agency_name or "")
        if principal.agency_id is not None
        else None
    )
    return MeOut(
        mfa_enabled=principal.mfa_enabled,
        id=principal.user_id,
        email=principal.email,
        full_name=principal.full_name,
        phone=principal.phone,
        role_code=principal.role_code,
        agency=agency,
        permissions=sorted(principal.permissions),
    )


@router.post(
    "/auth/login",
    response_model=SessionOut | ChallengeOut,
    response_model_exclude_none=True,
    dependencies=limited("auth_login"),
)
async def login(
    body: LoginIn, request: Request, response: Response, services: Services
) -> SessionOut | ChallengeOut:
    if body.client_type == "WEB":
        # Login CSRF: a cross-site form must not sign the browser into another account.
        require_same_origin(request, services.console_origin)
    issued = await service.login(
        services,
        email=body.email,
        password=body.password,
        client_kind=body.client_type,
        device_info=body.device_info,
    )
    if isinstance(issued, mfa.Challenge):
        return ChallengeOut(challenge_token=issued.challenge_token)
    if issued.client_kind == "WEB":
        _set_session_cookie(response, issued.access_token, issued.expires_at)
    return _session_out(issued)


@router.post(
    "/auth/refresh",
    response_model=SessionOut,
    response_model_exclude_none=True,
    dependencies=limited("auth_refresh"),
)
async def refresh(body: RefreshIn, services: Services) -> SessionOut:
    return _session_out(await service.refresh(services, refresh_token=body.refresh_token))


@router.post("/auth/logout", status_code=status.HTTP_204_NO_CONTENT, dependencies=limited("write"))
async def logout(
    principal: CurrentUser, services: Services, body: LogoutIn | None = None
) -> Response:
    await service.logout(
        services, principal, all_sessions=body.all_sessions if body is not None else False
    )
    response = Response(status_code=status.HTTP_204_NO_CONTENT)
    if principal.client_kind == "WEB":
        _clear_session_cookie(response)
    return response


@router.post(
    "/auth/invitations/accept",
    status_code=status.HTTP_204_NO_CONTENT,
    dependencies=limited("auth_token"),
)
async def accept_invitation(body: AcceptInvitationIn, services: Services) -> None:
    await service.accept_invitation(services, token=body.token, password=body.password)


@router.post(
    "/auth/password-reset/request",
    response_class=Response,
    status_code=status.HTTP_202_ACCEPTED,
    dependencies=limited("reset_request"),
)
async def request_password_reset(
    body: ResetRequestIn, request: Request, services: Services
) -> Response:
    # The same answer at the same speed whether or not the account exists: the
    # lookup and the e-mail run as an app-owned job, off this connection. One
    # e-mail per address per two minutes, counted for every address alike, so
    # nobody can flood an inbox or learn from the limit which accounts exist.
    address = services.tokens.hash(f"reset:{body.email.casefold()}")
    cooldown = [(RESET_ADDRESS_RULE, address, RESET_ADDRESS)]
    limiter = limiter_state(request).limiter
    # The cooldown is spent only when the job is accepted, so a job dropped
    # under load does not silence the next request (no await in between).
    if limiter.peek(cooldown) is None and services.background.spawn(
        "password_reset_request",
        lambda: service.request_password_reset(services, email=body.email),
    ):
        limiter.check(cooldown)
    return Response(status_code=status.HTTP_202_ACCEPTED)


@router.post(
    "/auth/password-reset/confirm",
    status_code=status.HTTP_204_NO_CONTENT,
    dependencies=limited("auth_token"),
)
async def confirm_password_reset(body: ResetConfirmIn, services: Services) -> None:
    await service.confirm_password_reset(services, token=body.token, password=body.new_password)


@router.get("/me", response_model=MeOut, dependencies=limited("read"))
async def me(principal: CurrentUser) -> MeOut:
    return _me(principal)


@router.patch("/me", response_model=MeUpdateOut, dependencies=limited("write"))
async def update_me(
    body: MeUpdateIn, principal: CurrentUser, services: Services, response: Response
) -> MeUpdateOut:
    result = await service.update_me(
        services,
        principal,
        service.ProfileChange(
            full_name=body.full_name,
            set_phone="phone" in body.model_fields_set,
            phone=body.phone,
            current_password=body.current_password,
            new_password=body.new_password,
        ),
    )
    if result.signed_out and principal.client_kind == "WEB":
        _clear_session_cookie(response)
    updated = replace(principal, full_name=result.full_name, phone=result.phone)
    return MeUpdateOut(me=_me(updated), signed_out=result.signed_out)


@router.post(
    "/auth/mfa/verify", response_model_exclude_none=True, dependencies=limited("auth_login")
)
async def verify_mfa(
    body: VerifyIn, request: Request, response: Response, services: Services
) -> SessionOut:
    proof = mfa.Proof(body.challenge_token, body.code, body.kind)
    if proof.client == "WEB":
        require_same_origin(request, services.console_origin)
    issued = await service.verify_mfa(services, proof)
    if issued.client_kind == "WEB":
        _set_session_cookie(response, issued.access_token, issued.expires_at)
    return _session_out(issued)


@router.post("/me/mfa/enroll", dependencies=limited("write"))
async def enroll_mfa(principal: CurrentUser, services: Services, response: Response) -> EnrollOut:
    response.headers["Cache-Control"] = "no-store"
    return EnrollOut(provisioning_uri=await mfa.enroll(services, principal))


@router.post("/me/mfa/confirm", dependencies=limited("write"))
async def confirm_mfa(
    body: ConfirmIn, principal: CurrentUser, services: Services, response: Response
) -> RecoveryOut:
    response.headers["Cache-Control"] = "no-store"
    return RecoveryOut(recovery_codes=await mfa.confirm(services, principal, body.code))
