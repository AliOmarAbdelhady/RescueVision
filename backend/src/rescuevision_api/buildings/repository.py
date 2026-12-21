"""Parameterised SQLAlchemy queries for this domain; never commits (B1)."""

import json
from uuid import UUID

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from rescuevision_api.buildings import schemas as m
from rescuevision_api.core.pagination import PageQuery, Position

_BUILDINGS = """
 SELECT b.id,b.incident_id,ST_AsGeoJSON(b.footprint,15)::jsonb AS footprint,b.area_m2,
        b.floors,b.height_m,b.occupancy,b.construction,b.est_occupants,b.address,b.source,
        b.created_at,a.id AS assessment_id,a.damage_grade,a.review_status
 FROM buildings b LEFT JOIN LATERAL (
    SELECT id,damage_grade,review_status FROM building_assessments
    WHERE building_id=b.id AND (is_current OR review_status='PENDING')
    ORDER BY is_current DESC,created_at DESC,id DESC LIMIT 1
 ) a ON true WHERE b.incident_id=:incident
"""


def bounds(q: PageQuery, after: Position | None) -> dict[str, object]:
    return {
        "size": q.limit + 1,
        "after": after.last_id if after else None,
        "stamp": after.sort_value if after else None,
    }


async def listing(
    session: AsyncSession, incident: UUID, q: m.Query, after: Position | None
) -> list[m.Building]:
    box = q.bbox
    rows = await session.execute(
        text(
            _BUILDINGS
            + """
       AND (CAST(:grade AS damage_grade) IS NULL OR a.damage_grade=:grade)
       AND (CAST(:state AS review_status) IS NULL OR a.review_status=:state)
       AND (CAST(:use AS occupancy_type) IS NULL OR b.occupancy=:use)
       AND (CAST(:west AS float8) IS NULL OR
           ST_Intersects(b.footprint,ST_MakeEnvelope(:west,:south,:east,:north,4326)))
       AND (CAST(:zone AS uuid) IS NULL OR EXISTS (
         SELECT FROM zones z WHERE z.id=:zone AND z.incident_id=b.incident_id
          AND ST_Intersects(z.geom,b.footprint)))
       AND (CAST(:after AS uuid) IS NULL OR (b.created_at,b.id)<(:stamp,:after))
       ORDER BY b.created_at DESC,b.id DESC LIMIT :size
    """
        ),
        {
            **bounds(q, after),
            "incident": incident,
            "grade": q.damage_grade,
            "state": q.review_status,
            "use": q.occupancy,
            "zone": q.zone_id,
            "west": box.min_lon if box else None,
            "south": box.min_lat if box else None,
            "east": box.max_lon if box else None,
            "north": box.max_lat if box else None,
        },
    )
    return [m.Building.model_validate(row) for row in rows.mappings()]


async def building(
    session: AsyncSession, incident: UUID, identifier: UUID, *, lock: bool = False
) -> m.Building | None:
    sql = _BUILDINGS + " AND b.id=:id"
    if lock:
        sql += " FOR UPDATE OF b"
    row = (
        (await session.execute(text(sql), {"incident": incident, "id": identifier}))
        .mappings()
        .one_or_none()
    )
    return m.Building.model_validate(row) if row else None


async def save(
    session: AsyncSession, incident: UUID, identifier: UUID | None, body: m.BuildingEdit
) -> UUID | None:
    params = body.model_dump()
    if isinstance(body, m.BuildingCreate):
        params["footprint"] = body.footprint.model_dump_json()
        sql = """
          WITH shape AS (SELECT ST_SetSRID(ST_GeomFromGeoJSON(:footprint),4326) AS geom)
          INSERT INTO buildings(incident_id,footprint,source,floors,height_m,occupancy,construction,
                      est_occupants,address)
          SELECT i.id,geom,'MANUAL',:floors,:height_m,
                coalesce(CAST(:occupancy AS occupancy_type),'UNKNOWN'),
                coalesce(CAST(:construction AS construction_type),'UNKNOWN'),:est_occupants,:address
          FROM shape JOIN incidents i ON i.id=:incident
          WHERE CASE WHEN ST_IsValid(geom) AND NOT ST_IsEmpty(geom) THEN
             ST_Covers(i.area,geom) AND ST_Area(geom::geography) BETWEEN 1 AND 1000000
             ELSE false END RETURNING id
        """
    else:
        sql = """
           UPDATE buildings SET floors=coalesce(:floors,floors),
              height_m=coalesce(:height_m,height_m),
             occupancy=coalesce(:occupancy,occupancy),construction=coalesce(:construction,construction),
             est_occupants=coalesce(:est_occupants,est_occupants),address=coalesce(:address,address)
           WHERE incident_id=:incident AND id=:id RETURNING id
        """
    result: UUID | None = await session.scalar(
        text(sql), {**params, "incident": incident, "id": identifier}
    )
    return result


async def imagery(session: AsyncSession, identifier: UUID) -> list[m.BuildingImage]:
    rows = await session.execute(
        text("""
       SELECT DISTINCT ON(s.phase) i.id AS image_id,s.id AS session_id,s.phase,i.captured_at
       FROM buildings b JOIN capture_sessions s ON s.incident_id=b.incident_id
       JOIN images i ON i.session_id=s.id AND ST_Intersects(i.footprint,b.footprint)
       WHERE b.id=:id AND NOT i.excluded
       ORDER BY s.phase,i.captured_at DESC NULLS LAST,i.id DESC
    """),
        {"id": identifier},
    )
    return [m.BuildingImage.model_validate(row) for row in rows.mappings()]


async def assessments(
    session: AsyncSession, incident: UUID, identifier: UUID, q: PageQuery, after: Position | None
) -> list[m.Assessment] | None:
    rows = await session.execute(
        text("""
        SELECT a.* FROM buildings b LEFT JOIN building_assessments a
          ON a.building_id=b.id
          AND (CAST(:after AS uuid) IS NULL OR (a.created_at,a.id)<(:stamp,:after))
        WHERE b.id=:id AND b.incident_id=:incident
        ORDER BY a.created_at DESC,a.id DESC LIMIT :size
    """),
        {**bounds(q, after), "id": identifier, "incident": incident},
    )
    visible = rows.mappings().all()
    if not visible:
        return None
    return [m.Assessment.model_validate(row) for row in visible if row["id"] is not None]


async def propose(session: AsyncSession, building_id: UUID, body: m.Proposal) -> UUID:
    identifier: UUID = (
        await session.execute(
            text("""
        INSERT INTO building_assessments(building_id,assessed_by,method,damage_grade,
                                         is_current,review_note)
        VALUES(:building,app.current_user_id(),'FIELD_INSPECTION',:grade,false,:reason)
        RETURNING id
    """),
            {"building": building_id, "grade": body.damage_grade, "reason": body.reason},
        )
    ).scalar_one()
    return identifier


async def review(
    session: AsyncSession, building_id: UUID, identifier: UUID, body: m.AssessmentReview
) -> m.Assessment | None:
    if body.decision != "REJECTED":
        await session.execute(
            text("""
          UPDATE building_assessments SET is_current=false
          WHERE building_id=:building AND is_current AND id<>:id
        """),
            {"building": building_id, "id": identifier},
        )
    row = (
        (
            await session.execute(
                text("""
       UPDATE building_assessments SET review_status=:decision,reviewed_at=now(),
         reviewed_by=app.current_user_id(),review_note=:reason,
         damage_grade=coalesce(:grade,damage_grade),is_current=:current
       WHERE id=:id AND building_id=:building AND review_status='PENDING' RETURNING *
    """),
                {
                    "building": building_id,
                    "id": identifier,
                    "decision": body.decision,
                    "reason": body.reason,
                    "grade": body.damage_grade,
                    "current": body.decision != "REJECTED",
                },
            )
        )
        .mappings()
        .one_or_none()
    )
    return m.Assessment.model_validate(row) if row else None


async def costs(
    session: AsyncSession, incident: UUID, identifier: UUID, q: PageQuery, after: Position | None
) -> list[m.Cost] | None:
    rows = await session.execute(
        text("""
        SELECT a.* FROM buildings b LEFT JOIN cost_estimates a
          ON a.building_id=b.id
          AND (CAST(:after AS uuid) IS NULL OR (a.computed_at,a.id)<(:stamp,:after))
        WHERE b.id=:id AND b.incident_id=:incident
        ORDER BY a.computed_at DESC,a.id DESC LIMIT :size
    """),
        {**bounds(q, after), "id": identifier, "incident": incident},
    )
    visible = rows.mappings().all()
    if not visible:
        return None
    return [m.Cost.model_validate(row) for row in visible if row["id"] is not None]


async def compute(session: AsyncSession, identifier: UUID, body: m.Compute) -> m.Cost | None:
    row = (
        (
            await session.execute(
                text("""
       WITH estimate AS (
         SELECT b.id,a.id AS assessment,p.id AS profile,p.currency,r.ratio_low,r.ratio_high,
              round(b.area_m2*coalesce(b.floors,CAST(:default AS int)),2) AS area,
              u.cost_per_m2_low AS low,u.cost_per_m2_high AS high,
              jsonb_build_object('defaulted',b.floors IS NULL,'floors',coalesce(b.floors,:default),
                   'low_rate',u.cost_per_m2_low,'high_rate',u.cost_per_m2_high,
                   'source',p.source,'date',p.valid_from) AS assumptions
         FROM buildings b JOIN building_assessments a ON a.building_id=b.id AND a.is_current
         JOIN cost_profiles p ON p.id=:profile
         JOIN cost_profile_unit_rates u ON u.profile_id=p.id AND u.occupancy=b.occupancy
             AND u.construction=b.construction
         JOIN cost_profile_repair_ratios r ON r.profile_id=p.id AND r.damage_grade=a.damage_grade
         WHERE b.id=:id AND a.review_status IN ('CONFIRMED','CORRECTED')
           AND a.damage_grade<>'UNCLASSIFIED'
       )
       INSERT INTO cost_estimates(building_id,assessment_id,cost_profile_id,floor_area_m2,
             repair_ratio_low,repair_ratio_high,cost_low,cost_high,currency,assumptions)
       SELECT id,assessment,profile,area,ratio_low,ratio_high,
              round(area*low*ratio_low,2),round(area*high*ratio_high,2),currency,assumptions
       FROM estimate WHERE area<10000000000 AND round(area*high*ratio_high,2)<1000000000000
       RETURNING *
    """),
                {"id": identifier, "profile": body.cost_profile_id, "default": body.default_floors},
            )
        )
        .mappings()
        .one_or_none()
    )
    return m.Cost.model_validate(row) if row else None


async def summary(
    session: AsyncSession, incident: UUID, zone: UUID | None
) -> list[m.DamageSummary]:
    rows = await session.execute(
        text("""
       SELECT coalesce(a.damage_grade,'UNCLASSIFIED') AS damage_grade,count(*) AS count,
              count(*) FILTER(WHERE a.review_status IN ('CONFIRMED','CORRECTED')) AS confirmed,
              count(*) FILTER(WHERE a.review_status='PENDING') AS pending
       FROM buildings b LEFT JOIN LATERAL (
          SELECT damage_grade,review_status FROM building_assessments
          WHERE building_id=b.id AND (is_current OR review_status='PENDING')
          ORDER BY is_current DESC,created_at DESC,id DESC LIMIT 1
       ) a ON true WHERE b.incident_id=:incident AND (CAST(:zone AS uuid) IS NULL OR EXISTS (
         SELECT FROM zones z WHERE z.incident_id=b.incident_id AND z.id=:zone
         AND ST_Intersects(z.geom,b.footprint)))
       GROUP BY 1 ORDER BY 1
    """),
        {"incident": incident, "zone": zone},
    )
    return [m.DamageSummary.model_validate(row) for row in rows.mappings()]


async def import_source(session: AsyncSession, incident: UUID, intent: UUID) -> UUID | None:
    result: UUID | None = await session.scalar(
        text("""
       SELECT result_id FROM platform.upload_intents WHERE id=:id AND status='ACCEPTED'
         AND purpose='BASE_MAP_IMPORT' AND owner_user_id=app.current_user_id()
         AND incident_id=:incident
    """),
        {"incident": incident, "id": intent},
    )
    return result


async def profiles(
    session: AsyncSession, q: m.ProfileQuery, after: Position | None
) -> list[m.CostProfile]:
    rows = await session.execute(
        text("""
       SELECT * FROM cost_profiles WHERE (CAST(:region AS text) IS NULL OR region=:region)
         AND (CAST(:currency AS text) IS NULL OR currency=:currency)
         AND (CAST(:after AS uuid) IS NULL OR (valid_from,id)<(:stamp,:after))
       ORDER BY valid_from DESC,id DESC LIMIT :size
    """),
        {**bounds(q, after), "region": q.region, "currency": q.currency},
    )
    return [m.CostProfile.model_validate(row) for row in rows.mappings()]


async def profile(session: AsyncSession, identifier: UUID) -> m.ProfileDetail | None:
    row = (
        (
            await session.execute(
                text("""
       SELECT p.*,
         coalesce((SELECT jsonb_agg(to_jsonb(u)-'profile_id' ORDER BY occupancy,construction)
                   FROM cost_profile_unit_rates u WHERE profile_id=p.id),'[]') AS unit_rates,
         coalesce((SELECT jsonb_agg(to_jsonb(r)-'profile_id' ORDER BY damage_grade)
                   FROM cost_profile_repair_ratios r WHERE profile_id=p.id),'[]') AS repair_ratios
       FROM cost_profiles p WHERE p.id=:id
    """),
                {"id": identifier},
            )
        )
        .mappings()
        .one_or_none()
    )
    return m.ProfileDetail.model_validate(row) if row else None


async def prices(
    session: AsyncSession, body: m.NewProfile | m.UpdateProfile, identifier: UUID | None
) -> UUID | None:
    if isinstance(body, m.NewProfile):
        sql = """
           INSERT INTO cost_profiles(name,region,currency,source,valid_from)
           VALUES (:name,:region,:currency,:source,:valid_from) ON CONFLICT (name) DO NOTHING
           RETURNING id
        """
    else:
        sql = """
           UPDATE cost_profiles SET name=coalesce(:name,name),region=coalesce(:region,region),
               source=coalesce(:source,source),valid_from=coalesce(:valid_from,valid_from)
           WHERE id=:id RETURNING id
        """
    saved: UUID | None = await session.scalar(text(sql), {**body.model_dump(), "id": identifier})
    if saved:
        data = body.model_dump(mode="json")
        await session.execute(
            text("""
          WITH rates AS (
            INSERT INTO cost_profile_unit_rates
            SELECT :id,occupancy,construction,cost_per_m2_low,cost_per_m2_high
            FROM jsonb_populate_recordset(NULL::cost_profile_unit_rates,CAST(:units AS jsonb))
            ON CONFLICT (profile_id,occupancy,construction) DO UPDATE SET
              cost_per_m2_low=excluded.cost_per_m2_low,cost_per_m2_high=excluded.cost_per_m2_high
          )
          INSERT INTO cost_profile_repair_ratios
          SELECT :id,damage_grade,ratio_low,ratio_high
          FROM jsonb_populate_recordset(NULL::cost_profile_repair_ratios,CAST(:ratios AS jsonb))
          ON CONFLICT (profile_id,damage_grade) DO UPDATE SET
            ratio_low=excluded.ratio_low,ratio_high=excluded.ratio_high
        """),
            {
                "id": saved,
                "units": json.dumps(data["unit_rates"]),
                "ratios": json.dumps(data["repair_ratios"]),
            },
        )
    return saved
