"""Atomic report snapshots and keyset reads under the caller's database identity."""

from uuid import UUID

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from rescuevision_api.core.errors import NotFoundError
from rescuevision_api.core.pagination import Position
from rescuevision_api.reports import schemas as m


async def listing(
    session: AsyncSession, incident: UUID, q: m.Query, after: Position | None
) -> list[m.Summary]:
    rows = await session.execute(
        text("""
      SELECT id,incident_id,title,report_type,status,created_at,
             pdf_storage_key IS NOT NULL AS pdf_ready
      FROM reports WHERE incident_id=:incident
      AND (CAST(:kind AS report_type) IS NULL OR report_type=:kind)
      AND (CAST(:status AS report_status) IS NULL OR status=:status)
      AND (CAST(:after AS uuid) IS NULL OR (created_at,id)<(:stamp,:after))
      ORDER BY created_at DESC,id DESC LIMIT :size
    """),
        {
            "incident": incident,
            "kind": q.report_type,
            "status": q.status,
            "after": after.last_id if after else None,
            "stamp": after.sort_value if after else None,
            "size": q.limit + 1,
        },
    )
    return [m.Summary.model_validate(row) for row in rows.mappings()]


async def detail(
    session: AsyncSession, incident: UUID, identifier: UUID
) -> tuple[m.Report, str | None]:
    row = (
        (
            await session.execute(
                text("""
      SELECT r.*,
             pdf_storage_key IS NOT NULL AS pdf_ready,
        ARRAY(SELECT agency_id FROM report_shares WHERE report_id=r.id ORDER BY agency_id) AS shares
      FROM reports r WHERE r.id=:id AND r.incident_id=:incident
    """),
                {"incident": incident, "id": identifier},
            )
        )
        .mappings()
        .one_or_none()
    )
    if row is None:
        raise NotFoundError("report_missing")
    return m.Report.model_validate(row), row["pdf_storage_key"]


async def create(session: AsyncSession, incident: UUID, body: m.Create) -> UUID:
    result: UUID | None = await session.scalar(
        text("""
      WITH area AS (
        SELECT geom FROM zones WHERE incident_id=:incident AND id=:scope_zone_id
      ), inventory AS MATERIALIZED (
        SELECT b.id,b.footprint FROM buildings b WHERE b.incident_id=:incident
          AND (CAST(:scope_zone_id AS uuid) IS NULL
             OR ST_Intersects(b.footprint,(SELECT geom FROM area)))
          AND (CAST(:period_to AS timestamptz) IS NULL OR b.created_at<=:period_to)
      ), reviews AS MATERIALIZED (
        SELECT a.* FROM building_assessments a JOIN inventory b ON a.building_id=b.id
        WHERE (CAST(:period_from AS timestamptz) IS NULL OR a.created_at>=:period_from)
          AND (CAST(:period_to AS timestamptz) IS NULL OR a.created_at<=:period_to)
      ), grades AS (
        SELECT b.id,a.id AS assessment,coalesce(a.damage_grade::text,'UNCLASSIFIED') AS grade
        FROM inventory b LEFT JOIN reviews a ON a.building_id=b.id AND a.is_current
          AND a.review_status IN ('CONFIRMED','CORRECTED')
      ), prices AS (
        SELECT DISTINCT ON (c.building_id) c.* FROM cost_estimates c
        JOIN grades g ON g.assessment=c.assessment_id AND g.id=c.building_id
        WHERE (CAST(:period_to AS timestamptz) IS NULL OR c.computed_at<=:period_to)
        ORDER BY c.building_id,c.computed_at DESC,c.id DESC
      )
      INSERT INTO reports(incident_id,report_type,title,period_from,period_to,scope_zone_id,
                          generated_by,stats_snapshot)
      SELECT :incident,:report_type,:title,:period_from,:period_to,:scope_zone_id,
        app.current_user_id(),jsonb_build_object(
          'locale',CAST(:locale AS text),'mission_id',CAST(:mission_id AS uuid),
          'buildings',(SELECT count(*) FROM grades),
          'coverage_gaps',(SELECT count(*) FROM grades WHERE grade='UNCLASSIFIED'),
          'confirmed',(SELECT count(assessment) FROM grades),
          'pending',(SELECT count(DISTINCT building_id) FROM reviews WHERE review_status='PENDING'),
          'grades',(SELECT coalesce(jsonb_object_agg(grade,n),'{}') FROM (
             SELECT grade,count(*) AS n FROM grades GROUP BY grade) counts),
          'costs',(SELECT coalesce(jsonb_agg(t ORDER BY currency),'[]') FROM (
             SELECT currency,sum(cost_low) AS low,sum(cost_high) AS high
             FROM prices GROUP BY currency) t),
          'models',(SELECT coalesce(jsonb_agg(t ORDER BY name,version),'[]') FROM (
             SELECT DISTINCT m.name,m.version FROM processing_jobs j
             JOIN inference_runs r ON r.job_id=j.id
             JOIN ai_models m ON m.id=r.model_id
             WHERE j.incident_id=:incident AND r.status='SUCCEEDED'
             AND (CAST(:period_from AS timestamptz) IS NULL OR r.finished_at>=:period_from)
             AND (CAST(:period_to AS timestamptz) IS NULL OR r.finished_at<=:period_to)
             ORDER BY m.name,m.version LIMIT 100) t),
          'cases',(SELECT count(*) FROM assistance_cases c WHERE c.incident_id=:incident
             AND (CAST(:scope_zone_id AS uuid) IS NULL
             OR ST_Intersects(c.location,(SELECT geom FROM area)))
             AND (CAST(:period_from AS timestamptz) IS NULL OR c.created_at>=:period_from)
             AND (CAST(:period_to AS timestamptz) IS NULL OR c.created_at<=:period_to)),
          'mission_status',(SELECT status FROM missions
             WHERE id=:mission_id AND incident_id=:incident))
      WHERE (CAST(:scope_zone_id AS uuid) IS NULL OR EXISTS(SELECT FROM area))
        AND (CAST(:mission_id AS uuid) IS NULL OR EXISTS(
          SELECT FROM missions
             WHERE id=:mission_id AND incident_id=:incident))
      RETURNING id
    """),
        {"incident": incident, **body.model_dump()},
    )
    if result is None:
        raise NotFoundError("report_scope_missing")
    return result


async def shared(session: AsyncSession, incident: UUID) -> bool:
    return bool(
        await session.scalar(
            text("""
       SELECT EXISTS (SELECT FROM reports WHERE incident_id=:incident AND status='PUBLISHED'
         AND id=ANY((SELECT app.shared_report_ids())::uuid[]))
    """),
            {"incident": incident},
        )
    )
