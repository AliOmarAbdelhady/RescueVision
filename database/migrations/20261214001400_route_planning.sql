-- migrate:up
-- MIG-23. SQL-taking pgRouting entry points are never citizen or read-only APIs.
SET LOCAL lock_timeout = '2s';
SET LOCAL statement_timeout = '30s';

DO $$
DECLARE f regprocedure;
BEGIN
  FOR f IN
    SELECT p.oid::regprocedure FROM pg_proc p
    JOIN pg_depend d ON d.objid=p.oid AND d.classid='pg_proc'::regclass AND d.deptype='e'
    JOIN pg_extension e ON e.oid=d.refobjid AND e.extname='pgrouting'
    WHERE p.prokind='f' AND 'text'::regtype=ANY(p.proargtypes)
  LOOP
    EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC,rescuevision_citizen,rescuevision_readonly',f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO rescuevision_app,rescuevision_worker',f);
  END LOOP;
END $$;

CREATE FUNCTION app.plan_routes(p_incident uuid,p_start bigint,p_end bigint,
                                p_vehicle uuid,p_algorithm public.route_algorithm)
RETURNS TABLE (route_rank integer,step integer,node_id bigint,segment_id bigint,travel_s float8)
LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE depth integer; edges text; astar_edges text; primary_path bigint[];
        search_area geometry; local_edges text; upper_bound float8;
BEGIN
  IF NOT app.has_permission('route.plan') OR NOT EXISTS (
    SELECT FROM public.incidents i JOIN public.incident_agencies a ON a.incident_id=i.id
    WHERE i.id=p_incident AND NOT i.is_historical AND i.status<>'CLOSED'
      AND a.status='ACTIVE' AND a.agency_id=app.current_agency_id()
  ) THEN RETURN; END IF;
  SELECT coalesce(v.max_water_depth_cm,0) INTO depth FROM public.vehicles v
    WHERE v.id=p_vehicle AND v.agency_id=app.current_agency_id() AND v.status<>'OUT_OF_SERVICE';
  IF NOT FOUND OR p_start=p_end THEN RETURN; END IF;
  edges:=format($edge$
    SELECT id,source,target,
      CASE WHEN condition='FLOODED' THEN base_travel_s::float8 ELSE cost END AS cost,
      CASE WHEN oneway THEN -1 WHEN condition='FLOODED' THEN base_travel_s::float8
           ELSE reverse_cost END AS reverse_cost,geom
    FROM public.road_segments
    WHERE incident_id=%L AND condition NOT IN ('BLOCKED','HAZARD_CLOSED')
      AND (condition<>'FLOODED' OR water_depth_cm IS NOT NULL)
      AND coalesce(water_depth_cm,0)<=%L
  $edge$,p_incident,depth);

  -- An envelope is a performance hint only. A short trip can still have a
  -- fast detour far away. Find an upper bound from three local paths, then
  -- prove that no path at or below it can use a missing edge. The prefix up
  -- to the first missing edge uses only local edges, so its endpoint must
  -- be reachable within the bound (pgRouting ignores negative costs).
  SELECT ST_Expand(ST_Envelope(ST_Collect(a.geom,b.geom)),
                   greatest(0.001,1.25*ST_Distance(a.geom,b.geom)))
    INTO search_area FROM public.road_nodes a,public.road_nodes b
    WHERE a.incident_id=p_incident AND b.incident_id=p_incident
      AND a.id=p_start AND b.id=p_end;
  IF search_area IS NULL THEN RETURN; END IF;
  local_edges:=edges||format(' AND geom && %L::geometry',search_area);
  SELECT max(k.agg_cost) INTO upper_bound
  FROM public.pgr_ksp(local_edges,p_start,p_end,3,directed=>true) k
  WHERE k.edge=-1 HAVING count(*)=3;
  IF upper_bound IS NOT NULL AND NOT EXISTS (
    WITH reachable AS MATERIALIZED (
      SELECT d.node FROM public.pgr_drivingdistance(
        local_edges,p_start,upper_bound,directed=>true
      ) d
    )
    SELECT FROM public.road_segments s
    WHERE s.incident_id=p_incident AND NOT (s.geom && search_area)
      AND (s.source IN (SELECT node FROM reachable)
           OR s.target IN (SELECT node FROM reachable))
  ) THEN
    edges:=local_edges;
  END IF;

  astar_edges:='SELECT id,source,target,cost,reverse_cost,
      ST_X(ST_StartPoint(geom)) AS x1, ST_Y(ST_StartPoint(geom)) AS y1,
      ST_X(ST_EndPoint(geom)) AS x2, ST_Y(ST_EndPoint(geom)) AS y2 FROM ('||edges||') a';
  edges:='SELECT id,source,target,cost,reverse_cost FROM ('||edges||') e';
  -- A zero heuristic never overestimates travel seconds from degree coordinates.
  IF p_algorithm='ASTAR' THEN
    SELECT array_agg(d.edge ORDER BY d.path_seq) INTO primary_path
    FROM public.pgr_astar(astar_edges,p_start,p_end,directed=>true,heuristic=>0) d WHERE d.edge<>-1;
  ELSE
    SELECT array_agg(d.edge ORDER BY d.path_seq) INTO primary_path
    FROM public.pgr_dijkstra(edges,p_start,p_end,directed=>true) d WHERE d.edge<>-1;
  END IF;
  IF primary_path IS NULL OR cardinality(primary_path)>5000 THEN RETURN; END IF;

  -- KSP orders alternatives by cost. Keep the requested algorithm's tie-break for rank one.
  RETURN QUERY
  WITH candidates AS MATERIALIZED (
     SELECT k.path_id,array_agg(k.edge ORDER BY k.path_seq) AS ids
     FROM public.pgr_ksp(edges,p_start,p_end,3,directed=>true) k
     WHERE k.edge<>-1 GROUP BY k.path_id HAVING count(*)<=5000
  ), paths AS (
     SELECT 0 AS priority,primary_path AS ids
     UNION ALL
     (SELECT c.path_id,c.ids FROM candidates c WHERE c.ids<>primary_path
      ORDER BY c.path_id LIMIT 2)
  ), steps AS (
     SELECT dense_rank() OVER (ORDER BY p.priority)::integer AS rank_no,
            u.ord::integer AS ordinal,s.*
     FROM paths p CROSS JOIN LATERAL unnest(p.ids) WITH ORDINALITY u(id,ord)
     JOIN public.road_segments s ON s.id=u.id AND s.incident_id=p_incident
  ), oriented AS (
     SELECT s.*,lag(s.source) OVER w AS prev_src,lag(s.target) OVER w AS prev_dst
     FROM steps s WINDOW w AS (PARTITION BY s.rank_no ORDER BY s.ordinal)
  )
  SELECT o.rank_no,o.ordinal,
         CASE WHEN o.ordinal=1 THEN p_start WHEN o.source IN (o.prev_src,o.prev_dst)
              THEN o.source ELSE o.target END,
         o.id,CASE WHEN o.condition='FLOODED' THEN o.base_travel_s::float8
              WHEN (o.ordinal=1 AND o.source=p_start) OR o.source IN (o.prev_src,o.prev_dst)
              THEN o.cost ELSE o.reverse_cost END
  FROM oriented o ORDER BY o.rank_no,o.ordinal;
END $$;
REVOKE EXECUTE ON FUNCTION app.plan_routes(uuid,bigint,bigint,uuid,public.route_algorithm) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.plan_routes(uuid,bigint,bigint,uuid,public.route_algorithm) TO rescuevision_app;

-- migrate:down
-- Forward only.
