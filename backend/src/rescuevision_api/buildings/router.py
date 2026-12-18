"""HTTP only: parse, call one service function, return the response model (B1)."""

from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Query, Request
from fastapi.responses import JSONResponse

from rescuevision_api.buildings import schemas as m
from rescuevision_api.buildings.service import Inventory
from rescuevision_api.core.auth import Principal, current_principal, require
from rescuevision_api.core.errors import CORRELATION_STATE_KEY
from rescuevision_api.core.idempotency import idempotency_key
from rescuevision_api.core.pagination import CursorCodec, Page, PageQuery, cursor_codec
from rescuevision_api.core.ratelimit import LimitedRoute, limited

router = APIRouter(tags=["buildings"], route_class=LimitedRoute)
ROOT = "/incidents/{incident_id}/buildings"
ITEM = ROOT + "/{building_id}"
PROFILES = "/cost-profiles"
VIEW = [*limited("read"), Depends(require("incident.view"))]
WRITE = [*limited("write"), Depends(require("analysis.run"))]
REVIEW = [*limited("write"), Depends(require("assessment.review"))]
ADMIN = [*limited("admin"), Depends(require("cost.edit_profile"))]


def _inventory(
    request: Request,
    actor: Annotated[Principal, Depends(current_principal)],
    codec: Annotated[CursorCodec, Depends(cursor_codec)],
) -> Inventory:
    return Inventory(
        request.app.state.db, actor, UUID(getattr(request.state, CORRELATION_STATE_KEY)), codec
    )


Ops = Annotated[Inventory, Depends(_inventory)]
Key = Annotated[str, Depends(idempotency_key)]
Paging = Annotated[PageQuery, Query()]


@router.get(ROOT, dependencies=VIEW)
async def list_buildings(
    incident_id: UUID, query: Annotated[m.Query, Query()], ops: Ops
) -> Page[m.Building]:
    return await ops.listing(incident_id, query)


@router.post(ROOT, dependencies=WRITE, status_code=201)
async def create_building(incident_id: UUID, body: m.BuildingCreate, ops: Ops) -> m.Building:
    return await ops.save(incident_id, body)


@router.post(ROOT + "/import", dependencies=WRITE, status_code=202)
async def import_buildings(
    incident_id: UUID, body: m.BuildingImport, key: Key, ops: Ops
) -> m.BuildingAccepted:
    return await ops.import_map(incident_id, body, key)


@router.get(ITEM, dependencies=VIEW)
async def get_building(incident_id: UUID, building_id: UUID, ops: Ops) -> m.Building:
    return await ops.detail(incident_id, building_id)


@router.patch(ITEM, dependencies=WRITE)
async def edit_building(
    incident_id: UUID, building_id: UUID, body: m.BuildingEdit, ops: Ops
) -> m.Building:
    return await ops.save(incident_id, body, building_id)


@router.get(ITEM + "/imagery", dependencies=VIEW)
async def building_imagery(incident_id: UUID, building_id: UUID, ops: Ops) -> list[m.BuildingImage]:
    return await ops.imagery(incident_id, building_id)


@router.get(ITEM + "/assessments", dependencies=VIEW)
async def list_assessments(
    incident_id: UUID, building_id: UUID, query: Paging, ops: Ops
) -> Page[m.Assessment]:
    return await ops.assessments(incident_id, building_id, query)


@router.post(ITEM + "/assessments/{assessment_id}/review", dependencies=REVIEW)
async def review_assessment(
    incident_id: UUID, building_id: UUID, assessment_id: UUID, body: m.AssessmentReview, ops: Ops
) -> m.ReviewResult:
    return await ops.review(incident_id, building_id, assessment_id, body)


@router.post(
    ITEM + "/assessments/propose",
    dependencies=[*limited("write"), Depends(require("assessment.propose"))],
    status_code=201,
    response_model=m.Proposed,
)
async def propose_grade(
    incident_id: UUID, building_id: UUID, body: m.Proposal, key: Key, ops: Ops
) -> JSONResponse:
    return (await ops.propose(incident_id, building_id, body, key)).response()


@router.get(ITEM + "/cost-estimates", dependencies=VIEW)
async def list_estimates(
    incident_id: UUID, building_id: UUID, query: Paging, ops: Ops
) -> Page[m.Cost]:
    return await ops.costs(incident_id, building_id, query)


@router.post(ITEM + "/cost-estimates", dependencies=REVIEW, status_code=201)
async def compute_estimate(
    incident_id: UUID, building_id: UUID, body: m.Compute, ops: Ops
) -> m.Cost:
    return await ops.compute(incident_id, building_id, body)


@router.get("/incidents/{incident_id}/damage-summary", dependencies=VIEW)
async def damage_summary(
    incident_id: UUID, ops: Ops, zone_id: UUID | None = None
) -> list[m.DamageSummary]:
    return await ops.summary(incident_id, zone_id)


@router.get(PROFILES, dependencies=limited("read"))
async def list_cost_profiles(
    query: Annotated[m.ProfileQuery, Query()], ops: Ops
) -> Page[m.CostProfile]:
    return await ops.profiles(query)


@router.get(PROFILES + "/{profile_id}", dependencies=limited("read"))
async def cost_profile(profile_id: UUID, ops: Ops) -> m.ProfileDetail:
    return await ops.profile(profile_id)


@router.post(PROFILES, dependencies=ADMIN, status_code=201)
async def create_profile(body: m.NewProfile, ops: Ops) -> m.ProfileDetail:
    return await ops.prices(body)


@router.patch(PROFILES + "/{profile_id}", dependencies=ADMIN)
async def update_profile(profile_id: UUID, body: m.UpdateProfile, ops: Ops) -> m.ProfileDetail:
    return await ops.prices(body, profile_id)
