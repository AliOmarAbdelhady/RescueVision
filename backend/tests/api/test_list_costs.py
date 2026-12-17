"""B9. A full page uses the same SQL budget as one row, including sign-in checks."""

from uuid import UUID

import httpx
from rescuevision_api.main import Replacements
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncEngine

from tests.fixtures.citizens import PHONE, REQUESTS, Messages, channel, citizen
from tests.fixtures.database import IsolatedDatabase
from tests.fixtures.detections import sample
from tests.fixtures.factories import Factory
from tests.fixtures.queries import count_queries
from tests.fixtures.staff import signed_in

VIEW = {"bbox": "31.230,30.040,31.240,30.050"}


async def _page(client: httpx.AsyncClient, path: str, params: dict[str, str] | None = None) -> None:
    counts = []
    for size in (1, 25):
        with count_queries() as count:
            result = await client.get(path, params={**(params or {}), "limit": str(size)})
        assert result.status_code == 200, (path, result.text)
        assert len(result.json()["items"]) == size, path
        counts.append(count.total)
    assert 0 < counts[0] == counts[1] <= 6, (path, counts)


async def _network(owner: AsyncEngine, incident: UUID, actor: UUID) -> int:
    async with owner.begin() as conn:
        edges = await conn.scalars(
            text("""
            WITH nodes AS (
              INSERT INTO road_nodes(incident_id,geom)
              SELECT :id,ST_SetSRID(ST_Point(31.231+i*0.0001,30.045),4326)
              FROM generate_series(0,26) i RETURNING id,geom
            )
            INSERT INTO road_segments(incident_id,source,target,geom,length_m,
                                      base_travel_s,cost,reverse_cost)
            SELECT :id,a.id,b.id,ST_MakeLine(a.geom,b.geom),10,2,2,2
            FROM nodes a JOIN nodes b ON b.id=a.id+1 RETURNING id
            """),
            {"id": incident},
        )
        edge = int(min(edges))
        await conn.execute(
            text("""
            INSERT INTO road_condition_observations(segment_id,condition,reported_by)
            SELECT :edge,'CLEAR',:actor FROM generate_series(1,26)
            """),
            {"edge": edge, "actor": actor},
        )
        await conn.execute(
            text("""
            INSERT INTO routes(incident_id,requested_by,vehicle_type,origin,destination,
                               geom,length_m,est_travel_s)
            SELECT incident_id,:actor,'AMBULANCE',ST_StartPoint(geom),ST_EndPoint(geom),
                   geom,length_m,base_travel_s FROM road_segments WHERE incident_id=:id
            """),
            {"actor": actor, "id": incident},
        )
    return edge


async def test_network_pages(
    db_client: httpx.AsyncClient, owner: AsyncEngine, factory: Factory
) -> None:
    agency = await factory.agency()
    incident = await factory.incident(lead_agency_id=agency)
    actor = await signed_in(db_client, factory, agency_id=agency, role="COMMANDER")
    db_client.headers.update(actor.headers)
    edge = await _network(owner, incident, actor.user_id)
    root = f"/api/v1/incidents/{incident}"
    await _page(db_client, root + "/roads", VIEW)
    await _page(db_client, root + f"/roads/{edge}/observations")
    await _page(db_client, root + "/routes")


async def test_hazard_pages(
    db_client: httpx.AsyncClient, owner: AsyncEngine, factory: Factory
) -> None:
    agency = await factory.agency()
    incident = await factory.incident(lead_agency_id=agency)
    actor = await signed_in(db_client, factory, agency_id=agency, role="ANALYST")
    db_client.headers.update(actor.headers)
    async with owner.begin() as conn:
        await conn.execute(
            text("""
            WITH assets AS (
              INSERT INTO infrastructure_assets(incident_id,asset_type,geom)
              SELECT :id,'POWER_LINE',ST_SetSRID(ST_Point(31.235,30.045),4326)
              FROM generate_series(1,26) RETURNING geom
            )
            INSERT INTO hazards(incident_id,hazard_type,geom,severity,origin,reported_by)
            SELECT :id,'FLOOD_WATER',geom,4,'RESPONDER_REPORTED',:actor FROM assets
            """),
            {"id": incident, "actor": actor.user_id},
        )
        await conn.execute(
            text("""
            WITH rules AS (
              INSERT INTO hazard_rules(code,name,description,primary_hazard_type,secondary_kind,
                    secondary_types,max_distance_m,danger_buffer_m,resulting_severity,warning_template)
              SELECT 'BUDGET_'||i,'Flood','Proximity','FLOOD_WATER','ASSET',
                     ARRAY['POWER_LINE'],12,10,4,'Warning' FROM generate_series(1,26) i
              RETURNING id
            )
            INSERT INTO compound_alerts(incident_id,rule_id,title,danger_zone,severity)
            SELECT :id,id,'Flood',ST_Multi(ST_MakeEnvelope(31.231,30.041,31.233,30.042,4326)),4
            FROM rules
            """),
            {"id": incident},
        )
    root = f"/api/v1/incidents/{incident}"
    await _page(db_client, root + "/hazards", VIEW)
    await _page(db_client, root + "/infrastructure-assets", VIEW)
    await _page(db_client, "/api/v1/alerts/active")
    await _page(db_client, root + "/alerts")
    await _page(db_client, "/api/v1/hazard-rules")


async def test_imagery_and_reporting_pages(
    db_client: httpx.AsyncClient, owner: AsyncEngine, factory: Factory
) -> None:
    agency = await factory.agency()
    incident = await factory.incident(lead_agency_id=agency)
    actor = await signed_in(db_client, factory, agency_id=agency, role="ANALYST")
    db_client.headers.update(actor.headers)
    async with owner.begin() as conn:
        capture = await conn.scalar(
            text("""
            WITH captures AS (
              INSERT INTO capture_sessions(incident_id,source_type,phase)
              SELECT :incident,'DRONE','POST_EVENT' FROM generate_series(1,26) RETURNING id
            ), products AS (
              INSERT INTO raster_products(session_id,product_type,storage_key,resolution_m,bounds)
              SELECT id,'ORTHOMOSAIC','products/'||id,0.04,
                     ST_MakeEnvelope(31.231,30.041,31.239,30.049,4326) FROM captures
            )
            SELECT id FROM captures LIMIT 1
            """),
            {"incident": incident},
        )
        await conn.execute(
            text("""
            INSERT INTO images(session_id,storage_key,sha256,width_px,height_px)
            SELECT :capture,'images/'||i,lpad(to_hex(i),64,'0'),1024,768
            FROM generate_series(1,26) i
            """),
            {"capture": capture},
        )
        await conn.execute(
            text("""
            WITH models AS (
              INSERT INTO ai_models(name,version,task,architecture)
              SELECT 'budget-'||i,'v1','DAMAGE_CLASSIFICATION','Fixture'
              FROM generate_series(1,26) i
            ), jobs AS (
              INSERT INTO processing_jobs(incident_id,requested_by,job_type,status,
                                          finished_at,progress_pct)
              SELECT :incident,:actor,'ANALYZE','SUCCEEDED',now(),100 FROM generate_series(1,26)
            )
            INSERT INTO reports(incident_id,report_type,title,generated_by)
            SELECT :incident,'SITUATION_REPORT','Report '||i,:actor FROM generate_series(1,26) i
            """),
            {"incident": incident, "actor": actor.user_id},
        )
    root = f"/api/v1/incidents/{incident}"
    await _page(db_client, root + "/capture-sessions")
    await _page(db_client, root + f"/capture-sessions/{capture}/images")
    await _page(db_client, root + "/jobs")
    await _page(db_client, root + "/rasters")
    await _page(db_client, root + "/reports")
    async with owner.begin() as conn:
        await conn.execute(
            text("""
            WITH published AS (
              INSERT INTO reports(incident_id,report_type,title,generated_by,status,
                                  approved_by,approved_at)
              SELECT :incident,'SITUATION_REPORT','Shared '||i,:actor,'PUBLISHED',:actor,now()
              FROM generate_series(1,26) i RETURNING id
            )
            INSERT INTO report_shares(report_id,agency_id,shared_by)
            SELECT id,:agency,:actor FROM published
            """),
            {"incident": incident, "actor": actor.user_id, "agency": agency},
        )
    await _page(db_client, "/api/v1/reports/shared")
    await _page(db_client, "/api/v1/ai-models")


async def test_assessment_and_cost_pages(
    db_client: httpx.AsyncClient, owner: AsyncEngine, factory: Factory
) -> None:
    agency = await factory.agency()
    incident = await factory.incident(lead_agency_id=agency)
    actor = await signed_in(db_client, factory, agency_id=agency, role="ANALYST")
    db_client.headers.update(actor.headers)
    async with owner.begin() as conn:
        building = await conn.scalar(
            text("""
            INSERT INTO buildings(incident_id,footprint,source)
            SELECT :incident,ST_Translate(ST_MakeEnvelope(31.231,30.041,31.2311,30.0411,4326),
                                          i*0.0002,0),'MANUAL'
            FROM generate_series(1,26) i RETURNING id
            """),
            {"incident": incident},
        )
        await conn.execute(
            text("""
            WITH profiles AS (
              INSERT INTO cost_profiles(name,region,currency,source,valid_from)
              SELECT 'Fixture '||i,'Cairo','EGP','Fixture',current_date FROM generate_series(1,26) i
              RETURNING id
            ), reviews AS (
              INSERT INTO building_assessments(building_id,assessed_by,method,damage_grade,
                    review_status,reviewed_at,reviewed_by,is_current)
              SELECT :building,:actor,'FIELD_INSPECTION','MAJOR','CONFIRMED',now(),:actor,i=1
              FROM generate_series(1,26) i RETURNING id
            )
            INSERT INTO cost_estimates(building_id,assessment_id,cost_profile_id,floor_area_m2,
                    repair_ratio_low,repair_ratio_high,cost_low,cost_high,currency)
            SELECT :building,id,(SELECT id FROM profiles LIMIT 1),100,0.2,0.6,1000,3000,'EGP'
            FROM reviews
            """),
            {"building": building, "actor": actor.user_id},
        )
    root = f"/api/v1/incidents/{incident}/buildings"
    await _page(db_client, root)
    await _page(db_client, root + f"/{building}/assessments")
    await _page(db_client, root + f"/{building}/cost-estimates")
    await _page(db_client, "/api/v1/cost-profiles")


async def test_detection_pages(
    db_client: httpx.AsyncClient, owner: AsyncEngine, factory: Factory
) -> None:
    agency = await factory.agency()
    incident = await factory.incident(lead_agency_id=agency)
    actor = await signed_in(db_client, factory, agency_id=agency, role="ANALYST")
    db_client.headers.update(actor.headers)
    track, detection = await sample(owner, incident)
    async with owner.begin() as conn:
        await conn.execute(
            text("""
            WITH tracks AS (
              INSERT INTO person_tracks(incident_id,inference_run_id,tracker_local_id,
                    first_seen_at,last_seen_at,last_position,last_position_error_m,detection_count)
              SELECT incident_id,inference_run_id,i,first_seen_at,last_seen_at,last_position,4,1
              FROM person_tracks,generate_series(2,26) i WHERE id=:track RETURNING id
            )
            INSERT INTO person_detections(incident_id,inference_run_id,image_id,track_id,
                   bbox_x,bbox_y,bbox_w,bbox_h,confidence,visibility,location,
                   location_error_m,detected_at)
            SELECT d.incident_id,d.inference_run_id,d.image_id,t.id,2,3,14,22,0.78,'PARTIAL',
                   d.location,4,d.detected_at
            FROM tracks t,person_detections d WHERE d.id=:detection
            """),
            {"track": track, "detection": detection},
        )
    root = f"/api/v1/incidents/{incident}"
    await _page(db_client, root + "/detections")
    await _page(db_client, root + "/tracks")


async def test_case_pages(
    db_client: httpx.AsyncClient, owner: AsyncEngine, factory: Factory
) -> None:
    agency = await factory.agency()
    incident = await factory.incident(lead_agency_id=agency)
    commander = await signed_in(db_client, factory, agency_id=agency, role="COMMANDER")
    actor = await signed_in(db_client, factory, agency_id=agency, role="FIELD_RESPONDER")
    mission = await factory.mission(incident_id=incident, agency_id=agency, user_id=actor.user_id)
    async with owner.begin() as conn:
        await conn.execute(
            text("UPDATE missions SET status='ASSIGNED' WHERE id=:id"), {"id": mission}
        )
        case = await conn.scalar(
            text("""
            WITH facilities_added AS (
              INSERT INTO facilities(name,facility_type,geom)
              SELECT 'Clinic '||i,'HOSPITAL',ST_SetSRID(ST_Point(31.235,30.045),4326)
              FROM generate_series(1,26) i
            )
            INSERT INTO assistance_cases(incident_id,code,source,reported_by,assigned_mission_id,
                  location,status)
            SELECT :id,'CASE-'||i,'RESPONDER_REPORT',:actor,:mission,
                   ST_SetSRID(ST_Point(31.235,30.045),4326),'ASSIGNED'
            FROM generate_series(1,26) i RETURNING id
            """),
            {"id": incident, "actor": actor.user_id, "mission": mission},
        )
        await conn.execute(
            text("""
            INSERT INTO case_events(case_id,event_type,actor_id)
            SELECT :case,'NOTE',:actor FROM generate_series(1,26)
            """),
            {"case": case, "actor": actor.user_id},
        )
    db_client.headers.update(commander.headers)
    root = f"/api/v1/incidents/{incident}/cases"
    await _page(db_client, root)
    await _page(db_client, root + f"/{case}/events")
    db_client.headers.update(actor.headers)
    await _page(db_client, "/api/v1/me/cases")
    await _page(db_client, "/api/v1/facilities")


async def test_request_pages(
    db_client: httpx.AsyncClient,
    owner: AsyncEngine,
    factory: Factory,
    database: IsolatedDatabase,
    fakes: Replacements,
) -> None:
    agency = await factory.agency()
    incident = await factory.incident(lead_agency_id=agency)
    commander = await signed_in(db_client, factory, agency_id=agency, role="COMMANDER")
    db_client.headers.update(commander.headers)
    sms = Messages()
    async with channel(database, fakes, sms) as client:
        client.headers.update(await citizen(client, owner, sms))
        async with owner.begin() as conn:
            await conn.execute(
                text("""
                INSERT INTO citizen_requests(incident_id,citizen_id,request_type,location)
                SELECT :id,c.id,'TRAPPED',ST_SetSRID(ST_Point(31.235,30.045),4326)
                FROM citizens c,generate_series(1,26) WHERE c.phone=:phone
                """),
                {"id": incident, "phone": PHONE},
            )
        await _page(client, REQUESTS)
    await _page(db_client, f"/api/v1/incidents/{incident}/citizen-requests")
