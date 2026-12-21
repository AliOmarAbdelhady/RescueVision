"""Incident roster and the account inbox of offers (ingest plan 02, 06)."""

from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Query
from fastapi.responses import JSONResponse

from rescuevision_api.core.auth import require
from rescuevision_api.core.idempotency import idempotency_key
from rescuevision_api.core.pagination import Page, PageQuery
from rescuevision_api.core.ratelimit import LimitedRoute, limited
from rescuevision_api.incidents import roster_models as m
from rescuevision_api.incidents.router import Ops
from rescuevision_api.incidents.service import roster

router = APIRouter(tags=["incident roster"], route_class=LimitedRoute)
ASSIGNMENTS = "/incidents/{incident_id}/assignments"
LIST = [*limited("read"), Depends(require("incident.assign"))]
MANAGE = [*limited("write"), Depends(require("incident.assign"))]
INBOX = [*limited("read"), Depends(require("incident.view"))]
ANSWER = [*limited("write"), Depends(require("incident.view"))]
Key = Annotated[str, Depends(idempotency_key)]


def _roster(incident_id: UUID, ops: Ops) -> roster.Roster:
    return roster.Roster(ops, incident_id)


Team = Annotated[roster.Roster, Depends(_roster)]


@router.get(ASSIGNMENTS, dependencies=LIST)
async def list_incident_assignments(
    query: Annotated[m.RosterQuery, Query()], team: Team
) -> Page[m.RosterEntry]:
    return await team.listing(query)


@router.get("/incidents/{incident_id}/assignment-candidates", dependencies=LIST)
async def list_assignment_candidates(
    query: Annotated[m.CandidateQuery, Query()], team: Team
) -> Page[m.AssignmentCandidate]:
    return await team.candidates(query)


@router.post(ASSIGNMENTS, status_code=201, dependencies=MANAGE, response_model=m.AccessReceipt)
async def assign_to_incident(body: m.GrantAccess, key: Key, team: Team) -> JSONResponse:
    return (await team.assign(body, key)).response()


@router.post(
    ASSIGNMENTS + "/{assignment_id}/revoke", dependencies=MANAGE, response_model=m.RevokeReceipt
)
async def revoke_incident_assignment(
    assignment_id: UUID, body: m.RevokeAccess, key: Key, team: Team
) -> JSONResponse:
    return (await team.revoke(assignment_id, body, key)).response()


@router.get("/me/invitations", dependencies=INBOX)
async def list_my_invitations(
    query: Annotated[PageQuery, Query()], ops: Ops
) -> Page[m.AccountInvitation]:
    return await roster.invitations(ops, query)


@router.post(
    "/me/invitations/{invitation_id}/response",
    dependencies=ANSWER,
    response_model=m.InvitationReceipt,
)
async def answer_invitation(
    invitation_id: UUID, body: m.InvitationAnswer, key: Key, ops: Ops
) -> JSONResponse:
    return (await roster.answer(ops, invitation_id, body, key)).response()
