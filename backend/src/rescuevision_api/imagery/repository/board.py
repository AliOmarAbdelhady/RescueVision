"""Everything one person may see on the incident map. RLS decides which rows exist."""

from uuid import UUID

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

MAX_FEATURES = 5000


async def board(session: AsyncSession, incident: UUID) -> str | None:
    """One GeoJSON document, or None when the incident has too much to draw at once."""
    result: str | None = await session.scalar(
        text("""
      WITH features AS (
        SELECT 'area' AS layer,i.id::text,i.area AS geom,
               jsonb_build_object('category',i.disaster_type,'name',i.name,'status',i.status,
                                  'severity',i.severity) AS props
          FROM incidents i WHERE i.id=:id
        UNION ALL SELECT 'building',b.id::text,b.footprint,
               jsonb_build_object('category',coalesce(a.damage_grade,'UNCLASSIFIED'),
                 'name',b.address,'status',a.review_status,'use',b.occupancy,
                 'height_m',coalesce(b.height_m,b.floors*3))
          FROM buildings b
          LEFT JOIN building_assessments a ON a.building_id=b.id AND a.is_current
          WHERE b.incident_id=:id
        UNION ALL SELECT 'road',id::text,geom,
               jsonb_build_object('category',condition,'name',name,'depth_cm',water_depth_cm)
          FROM road_segments WHERE incident_id=:id AND condition NOT IN ('CLEAR','UNKNOWN')
        UNION ALL SELECT 'hazard',id::text,geom,
               jsonb_build_object('category',hazard_type,'status',status,'severity',severity)
          FROM hazards WHERE incident_id=:id AND status IN ('SUSPECTED','CONFIRMED')
        UNION ALL SELECT 'asset',id::text,geom,
               jsonb_build_object('category',asset_type,'name',operator,'status',power_state)
          FROM infrastructure_assets WHERE incident_id=:id
        UNION ALL SELECT 'alert',a.id::text,a.danger_zone,
               jsonb_build_object('category',r.code,'name',a.title,'status',a.status,
                                  'severity',a.severity)
          FROM compound_alerts a JOIN hazard_rules r ON r.id=a.rule_id
          WHERE a.incident_id=:id AND a.status IN ('ACTIVE','ACKNOWLEDGED')
        UNION ALL SELECT 'zone',id::text,geom,
               jsonb_build_object('category',zone_type,'name',name)
          FROM zones WHERE incident_id=:id
        UNION ALL SELECT 'facility',f.id::text,f.geom,
               jsonb_build_object('category',f.facility_type,'name',f.name,
                 'capacity',f.capacity_total,'available',f.capacity_available)
          FROM facilities f JOIN incidents i ON i.id=:id AND ST_Covers(i.area,f.geom)
        UNION ALL SELECT 'case',id::text,location,
               jsonb_build_object('category',triage,'name',code,'status',status,
                                  'people',people_count)
          FROM assistance_cases WHERE incident_id=:id AND closed_at IS NULL
        UNION ALL SELECT 'mission',m.id::text,ST_PointOnSurface(m.target_geom),
               jsonb_build_object('category',m.mission_type,'name',m.title,'status',m.status,
                                  'severity',5-m.priority,'agency',a.agency_type)
          FROM missions m JOIN agencies a ON a.id=m.agency_id
          WHERE m.incident_id=:id AND m.target_geom IS NOT NULL
            AND m.status NOT IN ('COMPLETED','CANCELLED')
        UNION ALL SELECT 'route',r.id::text,r.geom,
               jsonb_build_object('category',r.vehicle_type,'name',m.title,'status',r.status,
                                  'agency',a.agency_type,'mission_id',m.id)
          FROM routes r JOIN missions m ON m.id=r.mission_id JOIN agencies a ON a.id=m.agency_id
          WHERE r.incident_id=:id AND r.status='ACTIVE'
            AND m.status NOT IN ('COMPLETED','CANCELLED')
        UNION ALL SELECT 'sos',id::text,location,
               jsonb_build_object('category','SOS','status',status)
          FROM sos_alerts WHERE incident_id=:id AND status<>'RESOLVED'
      ), selected AS MATERIALIZED (SELECT * FROM features LIMIT :cap+1)
      SELECT CASE WHEN count(*)<=:cap AND coalesce(sum(ST_NPoints(geom)),0)<=100000
        THEN jsonb_build_object('type','FeatureCollection','features',
          coalesce(jsonb_agg(jsonb_build_object('type','Feature','id',id,
            'geometry',ST_AsGeoJSON(geom,7)::jsonb,
            'properties',props||jsonb_build_object('layer',layer))),'[]'))::text END
      FROM selected
    """),
        {"id": incident, "cap": MAX_FEATURES},
    )
    return result
