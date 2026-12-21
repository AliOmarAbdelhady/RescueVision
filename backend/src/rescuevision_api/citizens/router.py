"""Citizen routes use only citizen credentials and the citizen database login."""

from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Query, Request, Response
from fastapi.responses import JSONResponse
from pydantic import Field

from rescuevision_api.citizens import schemas as m
from rescuevision_api.citizens.service import Actor, Citizens, Intake
from rescuevision_api.core import upload_models as uploads
from rescuevision_api.core.auth import Principal, current_principal, require
from rescuevision_api.core.errors import CORRELATION_STATE_KEY
from rescuevision_api.core.idempotency import idempotency_key
from rescuevision_api.core.pagination import CursorCodec, Page, PageQuery, cursor_codec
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
    if request.method == "POST" and "/media/" in request.url.path:
        limiter_state(request).limiter.require(
            [("citizen_upload:account", str(actor.citizen), Rate(30, MINUTE))]
        )
        return actor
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
async def verify_code(body: m.CitizenVerify, service: Service) -> m.Session:
    return await service.verify(body)


@router.post("/auth/logout", dependencies=limited("citizen_write"))
async def logout_citizen(actor: Current, service: Service) -> m.LoggedOut:
    return await service.logout(actor)


@router.get("/me", dependencies=limited("citizen_read"))
async def citizen_profile(actor: Current, service: Service) -> m.CitizenProfile:
    return await service.profile(actor)


@router.patch("/me", dependencies=limited("citizen_write"))
async def change_language(actor: Current, body: m.Preference, service: Service) -> m.CitizenProfile:
    return await service.update(actor, body)


READ = limited("citizen_read")
WRITE = limited("citizen_write")
UPLOAD = limited("citizen_upload")
MEDIA = "/media/upload-intents"
Key = Annotated[str, Depends(idempotency_key)]


@router.post("/requests", dependencies=WRITE, status_code=201, response_model=m.HelpReceipt)
async def request_help(body: m.Help, key: Key, actor: Current, service: Service) -> JSONResponse:
    return (await service.request_help(actor, body, key)).response()


@router.get("/requests", dependencies=READ)
async def list_requests(
    actor: Current,
    service: Service,
    query: Annotated[m.Query, Query()],
    codec: Annotated[CursorCodec, Depends(cursor_codec)],
) -> Page[m.HelpRequest]:
    return await service.requests(actor, query, codec)


@router.get("/requests/{request_id}", dependencies=READ)
async def request_detail(request_id: UUID, actor: Current, service: Service) -> m.HelpRequest:
    return await service.detail(actor, request_id)


@router.post(MEDIA, dependencies=UPLOAD, status_code=201, response_model=uploads.Upload)
async def create_citizen_upload(
    body: m.HelpPhoto, key: Key, actor: Current, service: Service
) -> JSONResponse:
    return (await service.photo(actor, body, key)).response()


@router.get(MEDIA + "/{intent_id}", dependencies=READ)
async def citizen_upload_status(
    intent_id: UUID, actor: Current, service: Service
) -> uploads.Status:
    return await service.status(actor, intent_id)


@router.post(MEDIA + "/{intent_id}/complete", dependencies=UPLOAD, status_code=202)
async def complete_citizen_upload(
    intent_id: UUID, body: uploads.Complete, key: Key, actor: Current, service: Service
) -> uploads.Accepted:
    return await service.complete(actor, intent_id, body, key)


staff = APIRouter(tags=["citizen intake"], route_class=LimitedRoute)
INBOX = "/incidents/{incident_id}/citizen-requests"
VERIFY = [*limited("write"), Depends(require("case.verify"))]
INSPECT = [*limited("read"), Depends(require("case.verify"))]
ADMIN = [*limited("admin"), Depends(require("case.verify"))]


def _intake(
    request: Request,
    actor: Annotated[Principal, Depends(current_principal)],
    codec: Annotated[CursorCodec, Depends(cursor_codec)],
) -> Intake:
    return Intake(
        request.app.state.db,
        actor,
        UUID(getattr(request.state, CORRELATION_STATE_KEY)),
        codec,
        request.app.state.quarantine,
    )


Staff = Annotated[Intake, Depends(_intake)]


@staff.get(INBOX, dependencies=INSPECT)
async def intake_requests(
    incident_id: UUID, query: Annotated[m.StaffQuery, Query()], service: Staff
) -> Page[m.Intake]:
    return await service.requests(incident_id, query)


@staff.get(INBOX + "/{request_id}", dependencies=INSPECT)
async def inspect_request(incident_id: UUID, request_id: UUID, service: Staff) -> m.IntakeDetail:
    return await service.detail(incident_id, request_id)


@staff.post(INBOX + "/{request_id}/verify", dependencies=VERIFY)
async def verify_request(
    incident_id: UUID,
    request_id: UUID,
    body: Annotated[
        m.NewCase | m.LinkCase | m.AsHazard | m.AsRoadObservation, Field(discriminator="outcome")
    ],
    service: Staff,
) -> m.Decision:
    return await service.decide(incident_id, request_id, body)


@staff.post(INBOX + "/{request_id}/duplicate", dependencies=VERIFY)
async def duplicate_request(
    incident_id: UUID, request_id: UUID, body: m.Duplicate, service: Staff
) -> m.Decision:
    return await service.decide(incident_id, request_id, body)


@staff.post(INBOX + "/{request_id}/reject", dependencies=VERIFY)
async def reject_request(
    incident_id: UUID, request_id: UUID, body: m.Reject, service: Staff
) -> m.Decision:
    return await service.decide(incident_id, request_id, body)


@staff.get("/admin/citizen-requests/unmatched", dependencies=ADMIN)
async def unmatched_requests(
    query: Annotated[m.UnmatchedQuery, Query()], service: Staff
) -> Page[m.Unmatched]:
    return await service.unmatched(query)


@staff.post("/admin/citizen-requests/{request_id}/triage", dependencies=ADMIN)
async def triage_request(
    request_id: UUID,
    body: Annotated[m.AssignIncident | m.RejectUnmatched, Field(discriminator="action")],
    service: Staff,
) -> m.Triaged:
    return await service.triage(request_id, body)


@staff.get("/media/{media_id}/download-url", dependencies=limited("read"))
async def download_media(media_id: UUID, response: Response, service: Staff) -> m.MediaDownload:
    response.headers["Cache-Control"] = "private, no-store"
    return await service.download(media_id)


MODERATION = "/admin/citizens/{citizen_id}"


MODERATE = [*limited("admin"), Depends(require("citizen.block"))]


@staff.get(MODERATION + "/requests", dependencies=MODERATE)
async def citizen_history(
    citizen_id: UUID, query: Annotated[PageQuery, Query()], service: Staff
) -> Page[m.HelpRequest]:
    return await service.history(citizen_id, query)


@staff.post(MODERATION + "/block", dependencies=MODERATE)
async def block_citizen(citizen_id: UUID, body: m.Reject, service: Staff) -> m.Standing:
    return await service.set_blocked(citizen_id, body.reason, blocked=True)


@staff.post(MODERATION + "/unblock", dependencies=MODERATE)
async def unblock_citizen(citizen_id: UUID, body: m.Unblock, service: Staff) -> m.Standing:
    return await service.set_blocked(citizen_id, body.reason, blocked=False)
