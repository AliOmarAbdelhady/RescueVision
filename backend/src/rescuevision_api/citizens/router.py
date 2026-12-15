"""Citizen routes use only citizen credentials and the citizen database login."""

from typing import Annotated

from fastapi import APIRouter, Depends, Request

from rescuevision_api.citizens import schemas as m
from rescuevision_api.citizens.service import Actor, Citizens
from rescuevision_api.core.ratelimit import (
    HOUR,
    MINUTE,
    LimitedRoute,
    Rate,
    client_address,
    limited,
    limiter_state,
)

router = APIRouter(prefix="/citizen", tags=["citizens"], route_class=LimitedRoute)


def _services(request: Request) -> Citizens:
    service: Citizens = request.app.state.citizens
    return service


Service = Annotated[Citizens, Depends(_services)]


async def current_citizen(request: Request, service: Service) -> Actor:
    actor = await service.authenticate(request.headers.get("authorization"))
    read = request.method == "GET"
    rule = "citizen_read" if read else "citizen_write"
    rate = Rate(300, MINUTE) if read else Rate(5, HOUR)
    limiter_state(request).limiter.require([(rule + ":account", str(actor.citizen), rate)])
    return actor


Current = Annotated[Actor, Depends(current_citizen)]


@router.post("/auth/otp/request", dependencies=limited("otp_send"))
async def request_code(request: Request, body: m.Send, service: Service) -> m.Challenge:
    address = client_address(request, limiter_state(request).trusted_proxies)
    return await service.send(body, str(address) if address else "::")


@router.post("/auth/otp/verify", dependencies=limited("otp_verify"))
async def verify_code(body: m.Verify, service: Service) -> m.Session:
    return await service.verify(body)


@router.post("/auth/logout", dependencies=limited("citizen_write"))
async def logout_citizen(actor: Current, service: Service) -> m.LoggedOut:
    return await service.logout(actor)


@router.get("/me", dependencies=limited("citizen_read"))
async def citizen_profile(actor: Current, service: Service) -> m.Profile:
    return await service.profile(actor)


@router.patch("/me", dependencies=limited("citizen_write"))
async def change_language(actor: Current, body: m.Preference, service: Service) -> m.Profile:
    return await service.update(actor, body)
