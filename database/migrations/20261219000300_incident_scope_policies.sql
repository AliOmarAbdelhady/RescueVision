-- migrate:up
-- Individual incident access, part 3 of 4 (docs/ingest-plan/07-database.md, I3; OD-43).
--
-- The helpers answer for the signed-in user only. Each table keeps its existing
-- policies and gains RESTRICTIVE guards, which can only take rows away:
--   scope_read   : what this person may see, once the switch is on;
--   scope_insert, scope_update, scope_delete : only in an incident the agency
--     works in now, never a historical one (OD-43, at once); with the switch on
--     also never a closed one, and only for people with access.
-- Before the switch is on the read guards change nothing.
SET LOCAL lock_timeout = '2s';
SET LOCAL statement_timeout = '60s';

------------------------------------------------------------------------------
-- Incident sets. Letters refer to the predicates of 07.
------------------------------------------------------------------------------
-- V: may see the incident at all.
CREATE OR REPLACE FUNCTION app.visible_incident_ids() RETURNS uuid[]
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = platform, public, pg_temp AS $$
  SELECT platform.visible_incidents(app.current_user_id());
$$;

-- R: may read its operational content (commanders and analysts).
CREATE FUNCTION app.operational_incident_ids() RETURNS uuid[]
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = platform, public, pg_temp AS $$
  SELECT CASE WHEN NOT app.scope_enforced() OR app.current_role_code() IN ('COMMANDER', 'ANALYST')
              THEN app.visible_incident_ids() ELSE '{}'::uuid[] END;
$$;

-- V for a field responder, who sees only their own tasks inside it.
CREATE FUNCTION app.field_incident_ids() RETURNS uuid[]
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = platform, public, pg_temp AS $$
  SELECT CASE WHEN app.scope_enforced() AND app.current_role_code() = 'FIELD_RESPONDER'
              THEN app.visible_incident_ids() ELSE '{}'::uuid[] END;
$$;

-- OD-43 (a), and W once enforced: the agency works in it now and it is not a
-- historical reference; with individual access also visible and not closed.
CREATE FUNCTION app.active_incident_ids() RETURNS uuid[]
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = platform, public, pg_temp AS $$
  SELECT coalesce(array_agg(i.id), '{}'::uuid[])
    FROM incident_agencies ia JOIN incidents i ON i.id = ia.incident_id AND NOT i.is_historical
   WHERE ia.agency_id = app.current_agency_id() AND ia.status = 'ACTIVE'
     AND (NOT app.scope_enforced()
          OR (i.status <> 'CLOSED' AND i.id = ANY (app.visible_incident_ids())));
$$;

-- OD-43 (b): neither released nor declined, and only in a visible incident.
CREATE OR REPLACE FUNCTION app.my_mission_ids() RETURNS uuid[]
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = platform, public, pg_temp AS $$
  SELECT platform.missions_of(app.current_user_id());
$$;

-- The ground a responder's missions cover. Objects on it are part of the task.
CREATE FUNCTION app.my_task_area() RETURNS geometry
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = platform, public, pg_temp AS $$
  SELECT ST_UnaryUnion(ST_Collect(g)) FROM (
    SELECT m.target_geom AS g FROM missions m WHERE m.id = ANY (app.my_mission_ids())
    UNION ALL
    SELECT z.geom FROM missions m JOIN zones z ON z.id = m.target_zone_id
     WHERE m.id = ANY (app.my_mission_ids())) s
   WHERE g IS NOT NULL;
$$;

-- "Nearby" alerts: the person was warned, their fresh position is inside the
-- rule's danger distance (the engine's own test), or it touches their task.
CREATE FUNCTION app.my_alert_ids() RETURNS uuid[]
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = platform, public, pg_temp AS $$
  SELECT coalesce(array_agg(a.id), '{}'::uuid[])
    FROM compound_alerts a JOIN hazard_rules r ON r.id = a.rule_id
   WHERE a.incident_id = ANY (app.field_incident_ids())
     AND (EXISTS (SELECT FROM notifications n WHERE n.alert_id = a.id AND n.user_id = app.current_user_id())
          OR EXISTS (SELECT FROM responder_last_positions p
                      WHERE p.user_id = app.current_user_id() AND p.incident_id = a.incident_id
                        AND p.recorded_at >= now() - interval '5 minutes'
                        AND ST_DWithin(p.geom::geography, a.danger_zone::geography, r.danger_buffer_m))
          OR coalesce(ST_Intersects(a.danger_zone, app.my_task_area()), false));
$$;

-- Current members of the teams this person leads: a leader answers their SOS.
CREATE FUNCTION app.my_led_user_ids() RETURNS uuid[]
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = platform, public, pg_temp AS $$
  SELECT coalesce(array_agg(DISTINCT o.user_id), '{}'::uuid[])
    FROM team_members me JOIN team_members o ON o.team_id = me.team_id AND o.left_at IS NULL
   WHERE me.user_id = app.current_user_id() AND me.is_leader AND me.left_at IS NULL;
$$;

CREATE OR REPLACE FUNCTION app.partner_agency_ids() RETURNS uuid[]
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = platform, public, pg_temp AS $$
  SELECT coalesce(array_agg(DISTINCT ia2.agency_id), '{}') || coalesce(app.current_agency_id(), NULL)
    FROM incident_agencies ia1
    JOIN incident_agencies ia2 ON ia2.incident_id = ia1.incident_id AND ia2.status = 'ACTIVE'
   WHERE ia1.agency_id = app.current_agency_id() AND ia1.status = 'ACTIVE'
     AND (NOT app.scope_enforced() OR ia1.incident_id = ANY (app.operational_incident_ids()));
$$;

-- With individual access an invitation shows through platform.my_invitations()
-- only; the incident itself stays hidden until it is accepted.
CREATE OR REPLACE FUNCTION app.invited_incident_ids() RETURNS uuid[]
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = platform, public, pg_temp AS $$
  SELECT coalesce(array_agg(incident_id), '{}') FROM incident_agencies
   WHERE agency_id = app.current_agency_id() AND status = 'INVITED' AND NOT app.scope_enforced();
$$;

CREATE OR REPLACE FUNCTION app.led_incident_ids() RETURNS uuid[]
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = platform, public, pg_temp AS $$
  SELECT coalesce(array_agg(i.id), '{}') FROM incidents i
   WHERE i.lead_agency_id = app.current_agency_id()
     AND (NOT app.scope_enforced() OR i.id = ANY (app.active_incident_ids()));
$$;

CREATE OR REPLACE FUNCTION app.shared_report_ids() RETURNS uuid[]
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = platform, public, pg_temp AS $$
  SELECT coalesce(array_agg(s.report_id), '{}') FROM report_shares s JOIN reports r ON r.id = s.report_id
   WHERE s.agency_id = app.current_agency_id()
     AND (NOT app.scope_enforced() OR r.incident_id = ANY (app.operational_incident_ids()));
$$;

REVOKE EXECUTE ON FUNCTION app.operational_incident_ids(), app.field_incident_ids(),
  app.active_incident_ids(), app.my_task_area(), app.my_alert_ids(), app.my_led_user_ids() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.operational_incident_ids(), app.field_incident_ids(),
  app.active_incident_ids(), app.my_task_area(), app.my_alert_ids(), app.my_led_user_ids()
  TO rescuevision_app;

-- Only the signed-in user's own pairs.
CREATE OR REPLACE VIEW public.v_user_visible_incidents WITH (security_invoker = true) AS
SELECT app.current_user_id() AS user_id, v.incident_id
  FROM unnest((SELECT app.visible_incident_ids())::uuid[]) AS v(incident_id);

------------------------------------------------------------------------------
-- Guards of the tables that carry incident_id. Child tables read through
-- EXISTS on their parent, whose guard applies inside that subquery.
------------------------------------------------------------------------------
DO $$
DECLARE
  r    record;
  ops  constant text := 'incident_id = ANY ((SELECT app.operational_incident_ids())::uuid[])';
  fld  constant text := 'incident_id = ANY ((SELECT app.field_incident_ids())::uuid[])';
  act  constant text := 'incident_id = ANY ((SELECT app.active_incident_ids())::uuid[])';
  me   constant text := '(SELECT app.current_user_id())';
  mine constant text := 'ANY ((SELECT app.my_mission_ids())::uuid[])';
  area constant text := 'ST_Intersects(geom, (SELECT app.my_task_area()))';
BEGIN
  FOR r IN SELECT * FROM (VALUES
    -- table, what a field responder may also read (NULL: nothing)
    ('zones',                 area),
    ('missions',              'id = ' || mine),
    ('capture_sessions',      NULL),
    ('processing_jobs',       NULL),
    ('buildings',             'ST_Intersects(footprint, (SELECT app.my_task_area()))'
                              || ' OR id IN (SELECT c.building_id FROM public.assistance_cases c'
                              || ' WHERE c.assigned_mission_id = ' || mine || ')'),
    ('road_nodes',            NULL),
    ('road_segments',         area || ' OR id IN (SELECT rs.segment_id FROM public.route_segments rs)'),
    ('routes',                'mission_id = ' || mine || ' OR requested_by = ' || me),
    ('person_tracks',         NULL),
    ('person_detections',     NULL),
    ('assistance_cases',      'assigned_mission_id = ' || mine || ' OR reported_by = ' || me),
    ('infrastructure_assets', NULL),
    ('hazards',               'reported_by = ' || me || ' OR ' || area
                              || ' OR id IN (SELECT s.hazard_id FROM public.compound_alert_sources s)'),
    ('compound_alerts',       'id = ANY ((SELECT app.my_alert_ids())::uuid[])'),
    ('sos_alerts',            'user_id = ' || me || ' OR user_id = ANY ((SELECT app.my_led_user_ids())::uuid[])'),
    ('image_embeddings',      NULL)
  ) AS t(tbl, own) LOOP
    EXECUTE format('CREATE POLICY scope_read ON public.%I AS RESTRICTIVE FOR SELECT TO rescuevision_app USING (%s)',
      r.tbl, ops || coalesce(' OR (' || fld || ' AND (' || r.own || '))', ''));
    EXECUTE format('CREATE POLICY scope_insert ON public.%I AS RESTRICTIVE FOR INSERT TO rescuevision_app WITH CHECK (%s)', r.tbl, act);
    EXECUTE format('CREATE POLICY scope_update ON public.%I AS RESTRICTIVE FOR UPDATE TO rescuevision_app USING (%s) WITH CHECK (%s)', r.tbl, act, act);
    EXECUTE format('CREATE POLICY scope_delete ON public.%I AS RESTRICTIVE FOR DELETE TO rescuevision_app USING (%s)', r.tbl, act);
  END LOOP;

  -- Writes to child tables: the parent's incident must be open for work.
  FOR r IN SELECT * FROM (VALUES
    ('mission_assignments',         'missions',         'mission_id'),
    ('images',                      'capture_sessions', 'session_id'),
    ('building_assessments',        'buildings',        'building_id'),
    ('cost_estimates',              'buildings',        'building_id'),
    ('road_condition_observations', 'road_segments',    'segment_id'),
    ('route_segments',              'routes',           'route_id'),
    ('case_events',                 'assistance_cases', 'case_id'),
    ('compound_alert_sources',      'compound_alerts',  'alert_id'),
    ('alert_closed_segments',       'compound_alerts',  'alert_id'),
    ('report_shares',               'reports',          'report_id')
  ) AS t(tbl, parent, fk) LOOP
    EXECUTE format($f$
      CREATE POLICY scope_insert ON public.%1$I AS RESTRICTIVE FOR INSERT TO rescuevision_app
        WITH CHECK (EXISTS (SELECT FROM public.%2$I p WHERE p.id = %1$I.%3$I AND p.%4$s));
      CREATE POLICY scope_update ON public.%1$I AS RESTRICTIVE FOR UPDATE TO rescuevision_app
        USING (EXISTS (SELECT FROM public.%2$I p WHERE p.id = %1$I.%3$I AND p.%4$s))
        WITH CHECK (EXISTS (SELECT FROM public.%2$I p WHERE p.id = %1$I.%3$I AND p.%4$s));
      CREATE POLICY scope_delete ON public.%1$I AS RESTRICTIVE FOR DELETE TO rescuevision_app
        USING (EXISTS (SELECT FROM public.%2$I p WHERE p.id = %1$I.%3$I AND p.%4$s))$f$,
      r.tbl, r.parent, r.fk, act);
  END LOOP;
END $$;

------------------------------------------------------------------------------
-- Tables with their own rule.
------------------------------------------------------------------------------
-- Incidents: V alone; no lead, invitation or historical bypass. Declaring goes
-- through platform.declare_incident(); nobody deletes one. Only a commander of
-- the lead agency edits, and the lead cannot be handed over in passing.
CREATE POLICY scope_read ON public.incidents AS RESTRICTIVE FOR SELECT TO rescuevision_app
  USING (NOT (SELECT app.scope_enforced()) OR id = ANY ((SELECT app.visible_incident_ids())::uuid[]));
CREATE POLICY scope_insert ON public.incidents AS RESTRICTIVE FOR INSERT TO rescuevision_app
  WITH CHECK (NOT (SELECT app.scope_enforced()));
CREATE POLICY scope_update ON public.incidents AS RESTRICTIVE FOR UPDATE TO rescuevision_app
  USING (NOT (SELECT app.scope_enforced())
         OR (id = ANY ((SELECT app.active_incident_ids())::uuid[])
             AND (SELECT app.current_role_code()) = 'COMMANDER'
             AND lead_agency_id = (SELECT app.current_agency_id())))
  WITH CHECK (NOT (SELECT app.scope_enforced())
         OR (id = ANY ((SELECT app.active_incident_ids())::uuid[])
             AND NOT is_historical AND lead_agency_id = (SELECT app.current_agency_id())));
CREATE POLICY scope_delete ON public.incidents AS RESTRICTIVE FOR DELETE TO rescuevision_app
  USING (NOT (SELECT app.scope_enforced()));

CREATE POLICY scope_read ON public.incident_agencies AS RESTRICTIVE FOR SELECT TO rescuevision_app
  USING (NOT (SELECT app.scope_enforced())
         OR (incident_id = ANY ((SELECT app.visible_incident_ids())::uuid[])
             AND (agency_id = (SELECT app.current_agency_id())
                  OR (SELECT app.current_role_code()) IN ('COMMANDER', 'PLATFORM_ADMIN'))));
CREATE POLICY scope_insert ON public.incident_agencies AS RESTRICTIVE FOR INSERT TO rescuevision_app
  WITH CHECK (NOT (SELECT app.scope_enforced())
         OR (incident_id = ANY ((SELECT app.led_incident_ids())::uuid[])
             AND participation = 'SUPPORT' AND status = 'INVITED'));
CREATE POLICY scope_update ON public.incident_agencies AS RESTRICTIVE FOR UPDATE TO rescuevision_app
  USING (NOT (SELECT app.scope_enforced())
         OR (incident_id = ANY ((SELECT app.led_incident_ids())::uuid[]) AND participation = 'SUPPORT'))
  WITH CHECK (NOT (SELECT app.scope_enforced())
         OR (incident_id = ANY ((SELECT app.led_incident_ids())::uuid[]) AND participation = 'SUPPORT'
             AND status IN ('INVITED', 'WITHDRAWN')));
CREATE POLICY scope_delete ON public.incident_agencies AS RESTRICTIVE FOR DELETE TO rescuevision_app
  USING (NOT (SELECT app.scope_enforced()));

-- A request outside every incident belongs to the platform admin (OD-04).
CREATE POLICY scope_read ON public.citizen_requests AS RESTRICTIVE FOR SELECT TO rescuevision_app
  USING (incident_id = ANY ((SELECT app.operational_incident_ids())::uuid[])
         OR (incident_id IS NULL AND (SELECT app.is_platform_admin())));
CREATE POLICY scope_update ON public.citizen_requests AS RESTRICTIVE FOR UPDATE TO rescuevision_app
  USING (incident_id = ANY ((SELECT app.active_incident_ids())::uuid[])
         OR (incident_id IS NULL AND (SELECT app.is_platform_admin())))
  WITH CHECK (incident_id = ANY ((SELECT app.active_incident_ids())::uuid[])
         OR (SELECT app.is_platform_admin()));

-- Positions: own ones while the incident is visible; command sees the incident's.
CREATE POLICY scope_read ON public.responder_positions AS RESTRICTIVE FOR SELECT TO rescuevision_app
  USING (NOT (SELECT app.scope_enforced())
         OR incident_id = ANY ((SELECT app.operational_incident_ids())::uuid[])
         OR (user_id = (SELECT app.current_user_id())
             AND (incident_id IS NULL OR incident_id = ANY ((SELECT app.visible_incident_ids())::uuid[]))));
CREATE POLICY scope_insert ON public.responder_positions AS RESTRICTIVE FOR INSERT TO rescuevision_app
  WITH CHECK (incident_id = ANY ((SELECT app.active_incident_ids())::uuid[])
              AND (mission_id IS NULL OR mission_id = ANY ((SELECT app.my_mission_ids())::uuid[])));
CREATE POLICY scope_read ON public.responder_last_positions AS RESTRICTIVE FOR SELECT TO rescuevision_app
  USING (NOT (SELECT app.scope_enforced())
         OR incident_id = ANY ((SELECT app.operational_incident_ids())::uuid[])
         OR (user_id = (SELECT app.current_user_id())
             AND (incident_id IS NULL OR incident_id = ANY ((SELECT app.visible_incident_ids())::uuid[]))));

-- Reports: the share is an extra way in for commanders and analysts with
-- access to the incident, never around it.
CREATE POLICY scope_read ON public.reports AS RESTRICTIVE FOR SELECT TO rescuevision_app
  USING (NOT (SELECT app.scope_enforced())
         OR incident_id = ANY ((SELECT app.operational_incident_ids())::uuid[]));
CREATE POLICY scope_insert ON public.reports AS RESTRICTIVE FOR INSERT TO rescuevision_app
  WITH CHECK (incident_id = ANY ((SELECT app.active_incident_ids())::uuid[])
              AND incident_id = ANY ((SELECT app.operational_incident_ids())::uuid[]));
CREATE POLICY scope_update ON public.reports AS RESTRICTIVE FOR UPDATE TO rescuevision_app
  USING (incident_id = ANY ((SELECT app.active_incident_ids())::uuid[]))
  WITH CHECK (incident_id = ANY ((SELECT app.active_incident_ids())::uuid[]));
CREATE POLICY scope_read ON public.report_shares AS RESTRICTIVE FOR SELECT TO rescuevision_app
  USING (NOT (SELECT app.scope_enforced())
         OR EXISTS (SELECT FROM public.reports r WHERE r.id = report_shares.report_id));

-- Files are readable only through something readable.
CREATE POLICY scope_read ON public.media_files AS RESTRICTIVE FOR SELECT TO rescuevision_app
  USING (NOT (SELECT app.scope_enforced())
         OR EXISTS (SELECT FROM platform.upload_intents u WHERE u.result_id = media_files.id)
         OR EXISTS (SELECT FROM public.citizen_request_media m WHERE m.media_id = media_files.id)
         OR EXISTS (SELECT FROM public.case_events e WHERE e.media_id = media_files.id)
         OR EXISTS (SELECT FROM public.sos_alerts s WHERE s.media_id = media_files.id));

-- Uploads: own ones, while the person still has access. Photos from the field
-- need V; imagery and map products need R.
CREATE POLICY scope_read ON platform.upload_intents AS RESTRICTIVE FOR SELECT TO rescuevision_app
  USING (NOT (SELECT app.scope_enforced())
         OR incident_id = ANY ((SELECT app.operational_incident_ids())::uuid[])
         OR (incident_id = ANY ((SELECT app.visible_incident_ids())::uuid[])
             AND purpose IN ('CASE_PHOTO', 'SOS_PHOTO', 'HAZARD_PHOTO')));
CREATE POLICY scope_insert ON platform.upload_intents AS RESTRICTIVE FOR INSERT TO rescuevision_app
  WITH CHECK (incident_id = ANY ((SELECT app.active_incident_ids())::uuid[])
         AND (purpose IN ('CASE_PHOTO', 'SOS_PHOTO', 'HAZARD_PHOTO')
              OR incident_id = ANY ((SELECT app.operational_incident_ids())::uuid[])));
CREATE POLICY scope_update ON platform.upload_intents AS RESTRICTIVE FOR UPDATE TO rescuevision_app
  USING (incident_id = ANY ((SELECT app.active_incident_ids())::uuid[]))
  WITH CHECK (incident_id = ANY ((SELECT app.active_incident_ids())::uuid[]));

-- Notices: an account notice names no incident and no subject. Every other one
-- needs the incident and its subject to be readable now, also to mark it read.
CREATE FUNCTION platform.notice_readable(n public.notifications) RETURNS boolean
LANGUAGE sql STABLE SET search_path = public, pg_temp AS $$
  -- Runs with the reader's rights: each subquery is filtered by its own policy.
  SELECT CASE
    WHEN n.incident_id IS NULL THEN num_nonnulls(n.alert_id, n.mission_id, n.case_id, n.sos_id, n.route_id) = 0
    WHEN n.alert_id   IS NOT NULL THEN EXISTS (SELECT FROM compound_alerts x WHERE x.id = n.alert_id)
    WHEN n.mission_id IS NOT NULL THEN EXISTS (SELECT FROM missions x WHERE x.id = n.mission_id)
    WHEN n.case_id    IS NOT NULL THEN EXISTS (SELECT FROM assistance_cases x WHERE x.id = n.case_id)
    WHEN n.sos_id     IS NOT NULL THEN EXISTS (SELECT FROM sos_alerts x WHERE x.id = n.sos_id)
    WHEN n.route_id   IS NOT NULL THEN EXISTS (SELECT FROM routes x WHERE x.id = n.route_id)
    ELSE true END;
$$;
REVOKE EXECUTE ON FUNCTION platform.notice_readable(public.notifications) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.notice_readable(public.notifications) TO rescuevision_app;

CREATE POLICY scope_read ON public.notifications AS RESTRICTIVE FOR SELECT TO rescuevision_app
  USING (NOT (SELECT app.scope_enforced())
         OR ((incident_id IS NULL OR incident_id = ANY ((SELECT app.visible_incident_ids())::uuid[]))
             AND platform.notice_readable(notifications)));
CREATE POLICY scope_update ON public.notifications AS RESTRICTIVE FOR UPDATE TO rescuevision_app
  USING (NOT (SELECT app.scope_enforced())
         OR ((incident_id IS NULL OR incident_id = ANY ((SELECT app.visible_incident_ids())::uuid[]))
             AND platform.notice_readable(notifications)));
CREATE POLICY scope_insert ON public.notifications AS RESTRICTIVE FOR INSERT TO rescuevision_app
  WITH CHECK (incident_id = ANY ((SELECT app.active_incident_ids())::uuid[]));

------------------------------------------------------------------------------
-- Live events: incident, audience and subject must all be readable.
------------------------------------------------------------------------------
CREATE FUNCTION platform.event_subject_readable(p_type text, p jsonb) RETURNS boolean
LANGUAGE sql STABLE SET search_path = public, pg_temp AS $$
  -- For people who do not read operations (07, 4). Runs with the reader's
  -- rights. Anything not listed is denied.
  SELECT CASE
    WHEN p_type IN ('incident.updated', 'incident.assignment.changed') THEN true
    WHEN p_type = 'participation.changed' THEN
      app.is_platform_admin() OR (p ->> 'agency_id')::uuid = app.current_agency_id()
    WHEN app.current_role_code() IS DISTINCT FROM 'FIELD_RESPONDER' THEN false
    WHEN p_type = 'position.updated' THEN (p ->> 'user_id')::uuid = app.current_user_id()
    WHEN p_type = 'zone.changed' THEN p ->> 'action' = 'deleted'
      OR EXISTS (SELECT FROM zones x WHERE x.id = (p ->> 'zone_id')::uuid)
    WHEN p_type = 'road.condition_changed' THEN
      EXISTS (SELECT FROM road_segments x WHERE x.id = (p ->> 'segment_id')::bigint)
    WHEN p_type LIKE 'mission.%' OR p_type LIKE 'assignment.%' THEN
      EXISTS (SELECT FROM missions x WHERE x.id = (p ->> 'mission_id')::uuid)
    WHEN p_type LIKE 'route.%' THEN EXISTS (SELECT FROM routes x WHERE x.id = (p ->> 'route_id')::uuid)
    WHEN p_type LIKE 'sos.%' THEN EXISTS (SELECT FROM sos_alerts x WHERE x.id = (p ->> 'sos_id')::uuid)
    WHEN p_type LIKE 'case.%' THEN EXISTS (SELECT FROM assistance_cases x WHERE x.id = (p ->> 'case_id')::uuid)
    WHEN p_type LIKE 'hazard.%' THEN EXISTS (SELECT FROM hazards x WHERE x.id = (p ->> 'hazard_id')::uuid)
    WHEN p_type LIKE 'alert.%' OR p_type LIKE 'roads.%' THEN
      EXISTS (SELECT FROM compound_alerts x WHERE x.id = (p ->> 'alert_id')::uuid)
    ELSE false END;
$$;
REVOKE EXECUTE ON FUNCTION platform.event_subject_readable(text, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.event_subject_readable(text, jsonb) TO rescuevision_app;

CREATE POLICY scope_read ON platform.incident_events AS RESTRICTIVE FOR SELECT TO rescuevision_app
  USING (incident_id = ANY ((SELECT app.operational_incident_ids())::uuid[])
         OR (incident_id = ANY ((SELECT app.visible_incident_ids())::uuid[])
             AND platform.event_subject_readable(type, payload)));

-- Appending: a person with access, whose agency works in a live incident. The
-- closing of the incident itself is still announced, so CLOSED is allowed.
CREATE OR REPLACE FUNCTION platform.append_event(
  p_incident       uuid,
  p_type           text,
  p_schema_version bigint,
  p_audience       jsonb,
  p_payload        jsonb,
  p_correlation    uuid,
  p_expires_at     timestamptz DEFAULT NULL
) RETURNS bigint
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = platform, public, pg_temp AS $$
DECLARE
  v_user uuid := app.current_user_id();
BEGIN
  IF v_user IS NULL
     OR ((app.is_platform_admin() AND NOT app.scope_enforced())
         OR (p_incident = ANY (app.visible_incident_ids())
             AND EXISTS (SELECT 1 FROM public.incident_agencies ia
                    JOIN public.incidents i ON i.id = ia.incident_id
                    WHERE ia.incident_id = p_incident AND ia.agency_id = app.current_agency_id()
                      AND ia.status = 'ACTIVE' AND NOT i.is_historical))) IS NOT TRUE THEN
    RAISE EXCEPTION USING ERRCODE = '42501',
      MESSAGE = 'append_event: the current user does not take part in this incident';
  END IF;
  RETURN platform.append_event_system(p_incident, p_type, p_schema_version, p_audience,
                                      p_payload, p_correlation, v_user, p_expires_at);
END $$;

------------------------------------------------------------------------------
-- Commands that must work around the tighter reads.
------------------------------------------------------------------------------
-- With individual access only a commander answers for the agency (07, 2).
CREATE OR REPLACE FUNCTION app.respond_to_invitation(p_incident uuid, p_accept boolean) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = platform, public, pg_temp AS $$
BEGIN
  IF app.scope_enforced() THEN
    PERFORM platform.answer_agency_invitation(NULL, p_incident, NULL, p_accept);
    RETURN;
  END IF;
  IF NOT app.has_permission('incident.invite') AND NOT app.has_permission('user.manage') THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'Only a commander or agency admin can answer an invitation';
  END IF;
  UPDATE incident_agencies
     SET status = CASE WHEN p_accept THEN 'ACTIVE'::participation_status ELSE 'WITHDRAWN'::participation_status END,
         joined_at = CASE WHEN p_accept THEN now() END
   WHERE incident_id = p_incident AND agency_id = app.current_agency_id() AND status = 'INVITED';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'No open invitation for your agency on incident %', p_incident;
  END IF;
END $$;

-- The incident and its active lead in one step, for a commander's own agency.
CREATE FUNCTION platform.declare_incident(
  p_code text, p_name text, p_type public.disaster_type, p_severity smallint, p_area public.geometry
) RETURNS uuid
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = platform, public, pg_temp AS $$
DECLARE
  v_id uuid;
BEGIN
  IF app.current_role_code() IS DISTINCT FROM 'COMMANDER' OR NOT app.has_permission('incident.create')
     OR NOT EXISTS (SELECT FROM agencies a WHERE a.id = app.current_agency_id() AND a.is_active) THEN
    RAISE EXCEPTION USING ERRCODE = 'RV403', MESSAGE = 'incident_lead_required';
  END IF;
  INSERT INTO incidents (code, name, disaster_type, severity, lead_agency_id, area, created_by)
  VALUES (p_code, p_name, p_type, p_severity, app.current_agency_id(), p_area, app.current_user_id())
  RETURNING id INTO v_id;
  INSERT INTO incident_agencies (incident_id, agency_id, participation, status, joined_at, invited_by)
  VALUES (v_id, app.current_agency_id(), 'LEAD', 'ACTIVE', now(), app.current_user_id());
  RETURN v_id;
END $$;

-- Is there already a live incident here? A hidden one is reported only as
-- existing, so the commander can ask for coordination; nothing identifies it.
CREATE FUNCTION platform.incident_overlap(p_area public.geometry) RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = platform, public, pg_temp AS $$
  SELECT CASE
    WHEN app.current_role_code() IS DISTINCT FROM 'COMMANDER' THEN NULL
    WHEN bool_or(i.id = ANY (app.visible_incident_ids() || app.invited_incident_ids())) THEN 'VISIBLE'
    WHEN count(*) > 0 AND app.scope_enforced() THEN 'HIDDEN'
    ELSE 'NONE' END
    FROM incidents i
   WHERE i.status <> 'CLOSED' AND NOT i.is_historical AND ST_Intersects(i.area, p_area);
$$;

-- OD-28 with OD-43 (b): after the last assignee declines, the mission returns
-- to PLANNED. The person who declined no longer sees it, so the database does
-- the step for them. True when it changed.
CREATE FUNCTION platform.reopen_declined_mission(p_assignment uuid) RETURNS boolean
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = platform, public, pg_temp AS $$
DECLARE
  v_mission uuid;
BEGIN
  SELECT a.mission_id INTO v_mission FROM mission_assignments a
   WHERE a.id = p_assignment AND a.response = 'DECLINED' AND a.released_at IS NULL
     AND (a.user_id = app.current_user_id() OR EXISTS (
       SELECT FROM team_members t WHERE t.team_id = a.team_id AND t.left_at IS NULL
          AND t.is_leader AND t.user_id = app.current_user_id()));
  IF v_mission IS NULL THEN RETURN false; END IF;
  UPDATE missions SET status = 'PLANNED' WHERE id = v_mission AND status = 'ASSIGNED'
     AND NOT EXISTS (SELECT FROM mission_assignments a WHERE a.mission_id = v_mission
                        AND a.released_at IS NULL AND a.response <> 'DECLINED');
  RETURN FOUND;
END $$;

REVOKE EXECUTE ON FUNCTION platform.declare_incident(text, text, public.disaster_type, smallint, public.geometry),
  platform.incident_overlap(public.geometry), platform.reopen_declined_mission(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.declare_incident(text, text, public.disaster_type, smallint, public.geometry),
  platform.incident_overlap(public.geometry), platform.reopen_declined_mission(uuid) TO rescuevision_app;

-- migrate:down
-- Forward only.
