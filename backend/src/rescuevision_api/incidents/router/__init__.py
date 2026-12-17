"""Incident operations under the authenticated staff session."""

from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Query, Request

from rescuevision_api.core.auth import (
    AuthServices,
    Principal,
    auth_services,
    current_principal,
    require,
)
from rescuevision_api.core.errors import CORRELATION_STATE_KEY
from rescuevision_api.core.pagination import CursorCodec, Page, PageQuery, cursor_codec
from rescuevision_api.core.ratelimit import LimitedRoute, limited
from rescuevision_api.incidents import schemas as m
from rescuevision_api.incidents.service import Operations

router = APIRouter(prefix="/incidents", tags=["incidents"], route_class=LimitedRoute)


def _operations(
    request: Request,
    services: Annotated[AuthServices, Depends(auth_services)],
    actor: Annotated[Principal, Depends(current_principal)],
    codec: Annotated[CursorCodec, Depends(cursor_codec)],
) -> Operations:
    return Operations(services, actor, UUID(getattr(request.state, CORRELATION_STATE_KEY)), codec)


Ops = Annotated[Operations, Depends(_operations)]
READ = [*limited("read"), Depends(require("incident.view"))]
LEAD = [*limited("write"), Depends(require("incident.create"))]
INVITE = [*limited("write"), Depends(require("incident.invite"))]
ZONE = [*limited("write"), Depends(require("mission.create"))]


@router.get("", dependencies=READ)
async def list_incidents(query: Annotated[m.IncidentQuery, Query()], ops: Ops) -> Page[m.Summary]:
    return await ops.incidents(query)


@router.post("", status_code=201, dependencies=LEAD)
async def declare(body: m.IncidentCreate, ops: Ops) -> m.Summary:
    return await ops.declare(body)


@router.get("/{incident_id}", dependencies=READ)
async def read(incident_id: UUID, query: Annotated[PageQuery, Query()], ops: Ops) -> m.Detail:
    return await ops.read(incident_id, query)


@router.patch("/{incident_id}", dependencies=LEAD)
async def edit(incident_id: UUID, body: m.IncidentEdit, ops: Ops) -> m.Summary:
    return await ops.update(incident_id, body)


@router.post("/{incident_id}/status", dependencies=LEAD)
async def transition(incident_id: UUID, body: m.Transition, ops: Ops) -> m.Summary:
    return await ops.update(incident_id, body)


@router.post("/{incident_id}/agencies", status_code=201, dependencies=INVITE)
async def invite(incident_id: UUID, body: m.Invite, ops: Ops) -> m.Participant:
    return await ops.invite(incident_id, body.agency_id)


@router.post("/{incident_id}/invitations/respond", dependencies=INVITE)
async def answer(incident_id: UUID, body: m.Answer, ops: Ops) -> m.Participant:
    return await ops.answer(incident_id, accept=body.accept)


@router.post("/{incident_id}/agencies/{agency_id}/withdraw", dependencies=INVITE)
async def withdraw(incident_id: UUID, agency_id: UUID, ops: Ops) -> m.Participant:
    return await ops.withdraw(incident_id, agency_id)


@router.get("/{incident_id}/zones", dependencies=READ)
async def list_zones(
    incident_id: UUID, query: Annotated[m.ZoneQuery, Query()], ops: Ops
) -> Page[m.Zone]:
    return await ops.zones(incident_id, query)


@router.post("/{incident_id}/zones", status_code=201, dependencies=ZONE)
async def create_zone(incident_id: UUID, body: m.ZoneCreate, ops: Ops) -> m.Zone:
    return await ops.change_zone(incident_id, None, body)


@router.patch("/{incident_id}/zones/{zone_id}", dependencies=ZONE)
async def edit_zone(incident_id: UUID, zone_id: UUID, body: m.ZoneEdit, ops: Ops) -> m.Zone:
    return await ops.change_zone(incident_id, zone_id, body)


@router.delete("/{incident_id}/zones/{zone_id}", dependencies=ZONE)
async def delete_zone(incident_id: UUID, zone_id: UUID, ops: Ops) -> m.Zone:
    return await ops.change_zone(incident_id, zone_id, None)
