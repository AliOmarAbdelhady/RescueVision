"""Agency resources. Ownership and visibility are checked again by RLS."""

from datetime import datetime
from typing import Any, Literal, cast, get_args
from uuid import UUID

from pydantic import BaseModel, Field
from sqlalchemy import (
    Boolean,
    Column,
    DateTime,
    Enum,
    FetchedValue,
    Integer,
    MetaData,
    Select,
    Table,
    Text,
    Uuid,
    func,
    insert,
    select,
    text,
    update,
)
from sqlalchemy.ext.asyncio import AsyncSession

from rescuevision_api.core.inputs import Point
from rescuevision_api.core.pagination import Keyset, Position
from rescuevision_api.identity.repository.admin import _Geometry, _run, users

TeamType = Literal[
    "AMBULANCE_UNIT", "FIRE_ENGINE", "RESCUE_SQUAD", "POLICE_PATROL", "DRONE_CREW", "COMMAND_UNIT"
]
VehicleType = Literal["AMBULANCE", "FIRE_TRUCK", "PATROL_CAR", "OFFROAD_4X4", "BOAT", "DRONE"]
TeamStatus = Literal["AVAILABLE", "DEPLOYED", "OFF_DUTY"]
VehicleStatus = Literal["AVAILABLE", "IN_USE", "OUT_OF_SERVICE"]


class Team(BaseModel):
    id: UUID
    agency_id: UUID
    name: str
    team_type: TeamType
    status: TeamStatus
    home_base: Point | None
    created_at: datetime


class Vehicle(BaseModel):
    id: UUID
    agency_id: UUID
    team_id: UUID | None
    vehicle_type: VehicleType
    call_sign: str
    plate_number: str | None
    max_water_depth_cm: int | None
    status: VehicleStatus


class Member(BaseModel):
    id: UUID
    team_id: UUID
    user_id: UUID
    is_leader: bool
    joined_at: datetime
    left_at: datetime | None
    full_name: str | None = Field(
        description="The member's name; null when the caller may not see that user."
    )
    role_code: str | None = Field(
        description="The member's role; null when the caller may not see that user."
    )


_meta = MetaData()


def _id() -> Column[UUID]:
    return Column("id", Uuid, primary_key=True, nullable=False, server_default=FetchedValue())


teams = Table(
    "teams",
    _meta,
    _id(),
    Column("agency_id", Uuid, nullable=False),
    Column("name", Text, nullable=False),
    Column("team_type", Enum(*get_args(TeamType), name="team_type"), nullable=False),
    Column("home_base", _Geometry()),
    Column("status", Enum(*get_args(TeamStatus), name="team_status"), nullable=False),
    Column("created_at", DateTime(timezone=True), nullable=False),
)
vehicles = Table(
    "vehicles",
    _meta,
    _id(),
    Column("agency_id", Uuid, nullable=False),
    Column("team_id", Uuid),
    Column("call_sign", Text, nullable=False),
    Column("vehicle_type", Enum(*get_args(VehicleType), name="vehicle_type"), nullable=False),
    Column("status", Enum(*get_args(VehicleStatus), name="vehicle_status"), nullable=False),
    Column("plate_number", Text),
    Column("max_water_depth_cm", Integer),
)
members = Table(
    "team_members",
    _meta,
    _id(),
    Column("team_id", Uuid, nullable=False),
    Column("user_id", Uuid, nullable=False),
    Column("is_leader", Boolean, nullable=False),
    Column("joined_at", DateTime(timezone=True), nullable=False),
    Column("left_at", DateTime(timezone=True)),
)


def _columns(table: Table) -> list[Any]:
    if table is not teams:
        return list(table.c)
    return [
        teams.c.id,
        teams.c.agency_id,
        teams.c.name,
        teams.c.team_type,
        teams.c.status,
        teams.c.created_at,
        func.ST_X(teams.c.home_base).label("lon"),
        func.ST_Y(teams.c.home_base).label("lat"),
    ]


def _model[T: BaseModel](kind: type[T], row: Any) -> T:
    data = dict(row)
    if kind is Team:
        lon, lat = data.pop("lon"), data.pop("lat")
        data["home_base"] = None if lon is None else Point(lon=lon, lat=lat)
    return kind.model_validate(data)


def _table(kind: type[BaseModel]) -> Table:
    if kind is Team:
        return teams
    if kind is Vehicle:
        return vehicles
    return members


def _named(source: Any) -> Select[Any]:
    """Membership rows with the member's name and role. The outer join keeps a
    member whose user the caller may not see (RLS ``users_read``), with nulls."""
    return select(*source.c, users.c.full_name, users.c.role_code).select_from(
        source.outerjoin(users, users.c.id == source.c.user_id)
    )


async def listed[T: BaseModel](
    session: AsyncSession,
    kind: type[T],
    filters: dict[str, Any],
    after: Position | None,
    limit: int,
) -> list[T]:
    table = _table(kind)
    base = _named(table) if table is members else select(*_columns(table)).select_from(table)
    stmt = base.where(*(table.c[name] == value for name, value in filters.items()))
    order = Keyset(table.c.id, table.c.id)
    result = await session.execute(order.apply(stmt, after, limit))
    return [_model(kind, row) for row in result.mappings()]


async def agency(
    session: AsyncSession, kind: type[Team] | type[Vehicle], row_id: UUID
) -> UUID | None:
    table = _table(kind)
    return cast(
        "UUID | None", await session.scalar(select(table.c.agency_id).where(table.c.id == row_id))
    )


async def has_agency(session: AsyncSession, identifier: UUID) -> bool:
    found = await session.scalar(
        text("SELECT EXISTS (SELECT FROM agencies WHERE id=:id)"), {"id": identifier}
    )
    return found is True


async def save[T: BaseModel](
    session: AsyncSession, kind: type[T], values: dict[str, Any], row_id: UUID | None
) -> T | None:
    table = _table(kind)
    if kind is Team and values.get("home_base") is not None:
        point = values["home_base"]
        values = {
            **values,
            "home_base": func.ST_SetSRID(func.ST_MakePoint(point["lon"], point["lat"]), 4326),
        }
    stmt: Any
    if row_id is None and table is members:
        stmt = _named(insert(table).values(**values).returning(*table.c).cte("added"))
    elif row_id is None:
        stmt = insert(table).values(**values).returning(*_columns(table))
    elif values:
        stmt = (
            update(table).where(table.c.id == row_id).values(**values).returning(*_columns(table))
        )
    else:
        stmt = select(*_columns(table)).where(table.c.id == row_id)
    result = await _run(session, stmt)
    row = result.mappings().one_or_none()
    return None if row is None else _model(kind, row)


async def lock_responder(session: AsyncSession, user_id: UUID, agency_id: UUID) -> bool:
    stmt = (
        select(users.c.id)
        .where(
            users.c.id == user_id,
            users.c.agency_id == agency_id,
            users.c.role_code == "FIELD_RESPONDER",
            users.c.status == "ACTIVE",
            users.c.deleted_at.is_(None),
        )
        .with_for_update()
    )
    return await session.scalar(stmt) is not None


async def current_team(session: AsyncSession, user_id: UUID) -> str | None:
    stmt = (
        select(teams.c.name)
        .join(members, members.c.team_id == teams.c.id)
        .where(members.c.user_id == user_id, members.c.left_at.is_(None))
    )
    return cast("str | None", await session.scalar(stmt))


async def change_member(
    session: AsyncSession, team_id: UUID, user_id: UUID, leader: bool | None
) -> Member | None:
    values = {"left_at": func.now()} if leader is None else {"is_leader": leader}
    stmt = (
        update(members)
        .where(
            members.c.team_id == team_id, members.c.user_id == user_id, members.c.left_at.is_(None)
        )
        .values(**values)
        .returning(*members.c)
        .cte("changed")
    )
    row = (await session.execute(_named(stmt))).mappings().one_or_none()
    return None if row is None else Member.model_validate(row)
