"""Scoped pending assessment, confirmed assessment or economic assumptions for review tests."""

from uuid import UUID

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncEngine


async def profile(owner: AsyncEngine, identifier: UUID) -> None:
    async with owner.begin() as conn:
        await conn.execute(
            text("""
            INSERT INTO cost_profiles(id,name,region,currency,source,valid_from)
            VALUES (:id,'TEST','Cairo','EGP','Fixture',current_date)
        """),
            {"id": identifier},
        )
        await conn.execute(
            text("""
            INSERT INTO cost_profile_unit_rates VALUES (:id,'UNKNOWN','UNKNOWN',100,200)
        """),
            {"id": identifier},
        )
        await conn.execute(
            text("""
            INSERT INTO cost_profile_repair_ratios VALUES (:id,'MAJOR',0.5,0.75)
        """),
            {"id": identifier},
        )


async def building(owner: AsyncEngine, incident: UUID, identifier: UUID, actor: UUID) -> None:
    async with owner.begin() as conn:
        await conn.execute(
            text("""
           INSERT INTO buildings(id,incident_id,footprint,floors,source)
           VALUES (:id,:incident,ST_MakeEnvelope(31.233,30.043,31.2331,30.0431,4326),2,'MANUAL')
        """),
            {"id": identifier, "incident": incident},
        )
        await conn.execute(
            text("""
           INSERT INTO building_assessments(building_id,assessed_by,method,damage_grade,
                                           review_status,reviewed_by,reviewed_at)
           VALUES (:id,:user,'FIELD_INSPECTION','MAJOR','CONFIRMED',:user,now())
        """),
            {"id": identifier, "user": actor},
        )


async def pending(owner: AsyncEngine, identifier: UUID, assessment: UUID, actor: UUID) -> None:
    async with owner.begin() as conn:
        await conn.execute(
            text("""
           INSERT INTO building_assessments(id,building_id,assessed_by,method,
                     damage_grade,is_current)
           VALUES (:assessment,:id,:user,'FIELD_INSPECTION','MINOR',false)
        """),
            {"assessment": assessment, "id": identifier, "user": actor},
        )
