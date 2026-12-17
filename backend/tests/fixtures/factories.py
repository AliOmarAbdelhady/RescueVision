"""Test data factories. They write through the owner connection (RLS does not apply to
arranging data); the code under test always reads through the real roles.

Values are deterministic: a per-database counter, never random text (T3).
"""

from __future__ import annotations

import itertools
from dataclasses import dataclass
from typing import Literal
from uuid import UUID

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncEngine

RoleCode = Literal["PLATFORM_ADMIN", "AGENCY_ADMIN", "COMMANDER", "ANALYST", "FIELD_RESPONDER"]
AgencyType = Literal["GOVERNMENT", "POLICE", "EMS", "FIRE"]
UserStatus = Literal["INVITED", "ACTIVE", "SUSPENDED"]
Participation = Literal["INVITED", "ACTIVE", "WITHDRAWN"]


@dataclass(frozen=True, slots=True)
class Factory:
    owner: AsyncEngine
    _counter: itertools.count[int]

    @classmethod
    def for_engine(cls, owner: AsyncEngine) -> Factory:
        return cls(owner=owner, _counter=itertools.count(1))

    def _next(self) -> int:
        return next(self._counter)

    async def _scalar(self, sql: str, params: dict[str, object]) -> UUID:
        async with self.owner.begin() as conn:
            value = (await conn.execute(text(sql), params)).scalar_one()
        if not isinstance(value, UUID):
            msg = f"expected a UUID from the factory query, got {type(value).__name__}"
            raise TypeError(msg)
        return value

    async def agency(self, *, agency_type: AgencyType = "EMS", name: str | None = None) -> UUID:
        n = self._next()
        return await self._scalar(
            "INSERT INTO agencies (name, agency_type) VALUES (:name, :type) RETURNING id",
            {"name": name or f"Test Agency {n}", "type": agency_type},
        )

    async def user(
        self,
        *,
        agency_id: UUID | None,
        role: RoleCode = "FIELD_RESPONDER",
        status: UserStatus = "ACTIVE",
        email: str | None = None,
        password_hash: str | None = None,
    ) -> UUID:
        n = self._next()
        return await self._scalar(
            "INSERT INTO users (agency_id, role_code, full_name, email, password_hash, status) "
            "VALUES (:agency, :role, :name, :email, :hash, CAST(:status AS user_status)) "
            "RETURNING id",
            {
                "agency": agency_id,
                "role": role,
                "name": f"Test User {n}",
                "email": email or f"user{n}@factory.test",
                "hash": password_hash or "not-a-hash",
                "status": status,
            },
        )

    async def citizen(self) -> UUID:
        n = self._next()
        return await self._scalar(
            "INSERT INTO citizens (phone) VALUES (:phone) RETURNING id",
            {"phone": f"+20 100 {n:03d} {n:04d}"},
        )

    async def incident(self, *, lead_agency_id: UUID, historical: bool = False) -> UUID:
        """An incident led by ``lead_agency_id``, which also joins it as the ACTIVE lead."""
        n = self._next()
        incident_id = await self._scalar(
            # A 1 km square in central Cairo.
            "INSERT INTO incidents (code, name, disaster_type, severity, lead_agency_id, area,"
            " is_historical) VALUES (:code, :name, 'FLOOD', 2, :lead,"
            " ST_Multi(ST_MakeEnvelope(31.230, 30.040, 31.240, 30.050, 4326)), :historical)"
            " RETURNING id",
            {
                "code": f"TEST-{n:04d}",
                "name": f"Test incident {n}",
                "lead": lead_agency_id,
                "historical": historical,
            },
        )
        await self.join(incident_id, lead_agency_id, status="ACTIVE", lead=True)
        return incident_id

    async def join(
        self,
        incident_id: UUID,
        agency_id: UUID,
        *,
        status: Participation = "ACTIVE",
        lead: bool = False,
    ) -> None:
        async with self.owner.begin() as conn:
            await conn.execute(
                text(
                    "INSERT INTO incident_agencies (incident_id, agency_id, participation, status,"
                    " joined_at) VALUES (:incident, :agency,"
                    " CAST(:participation AS participation_role),"
                    " CAST(:status AS participation_status),"
                    " CASE WHEN :joined THEN now() END)"
                ),
                {
                    "incident": incident_id,
                    "agency": agency_id,
                    "participation": "LEAD" if lead else "SUPPORT",
                    "status": status,
                    "joined": status == "ACTIVE",
                },
            )

    async def zone(self, incident: UUID) -> UUID:
        return await self._scalar(
            "INSERT INTO zones(incident_id,name,zone_type,geom) VALUES "
            "(:id,'Sector','SECTOR',ST_SetSRID(ST_Point(31.235,30.045),4326)) RETURNING id",
            {"id": incident},
        )

    async def vehicle(self, *, agency_id: UUID) -> UUID:
        return await self._scalar(
            "INSERT INTO vehicles (agency_id, call_sign, vehicle_type) "
            "VALUES (:agency, :sign, 'AMBULANCE') RETURNING id",
            {"agency": agency_id, "sign": f"Unit {self._next()}"},
        )

    async def team(self, *, agency_id: UUID, members: tuple[UUID, ...] = ()) -> UUID:
        n = self._next()
        team_id = await self._scalar(
            "INSERT INTO teams (agency_id, name, team_type) VALUES (:agency, :name, 'RESCUE_SQUAD')"
            " RETURNING id",
            {"agency": agency_id, "name": f"Test Team {n}"},
        )
        async with self.owner.begin() as conn:
            for member in members:
                await conn.execute(
                    text("INSERT INTO team_members (team_id, user_id) VALUES (:team, :user)"),
                    {"team": team_id, "user": member},
                )
        return team_id

    async def mission(
        self,
        *,
        incident_id: UUID,
        agency_id: UUID,
        team_id: UUID | None = None,
        user_id: UUID | None = None,
    ) -> UUID:
        """A mission of ``agency_id``, assigned to ``team_id`` or ``user_id`` when given."""
        n = self._next()
        mission_id = await self._scalar(
            "INSERT INTO missions (incident_id, agency_id, code, title, mission_type)"
            " VALUES (:incident, :agency, :code, :title, 'SEARCH_RESCUE') RETURNING id",
            {
                "incident": incident_id,
                "agency": agency_id,
                "code": f"M-{n:04d}",
                "title": f"Test mission {n}",
            },
        )
        if team_id is not None or user_id is not None:
            async with self.owner.begin() as conn:
                await conn.execute(
                    text(
                        "INSERT INTO mission_assignments (mission_id, team_id, user_id)"
                        " VALUES (:mission, :team, :user)"
                    ),
                    {"mission": mission_id, "team": team_id, "user": user_id},
                )
        return mission_id

    async def email_of(self, user_id: UUID) -> str:
        async with self.owner.connect() as conn:
            value = (
                await conn.execute(
                    text("SELECT email::text FROM users WHERE id = :u"), {"u": user_id}
                )
            ).scalar_one()
        return str(value)
