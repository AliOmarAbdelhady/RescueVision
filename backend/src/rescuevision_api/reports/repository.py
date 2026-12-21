"""Atomic report snapshots and keyset reads under the caller's database identity."""

from uuid import UUID

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from rescuevision_api.core.errors import NotFoundError
from rescuevision_api.core.pagination import Position
from rescuevision_api.reports import schemas as m


async def listing(
    session: AsyncSession, incident: UUID | None, q: m.Query, after: Position | None
) -> list[m.ReportSummary]:
    rows = await session.execute(
        text("""
      SELECT id,incident_id,title,report_type,status,created_at,
             pdf_storage_key IS NOT NULL AS pdf_ready
      FROM reports WHERE (incident_id=:incident OR
        (CAST(:incident AS uuid) IS NULL AND status='PUBLISHED'
         AND id=ANY((SELECT app.shared_report_ids())::uuid[])))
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
    return [m.ReportSummary.model_validate(row) for row in rows.mappings()]


async def detail(
    session: AsyncSession, incident: UUID, identifier: UUID
) -> tuple[m.ReportDetail, str | None]:
    row = (
        (
            await session.execute(
                text("""
      SELECT r.*,
        encode(sha256(convert_to(jsonb_build_array(to_jsonb(r),
          ARRAY(SELECT agency_id FROM report_shares WHERE report_id=r.id ORDER BY agency_id)
        )::text,'UTF8')),'hex') AS revision,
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
    return m.ReportDetail.model_validate(row), row["pdf_storage_key"]


async def create(session: AsyncSession, incident: UUID, body: m.ReportCreate) -> UUID:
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
      ), points AS MATERIALIZED (
        SELECT ST_PointOnSurface(b.footprint) AS pt,g.assessment IS NOT NULL AS reviewed
        FROM inventory b JOIN grades g ON g.id=b.id
      ), extent AS (
        SELECT floor(min(ST_X(pt))*100)/100 AS west,floor(min(ST_Y(pt))*100)/100 AS south,
               max(ST_X(pt)) AS east,max(ST_Y(pt)) AS north FROM points
      ), grid AS (
        SELECT west,south,greatest(0.01,ceil(greatest(east-west,north-south)*100/8)/100) AS step
        FROM extent WHERE west IS NOT NULL
      ), cells AS (
        SELECT least(7,floor((ST_X(pt)-west)/step)::int) AS x,
               least(7,floor((ST_Y(pt)-south)/step)::int) AS y,
               count(*) AS total,count(*) FILTER (WHERE reviewed) AS reviewed
        FROM points CROSS JOIN grid GROUP BY 1,2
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
          'coverage_map',(SELECT jsonb_build_object('west',west,'south',south,'step',step,
            'cells',(SELECT jsonb_agg(c ORDER BY c.y,c.x) FROM cells c)) FROM grid),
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


async def author(session: AsyncSession, incident: UUID, identifier: UUID) -> UUID | None:
    """The agency that wrote the report; None when its author is gone or not visible."""
    row = (
        await session.execute(
            text("""
       SELECT u.agency_id FROM reports r LEFT JOIN users u ON u.id=r.generated_by
       WHERE r.id=:id AND r.incident_id=:incident
    """),
            {"id": identifier, "incident": incident},
        )
    ).one_or_none()
    if row is None:
        raise NotFoundError("report_missing")
    agency: UUID | None = row.agency_id
    return agency


async def locked(session: AsyncSession, identifier: UUID) -> m.Status | None:
    status: m.Status | None = await session.scalar(
        text("SELECT status FROM reports WHERE id=:id FOR UPDATE"), {"id": identifier}
    )
    return status


async def update(
    session: AsyncSession, identifier: UUID, status: m.Status, body: m.Payload
) -> None:
    edit = body if isinstance(body, m.ReportEdit) else None
    await session.execute(
        text("""
      UPDATE reports SET status=:status,title=coalesce(:title,title),
          commentary=CASE WHEN :edited THEN :commentary ELSE commentary END,
          review_note=CASE WHEN :reviewed THEN :note ELSE review_note END,
          approved_by=CASE WHEN :approved THEN app.current_user_id() ELSE approved_by END,
          approved_at=CASE WHEN :approved THEN now() ELSE approved_at END,
          job_id=NULL,pdf_storage_key=NULL,html_storage_key=NULL
       WHERE id=:id
    """),
        {
            "id": identifier,
            "status": status,
            "title": edit.title if edit else None,
            "edited": edit is not None and "commentary" in edit.model_fields_set,
            "commentary": edit.commentary if edit else None,
            "reviewed": isinstance(body, (m.Approval, m.Return)),
            "note": body.review_note if isinstance(body, (m.Approval, m.Return)) else None,
            "approved": status == "APPROVED",
        },
    )


async def share(session: AsyncSession, identifier: UUID, body: m.Share) -> None:
    result = await session.scalar(
        text("""
      WITH targets AS (
         SELECT id FROM agencies WHERE id=ANY(CAST(:ids AS uuid[])) AND is_active
      ), added AS (
         INSERT INTO report_shares(report_id,agency_id,shared_by)
         SELECT :id,id,app.current_user_id() FROM targets
         ON CONFLICT DO NOTHING RETURNING agency_id
      )
      SELECT count(*) FROM targets
    """),
        {"id": identifier, "ids": body.agency_ids},
    )
    if result != len(body.agency_ids):
        raise NotFoundError("report_recipient_missing")


async def similar(session: AsyncSession, incident: UUID, body: m.Similar) -> list[m.Match]:
    source = (
        await session.execute(
            text("""
      SELECT e.id FROM image_embeddings e JOIN ai_models m ON m.id=e.model_id
      WHERE e.incident_id=:incident AND m.task='IMAGE_EMBEDDING' AND m.is_active
      AND ((e.source_kind='SCENE_TILE' AND e.image_id=:image AND EXISTS (
         SELECT FROM images f JOIN capture_sessions s ON s.id=f.session_id
         WHERE f.id=e.image_id AND s.incident_id=e.incident_id AND NOT f.excluded))
        OR (e.source_kind='BUILDING_CROP' AND e.building_id=:building AND EXISTS (
         SELECT FROM buildings b WHERE b.id=e.building_id AND b.incident_id=e.incident_id)))
      ORDER BY e.created_at DESC,e.id DESC LIMIT 1
    """),
            {"incident": incident, "image": body.image_id, "building": body.building_id},
        )
    ).scalar_one_or_none()
    if source is None:
        raise NotFoundError("embedding_missing")
    rows = await session.execute(
        text("""
      WITH neighbors AS (
        SELECT e.incident_id,e.embedding <=> q.embedding AS distance
        FROM image_embeddings q JOIN image_embeddings e ON e.model_id=q.model_id
        JOIN incidents i ON i.id=e.incident_id
        WHERE q.id=:id AND e.incident_id<>q.incident_id AND i.is_historical
          AND e.source_kind=q.source_kind
          AND ((e.source_kind='SCENE_TILE' AND EXISTS (
             SELECT FROM images f JOIN capture_sessions s ON s.id=f.session_id
             WHERE f.id=e.image_id AND s.incident_id=e.incident_id AND NOT f.excluded))
           OR (e.source_kind='BUILDING_CROP' AND EXISTS (
             SELECT FROM buildings b WHERE b.id=e.building_id AND b.incident_id=e.incident_id)))
      )
      SELECT incident_id,1-min(distance) AS similarity FROM neighbors
       WHERE distance BETWEEN 0 AND 2 GROUP BY incident_id
       ORDER BY similarity DESC,incident_id LIMIT :size
    """),
        {"id": source, "size": body.limit},
    )
    return [m.Match.model_validate(r) for r in rows.mappings()]
