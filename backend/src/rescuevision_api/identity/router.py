"""HTTP only: parse, call one service function, return the response model (B1).

Staff sign-in and the caller's own profile (ID-01, ID-03 to ID-09). The web
console gets the session in the ``__Host-rv_session`` cookie and never sees a
token; the mobile app gets bearer and refresh tokens in the body (W11, M4).
"""

from __future__ import annotations

from datetime import UTC, datetime
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, BackgroundTasks, Depends, Request, Response, status
from pydantic import BaseModel, ConfigDict, Field

from rescuevision_api.core.auth import (
    SESSION_COOKIE,
    AuthServices,
    Principal,
    auth_services,
    current_principal,
    require_same_origin,
)
from rescuevision_api.core.logging import get_logger
from rescuevision_api.core.passwords import MAX_LENGTH as PASSWORD_MAX
from rescuevision_api.core.tokens import MAX_TOKEN_LENGTH
from rescuevision_api.identity import service

router = APIRouter(tags=["identity"])
log = get_logger(__name__)

Services = Annotated[AuthServices, Depends(auth_services)]
CurrentUser = Annotated[Principal, Depends(current_principal)]

EMAIL_PATTERN = r"^[^@\s]{1,64}@[^@\s]{1,189}$"
Email = Annotated[str, Field(min_length=3, max_length=254, pattern=EMAIL_PATTERN)]
Password = Annotated[str, Field(min_length=1, max_length=PASSWORD_MAX)]
Token = Annotated[str, Field(min_length=1, max_length=MAX_TOKEN_LENGTH)]


class _Input(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)


class LoginIn(_Input):
    email: Email
    password: Password
    client_type: Literal["WEB", "MOBILE"]
    device_info: Annotated[str | None, Field(max_length=200)] = None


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
    id: UUID
    email: str
    full_name: str
    phone: str | None
    role_code: str
    agency: AgencyOut | None
    permissions: list[str]


class MeUpdateIn(_Input):
    full_name: Annotated[str | None, Field(min_length=1, max_length=120)] = None
    phone: Annotated[str | None, Field(max_length=32, pattern=r"^[0-9+()\- ]*$")] = None
    current_password: Password | None = None
    new_password: Password | None = None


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
        id=principal.user_id,
        email=principal.email,
        full_name=principal.full_name,
        phone=principal.phone,
        role_code=principal.role_code,
        agency=agency,
        permissions=sorted(principal.permissions),
    )


@router.post("/auth/login", response_model=SessionOut, response_model_exclude_none=True)
async def login(
    body: LoginIn, request: Request, response: Response, services: Services
) -> SessionOut:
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
    if issued.client_kind == "WEB":
        _set_session_cookie(response, issued.access_token, issued.expires_at)
    return _session_out(issued)


@router.post("/auth/refresh", response_model=SessionOut, response_model_exclude_none=True)
async def refresh(body: RefreshIn, services: Services) -> SessionOut:
    return _session_out(await service.refresh(services, refresh_token=body.refresh_token))


@router.post("/auth/logout", status_code=status.HTTP_204_NO_CONTENT)
async def logout(
    principal: CurrentUser, services: Services, body: LogoutIn | None = None
) -> Response:
    await service.logout(
        services, principal, all_sessions=body.all_sessions if body is not None else False
    )
    response = Response(status_code=status.HTTP_204_NO_CONTENT)
    _clear_session_cookie(response)
    return response


@router.post("/auth/invitations/accept", status_code=status.HTTP_204_NO_CONTENT)
async def accept_invitation(body: AcceptInvitationIn, services: Services) -> None:
    await service.accept_invitation(services, token=body.token, password=body.password)


async def _reset_in_background(services: AuthServices, email: str) -> None:
    try:
        await service.request_password_reset(services, email=email)
    except Exception:
        # After the response: nobody to tell but the log (X1).
        log.exception("password_reset_request_failed")


@router.post("/auth/password-reset/request", status_code=status.HTTP_202_ACCEPTED)
async def request_password_reset(
    body: ResetRequestIn, services: Services, tasks: BackgroundTasks
) -> Response:
    # The same answer at the same speed whether or not the account exists.
    tasks.add_task(_reset_in_background, services, body.email)
    return Response(status_code=status.HTTP_202_ACCEPTED, background=tasks)


@router.post("/auth/password-reset/confirm", status_code=status.HTTP_204_NO_CONTENT)
async def confirm_password_reset(body: ResetConfirmIn, services: Services) -> None:
    await service.confirm_password_reset(services, token=body.token, password=body.new_password)


@router.get("/me", response_model=MeOut)
async def me(principal: CurrentUser) -> MeOut:
    return _me(principal)


@router.patch("/me", response_model=MeUpdateOut)
async def update_me(
    body: MeUpdateIn, principal: CurrentUser, services: Services, response: Response
) -> MeUpdateOut:
    changed_password = await service.update_me(
        services,
        principal,
        service.ProfileChange(
            full_name=body.full_name,
            set_phone="phone" in body.model_fields_set,
            phone=body.phone or None,
            current_password=body.current_password,
            new_password=body.new_password,
        ),
    )
    if changed_password:
        _clear_session_cookie(response)
    updated = Principal(
        user_id=principal.user_id,
        session_id=principal.session_id,
        client_kind=principal.client_kind,
        agency_id=principal.agency_id,
        agency_name=principal.agency_name,
        role_code=principal.role_code,
        full_name=body.full_name if body.full_name is not None else principal.full_name,
        email=principal.email,
        phone=(body.phone or None) if "phone" in body.model_fields_set else principal.phone,
        permissions=principal.permissions,
    )
    return MeUpdateOut(me=_me(updated), signed_out=changed_password)
