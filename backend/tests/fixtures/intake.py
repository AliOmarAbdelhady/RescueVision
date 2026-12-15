"""Two reports from a citizen at the same location."""

from uuid import UUID, uuid4

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncEngine


async def reports(owner: AsyncEngine, incident: UUID) -> tuple[UUID, UUID]:
    earlier, later = uuid4(), uuid4()
    async with owner.begin() as conn:
        await conn.execute(
            text("""
          WITH citizen AS (
              INSERT INTO citizens(phone,phone_verified_at)
              VALUES ('+201234561234',now()) RETURNING id
          )
          INSERT INTO citizen_requests(id,citizen_id,incident_id,request_type,location,created_at)
          SELECT r.id,c.id,:incident,'INJURED',ST_SetSRID(ST_Point(31.235,30.045),4326),r.at
          FROM citizen c CROSS JOIN (VALUES
          (CAST(:earlier AS uuid),now()-interval '1 minute'),(CAST(:later AS uuid),now())
          ) r(id,at)
        """),
            {"earlier": earlier, "later": later, "incident": incident},
        )
    return earlier, later
