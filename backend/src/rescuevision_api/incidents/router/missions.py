"""Mission operations (INC-13 through INC-22)."""

from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Query
from fastapi.responses import JSONResponse

from rescuevision_api.core.auth import require
from rescuevision_api.core.idempotency import idempotency_key
from rescuevision_api.core.pagination import Page, PageQuery
from rescuevision_api.core.ratelimit import LimitedRoute, limited
from rescuevision_api.incidents import mission_models as m
from rescuevision_api.incidents.router import READ, Ops
from rescuevision_api.incidents.service.missions import Missions, Target

router = APIRouter(tags=["missions"], route_class=LimitedRoute)
MISSIONS = "/incidents/{incident_id}/missions"
MISSION = MISSIONS + "/{mission_id}"
ASSIGN = MISSION + "/assignments"
CREATE = [*limited("write"), Depends(require("mission.create"))]
MANAGE = [*limited("write"), Depends(require("mission.assign"))]
ACT = [*limited("write"), Depends(require("mission.update_status"))]
Key = Annotated[str, Depends(idempotency_key)]


def _target(incident_id: UUID, mission_id: UUID) -> Target:
    return Target(incident_id, mission_id)


Item = Annotated[Target, Depends(_target)]


@router.get(MISSIONS, dependencies=READ)
async def list_missions(
    incident_id: UUID, query: Annotated[m.MissionQuery, Query()], ops: Ops
) -> Page[m.Mission]:
    return await Missions(ops).listing(incident_id, query)


@router.get("/me/missions", dependencies=READ)
async def my_missions(query: Annotated[m.MyQuery, Query()], ops: Ops) -> Page[m.Mission]:
    filters = m.MissionQuery(
        status=query.status, assigned_to_me=True, limit=query.limit, cursor=query.cursor
    )
    return await Missions(ops).listing(query.incident_id, filters, personal=True)


@router.post(MISSIONS, status_code=201, dependencies=CREATE)
async def create_mission(incident_id: UUID, body: m.Create, ops: Ops) -> m.Mission:
    return await Missions(ops).save(incident_id, body)


@router.get(MISSION, dependencies=READ)
async def get_mission(item: Item, query: Annotated[PageQuery, Query()], ops: Ops) -> m.Detail:
    return await Missions(ops).read(item, query)


@router.patch(MISSION, dependencies=CREATE)
async def edit_mission(item: Item, body: m.Edit, ops: Ops) -> m.Mission:
    return await Missions(ops).save(item.incident, body, item.mission)


@router.post(MISSION + "/status", dependencies=ACT, response_model=m.Receipt)
async def change_status(item: Item, body: m.StatusChange, key: Key, ops: Ops) -> JSONResponse:
    return (await Missions(ops).change_status(item, body, key)).response()


@router.get(MISSION + "/history", dependencies=READ)
async def history(item: Item, query: Annotated[PageQuery, Query()], ops: Ops) -> Page[m.History]:
    return await Missions(ops).history(item, query)


@router.post(ASSIGN, status_code=201, dependencies=MANAGE)
async def assign(item: Item, body: m.Assign, ops: Ops) -> m.Assignment:
    return await Missions(ops).assign(item, body)


@router.post(ASSIGN + "/{assignment_id}/respond", dependencies=ACT, response_model=m.Receipt)
async def answer(
    item: Item, assignment_id: UUID, body: m.Response, key: Key, ops: Ops
) -> JSONResponse:
    return (await Missions(ops).answer(item, assignment_id, body, key)).response()


@router.post(ASSIGN + "/{assignment_id}/release", dependencies=MANAGE)
async def release(item: Item, assignment_id: UUID, ops: Ops) -> m.Receipt:
    return await Missions(ops).release(item, assignment_id)
