-- migrate:up
-- MIG-11. Both functions retain invoker rights and the caller's search path.
SET LOCAL lock_timeout = '2s';
SET LOCAL statement_timeout = '30s';

-- Fire all active hazard rules for one incident. Returns the new alert ids.
-- Idempotent: a hazard/asset pair already covered by a live alert of the same
-- rule does not open a second alert.
CREATE OR REPLACE FUNCTION evaluate_hazard_rules(p_incident uuid)
RETURNS SETOF uuid LANGUAGE plpgsql SECURITY INVOKER AS $$
DECLARE
  r        hazard_rules%ROWTYPE;
  h        hazards%ROWTYPE;
  v_zone   geometry;
  v_alert  uuid;
  v_street text;
  v_partners uuid[];
  v_new boolean;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended(p_incident::text,511));
  FOR r IN SELECT * FROM hazard_rules WHERE is_active ORDER BY id LOOP
    FOR h IN
      SELECT * FROM hazards
      WHERE incident_id = p_incident
        AND hazard_type = r.primary_hazard_type
        AND status IN ('SUSPECTED', 'CONFIRMED')
        AND (expires_at IS NULL OR expires_at > now())
        AND (origin <> 'AI_DETECTED' OR status = 'CONFIRMED')
      ORDER BY observed_at,id
    LOOP
      -- Skip if this hazard already feeds a live alert of this rule.
      CONTINUE WHEN EXISTS (
        SELECT 1 FROM compound_alert_sources s
        JOIN compound_alerts a ON a.id = s.alert_id
        WHERE s.hazard_id = h.id AND a.rule_id = r.id AND a.status IN ('ACTIVE', 'ACKNOWLEDGED'));

      v_alert := NULL;
      v_partners := NULL;
      v_zone := NULL;
      v_new := false;

      IF r.secondary_kind = 'ASSET' THEN
        SELECT array_agg(a.id),
               ST_Multi(ST_Buffer(ST_Union(h.geom,ST_Union(a.geom))::geography,
                                  r.danger_buffer_m)::geometry)
          INTO v_partners,v_zone
          FROM infrastructure_assets a
         WHERE a.incident_id=p_incident AND a.asset_type::text=ANY(r.secondary_types)
           AND a.power_state<>'DE_ENERGIZED'
           AND ST_DWithin(h.geom::geography,a.geom::geography,r.max_distance_m);
      ELSIF r.secondary_kind = 'HAZARD' THEN
        SELECT array_agg(o.id),
               ST_Multi(ST_Buffer(ST_Union(h.geom,ST_Union(o.geom))::geography,
                                  r.danger_buffer_m)::geometry)
          INTO v_partners,v_zone
          FROM hazards o
         WHERE o.incident_id=p_incident AND o.id<>h.id
           AND o.hazard_type::text=ANY(r.secondary_types)
           AND o.status IN ('SUSPECTED','CONFIRMED')
           AND (o.expires_at IS NULL OR o.expires_at>now())
           AND (o.origin<>'AI_DETECTED' OR o.status='CONFIRMED')
           AND ST_DWithin(h.geom::geography,o.geom::geography,r.max_distance_m);
      ELSIF r.secondary_kind='ROAD' AND EXISTS (
          SELECT FROM road_segments s WHERE s.incident_id=p_incident
            AND ST_DWithin(h.geom::geography,s.geom::geography,r.max_distance_m)) THEN
        v_zone:=ST_Multi(ST_Buffer(h.geom::geography,r.danger_buffer_m)::geometry);
      END IF;
      CONTINUE WHEN v_zone IS NULL;

      -- Merge only when a live alert shares both a partner and an overlapping zone.
      SELECT a.id INTO v_alert FROM compound_alerts a
       WHERE a.incident_id=p_incident AND a.rule_id=r.id
         AND a.status IN ('ACTIVE','ACKNOWLEDGED') AND ST_Intersects(a.danger_zone,v_zone)
         AND EXISTS (
           SELECT FROM compound_alert_sources src WHERE src.alert_id=a.id
             AND ((r.secondary_kind='ASSET' AND src.asset_id=ANY(v_partners))
               OR (r.secondary_kind='HAZARD' AND src.hazard_id=ANY(v_partners))))
       ORDER BY a.triggered_at,a.id LIMIT 1;
      IF v_alert IS NULL THEN
        INSERT INTO compound_alerts(incident_id,rule_id,title,danger_zone,severity)
        VALUES (p_incident,r.id,r.name,v_zone,r.resulting_severity)
        RETURNING id INTO v_alert;
        v_new:=true;
      ELSE
        UPDATE compound_alerts SET danger_zone=ST_Multi(ST_Union(danger_zone,v_zone))
         WHERE id=v_alert RETURNING danger_zone INTO v_zone;
      END IF;
      INSERT INTO compound_alert_sources(alert_id,hazard_id) VALUES (v_alert,h.id);
      IF r.secondary_kind='ASSET' THEN
        INSERT INTO compound_alert_sources(alert_id,asset_id)
        SELECT v_alert,unnest(v_partners) ON CONFLICT DO NOTHING;
      ELSIF r.secondary_kind='HAZARD' THEN
        INSERT INTO compound_alert_sources(alert_id,hazard_id)
        SELECT v_alert,unnest(v_partners) ON CONFLICT DO NOTHING;
      END IF;

      -- Name the street in the title/warning when one is inside the zone.
      SELECT s.name INTO v_street FROM road_segments s
      WHERE s.incident_id = p_incident AND s.name IS NOT NULL AND ST_Intersects(s.geom, v_zone)
      LIMIT 1;
      UPDATE compound_alerts
         SET title = r.name || COALESCE(' – ' || v_street, '')
       WHERE id = v_alert;

      IF r.closes_roads THEN
        -- 1. close every road segment that crosses the danger zone
        INSERT INTO alert_closed_segments (alert_id, segment_id, prev_condition, prev_cost, prev_reverse_cost)
        SELECT v_alert, s.id, coalesce(saved.prev_condition,s.condition),
               coalesce(saved.prev_cost,s.cost), coalesce(saved.prev_reverse_cost,s.reverse_cost)
        FROM road_segments s
        LEFT JOIN LATERAL (
          SELECT c.prev_condition,c.prev_cost,c.prev_reverse_cost
          FROM alert_closed_segments c JOIN compound_alerts a ON a.id=c.alert_id
          WHERE c.segment_id=s.id AND a.status IN ('ACTIVE','ACKNOWLEDGED')
          ORDER BY c.closed_at,c.alert_id LIMIT 1
        ) saved ON true
        WHERE s.incident_id = p_incident AND ST_Intersects(s.geom, v_zone)
        ON CONFLICT DO NOTHING;

        UPDATE road_segments s
           SET condition = 'HAZARD_CLOSED', cost = -1, reverse_cost = -1, condition_updated_at = now()
          FROM alert_closed_segments c
         WHERE c.alert_id = v_alert AND c.segment_id = s.id;

        -- 2. invalidate active routes that use any closed segment
        UPDATE routes rt
           SET status = 'INVALIDATED', invalidated_by_alert_id = v_alert
         WHERE rt.status = 'ACTIVE'
           AND rt.incident_id = p_incident
           AND EXISTS (SELECT 1 FROM route_segments rs
                       JOIN alert_closed_segments c ON c.segment_id = rs.segment_id AND c.alert_id = v_alert
                       WHERE rs.route_id = rt.id);
      END IF;

      -- 3. warn responders inside the zone and teams whose route was cut
      INSERT INTO notifications (user_id, incident_id, kind, title, body, severity, alert_id, next_delivery_at)
      SELECT DISTINCT u.user_id, p_incident, 'HAZARD_ALERT'::notification_kind,
             r.name, replace(r.warning_template, '{street}', COALESCE(v_street, 'this area')),
             r.resulting_severity, v_alert, now()
      FROM (
        SELECT lp.user_id FROM responder_last_positions lp
        WHERE lp.incident_id=p_incident AND lp.recorded_at>=now()-interval '5 minutes'
          AND ST_DWithin(lp.geom::geography, v_zone::geography, r.danger_buffer_m)
        UNION
        SELECT COALESCE(ma.user_id, tm.user_id)
        FROM routes rt
        JOIN mission_assignments ma ON ma.mission_id = rt.mission_id AND ma.released_at IS NULL AND ma.response<>'DECLINED'
        LEFT JOIN team_members tm   ON tm.team_id = ma.team_id AND tm.left_at IS NULL
        WHERE rt.invalidated_by_alert_id = v_alert
      ) u
      JOIN users recipient ON recipient.id=u.user_id
      JOIN incident_agencies ia ON ia.agency_id=recipient.agency_id AND ia.incident_id=p_incident
      WHERE recipient.status='ACTIVE' AND recipient.deleted_at IS NULL AND ia.status='ACTIVE'
        AND recipient.role_code='FIELD_RESPONDER'
      ON CONFLICT DO NOTHING;

      IF v_new THEN RETURN NEXT v_alert; END IF;
    END LOOP;
  END LOOP;
END $$;

-- Resolve (or dismiss) an alert and re-open the roads it closed, unless another
-- live alert still covers the same segment.
CREATE OR REPLACE FUNCTION resolve_compound_alert(
  p_alert uuid, p_user uuid, p_note text DEFAULT NULL, p_false_alarm boolean DEFAULT false)
RETURNS integer LANGUAGE plpgsql SECURITY INVOKER AS $$
DECLARE
  v_reopened integer;
  v_incident uuid;
BEGIN
  SELECT incident_id INTO v_incident FROM compound_alerts WHERE id=p_alert;
  PERFORM pg_advisory_xact_lock(hashtextextended(v_incident::text,511));
  UPDATE compound_alerts
     SET status = CASE WHEN p_false_alarm THEN 'FALSE_ALARM'::alert_status ELSE 'RESOLVED'::alert_status END,
         resolved_by = p_user, resolved_at = now(), resolution_note = p_note
   WHERE id = p_alert AND status IN ('ACTIVE', 'ACKNOWLEDGED');
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Alert % is not active', p_alert;
  END IF;

  UPDATE road_segments s
     SET condition = c.prev_condition, cost = c.prev_cost, reverse_cost = c.prev_reverse_cost,
         condition_updated_at = now()
    FROM alert_closed_segments c
   WHERE c.alert_id = p_alert AND c.segment_id = s.id
     AND NOT EXISTS (SELECT 1 FROM alert_closed_segments c2
                     JOIN compound_alerts a2 ON a2.id = c2.alert_id
                     WHERE c2.segment_id = s.id AND c2.alert_id <> p_alert
                       AND a2.status IN ('ACTIVE', 'ACKNOWLEDGED'));
  GET DIAGNOSTICS v_reopened = ROW_COUNT;
  RETURN v_reopened;
END $$;

-- migrate:down
-- Forward only.
