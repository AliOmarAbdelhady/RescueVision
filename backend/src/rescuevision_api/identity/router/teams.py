"""Staff team and vehicle endpoints (ID-25 to ID-34)."""

from typing import Annotated, Self
from uuid import UUID

from fastapi import APIRouter, Depends, Query
from pydantic import Field, StrictBool, model_validator

from rescuevision_api.core.auth import Principal, require
from rescuevision_api.core.inputs import Name, Point, StrictInput
from rescuevision_api.core.pagination import Page
from rescuevision_api.core.ratelimit import LimitedRoute, limited
from rescuevision_api.identity.router.admin import Codec, CurrentUser, Services, _refuse_nulls
from rescuevision_api.identity.service import teams as service

router = APIRouter(tags=["teams"], route_class=LimitedRoute)
Manager = Annotated[Principal, Depends(require("team.manage"))]


def _reader(services: Services, actor: CurrentUser) -> service.Resources:
    return service.Resources(services, actor)


def _manager(services: Services, actor: Manager) -> service.Resources:
    return service.Resources(services, actor)


Reader = Annotated[service.Resources, Depends(_reader)]
Writer = Annotated[service.Resources, Depends(_manager)]


OwningAgency = Annotated[
    UUID | None,
    Field(description="Required for the platform admin, who has no agency; else your own."),
]


class TeamCreate(StrictInput):
    name: Name
    team_type: service.TeamType
    home_base: Point | None = None
    agency_id: OwningAgency = None


class TeamEdit(StrictInput):
    name: Name | None = None
    team_type: service.TeamType | None = None
    home_base: Point | None = None
    status: service.TeamStatus | None = None

    @model_validator(mode="after")
    def validate_fields(self) -> Self:
        _refuse_nulls(self, ("name", "team_type", "status"))
        return self


class AddMember(StrictInput):
    user_id: UUID
    is_leader: StrictBool = False


class EditMember(StrictInput):
    is_leader: StrictBool


CallSign = Annotated[Name, Field(max_length=40)]
Plate = Annotated[Name, Field(max_length=32)]
Depth = Annotated[int, Field(strict=True, ge=0, le=500)]


class VehicleCreate(StrictInput):
    call_sign: CallSign
    vehicle_type: service.VehicleType
    team_id: UUID | None = None
    plate_number: Plate | None = None
    max_water_depth_cm: Depth | None = None
    agency_id: OwningAgency = None


class VehicleEdit(StrictInput):
    call_sign: CallSign | None = None
    vehicle_type: service.VehicleType | None = None
    team_id: UUID | None = None
    plate_number: Plate | None = None
    max_water_depth_cm: Depth | None = None
    status: service.VehicleStatus | None = None

    @model_validator(mode="after")
    def validate_fields(self) -> Self:
        _refuse_nulls(self, ("call_sign", "vehicle_type", "status"))
        return self


@router.get("/teams", dependencies=limited("read"))
async def list_teams(
    query: Annotated[service.TeamQuery, Query()], reader: Reader, codec: Codec
) -> Page[service.Team]:
    return await reader.list_page(service.Team, query, codec)


@router.post("/teams", status_code=201, dependencies=limited("admin"))
async def create_team(body: TeamCreate, writer: Writer) -> service.Team:
    return await writer.save(service.Team, body.model_dump())


@router.patch("/teams/{team_id}", dependencies=limited("admin"))
async def edit_team(team_id: UUID, body: TeamEdit, writer: Writer) -> service.Team:
    return await writer.save(service.Team, body.model_dump(exclude_unset=True), team_id)


@router.get("/teams/{team_id}/members", dependencies=limited("read"))
async def list_members(
    team_id: UUID, query: Annotated[service.MemberQuery, Query()], reader: Reader, codec: Codec
) -> Page[service.Member]:
    return await reader.list_page(service.Member, query, codec, team_id)


@router.post(
    "/teams/{team_id}/members",
    status_code=201,
    dependencies=limited("admin"),
    responses={
        409: {
            "description": "Already on a team",
            "headers": {
                "Current-Team": {
                    "description": "Percent-encoded current team name when visible",
                    "schema": {"type": "string"},
                }
            },
        }
    },
)
async def add_member(team_id: UUID, body: AddMember, writer: Writer) -> service.Member:
    return await writer.add(team_id, body.user_id, leader=body.is_leader)


@router.patch("/teams/{team_id}/members/{user_id}", dependencies=limited("admin"))
async def change_leader(
    team_id: UUID, user_id: UUID, body: EditMember, writer: Writer
) -> service.Member:
    return await writer.change(team_id, user_id, leader=body.is_leader)


@router.post("/teams/{team_id}/members/{user_id}/remove", dependencies=limited("admin"))
async def remove_member(team_id: UUID, user_id: UUID, writer: Writer) -> service.Member:
    return await writer.change(team_id, user_id, leader=None)


@router.get("/vehicles", dependencies=limited("read"))
async def list_vehicles(
    query: Annotated[service.VehicleQuery, Query()], reader: Reader, codec: Codec
) -> Page[service.Vehicle]:
    return await reader.list_page(service.Vehicle, query, codec)


@router.post("/vehicles", status_code=201, dependencies=limited("admin"))
async def register_vehicle(body: VehicleCreate, writer: Writer) -> service.Vehicle:
    return await writer.save(service.Vehicle, body.model_dump())


@router.patch("/vehicles/{vehicle_id}", dependencies=limited("admin"))
async def edit_vehicle(vehicle_id: UUID, body: VehicleEdit, writer: Writer) -> service.Vehicle:
    return await writer.save(service.Vehicle, body.model_dump(exclude_unset=True), vehicle_id)
