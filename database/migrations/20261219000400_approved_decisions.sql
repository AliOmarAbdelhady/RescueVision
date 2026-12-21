-- migrate:up
-- The owner approved these as recommended on 19 December 2026
-- (docs/backend-plan/00-owner-decisions.md): OD-01, 02, 03, 04, 05, 06, 07, 09,
-- 10, 11, 12, 25, 26, 30, 31, 33 and the rest of 36. OD-37 is the next
-- migration and OD-35 the one after it.
--
-- The RESTRICTIVE guards of part 3 stay in force on top of every policy here,
-- so an analyst or responder also needs their own access to the incident.
SET LOCAL lock_timeout = '2s';
SET LOCAL statement_timeout = '60s';

-- The seeds add both to a new database; this covers one that has its roles.
INSERT INTO public.permissions (code, description)
SELECT v.code, v.description FROM (VALUES
  ('citizen.block',      'Block and unblock a citizen account'),
  ('assessment.propose', 'Propose a damage grade from the field')) AS v (code, description)
 WHERE EXISTS (SELECT FROM public.roles)
ON CONFLICT DO NOTHING;
INSERT INTO public.role_permissions (role_code, permission_code)
SELECT v.role_code, v.code FROM (VALUES
  ('PLATFORM_ADMIN', 'citizen.block'), ('PLATFORM_ADMIN', 'assessment.propose'),
  ('FIELD_RESPONDER', 'assessment.propose')) AS v (role_code, code)
  JOIN public.roles r ON r.code = v.role_code
ON CONFLICT DO NOTHING;

-- A signed-in user may change only the listed columns, whatever their
-- permissions. The worker and the schema owner set no user and are not limited.
CREATE FUNCTION platform.only_columns() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  allowed text[] := TG_ARGV[0:];
BEGIN
  IF nullif(current_setting('app.user_id', true), '') IS NOT NULL
     AND (to_jsonb(NEW) - allowed) IS DISTINCT FROM (to_jsonb(OLD) - allowed) THEN
    RAISE EXCEPTION USING ERRCODE = '42501',
      MESSAGE = format('Only %s may change on %s', array_to_string(allowed, ', '), TG_TABLE_NAME);
  END IF;
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION platform.only_columns() FROM PUBLIC;

------------------------------------------------------------------------------
-- OD-12, MIG-14: hazard photos. In schema platform, like every new table.
------------------------------------------------------------------------------
CREATE TABLE platform.hazard_media (
  hazard_id uuid NOT NULL REFERENCES public.hazards (id) ON DELETE CASCADE,
  media_id  uuid NOT NULL REFERENCES public.media_files (id) ON DELETE CASCADE,
  PRIMARY KEY (hazard_id, media_id)
);
CREATE INDEX hazard_media_media_idx ON platform.hazard_media (media_id);
ALTER TABLE platform.hazard_media ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT ON platform.hazard_media TO rescuevision_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON platform.hazard_media TO rescuevision_worker;
CREATE POLICY service_all ON platform.hazard_media FOR ALL TO rescuevision_worker USING (true) WITH CHECK (true);
CREATE POLICY hazard_media_read ON platform.hazard_media FOR SELECT TO rescuevision_app
  USING (EXISTS (SELECT FROM public.hazards h WHERE h.id = hazard_media.hazard_id));
-- The reporter links an accepted hazard photo they uploaded to the same incident.
CREATE POLICY hazard_media_link ON platform.hazard_media FOR INSERT TO rescuevision_app
  WITH CHECK ((SELECT app.has_permission('hazard.report')) AND EXISTS (
    SELECT FROM public.hazards h JOIN platform.upload_intents u ON u.incident_id = h.incident_id
     WHERE h.id = hazard_media.hazard_id AND h.reported_by = (SELECT app.current_user_id())
       AND h.incident_id = ANY ((SELECT app.active_incident_ids())::uuid[])
       AND u.result_id = hazard_media.media_id AND u.purpose = 'HAZARD_PHOTO' AND u.status = 'ACCEPTED'
       AND u.owner_user_id = (SELECT app.current_user_id())));

ALTER POLICY media_files_read ON public.media_files
  USING (uploaded_by_user = (SELECT app.current_user_id())
         OR EXISTS (SELECT 1 FROM public.citizen_request_media m WHERE m.media_id = media_files.id)
         OR EXISTS (SELECT 1 FROM public.case_events e WHERE e.media_id = media_files.id)
         OR EXISTS (SELECT 1 FROM public.sos_alerts s WHERE s.media_id = media_files.id)
         OR EXISTS (SELECT 1 FROM platform.hazard_media h WHERE h.media_id = media_files.id));
ALTER POLICY scope_read ON public.media_files
  USING (NOT (SELECT app.scope_enforced())
         OR EXISTS (SELECT FROM platform.upload_intents u WHERE u.result_id = media_files.id)
         OR EXISTS (SELECT FROM public.citizen_request_media m WHERE m.media_id = media_files.id)
         OR EXISTS (SELECT FROM public.case_events e WHERE e.media_id = media_files.id)
         OR EXISTS (SELECT FROM public.sos_alerts s WHERE s.media_id = media_files.id)
         OR EXISTS (SELECT FROM platform.hazard_media h WHERE h.media_id = media_files.id));

------------------------------------------------------------------------------
-- OD-01 and OD-02: who fires the engine and who ends an alert.
-- The engine keeps invoker rights; these two functions run it as the owner.
-- Not granted to anyone: it decides nothing about the caller.
------------------------------------------------------------------------------
CREATE FUNCTION platform.run_hazard_engine(p_incident uuid, p_correlation uuid, p_actor uuid)
RETURNS uuid[]
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = platform, public, pg_temp AS $$
DECLARE
  raised uuid[];
BEGIN
  SELECT coalesce(array_agg(x), '{}') INTO raised FROM evaluate_hazard_rules(p_incident) AS x;
  -- One event per alert raised, per alert that closed roads now, and per route
  -- it cut. The closure and the route carry the same row version.
  PERFORM platform.append_event_system(p_incident, c.kind, 1, c.audience, c.body, p_correlation, p_actor, NULL)
  FROM (
    SELECT 1 AS place, 'alert.raised' AS kind, jsonb_build_object('alert_id', a.id) AS body,
           '[{"all": true}]'::jsonb AS audience
      FROM compound_alerts a WHERE a.incident_id = p_incident AND a.id = ANY (raised)
    UNION ALL
    SELECT DISTINCT 2, 'roads.closed', jsonb_build_object('alert_id', a.id), '[{"all": true}]'::jsonb
      FROM alert_closed_segments s JOIN compound_alerts a ON a.id = s.alert_id
     WHERE a.incident_id = p_incident AND s.closed_at = now()
    UNION ALL
    SELECT 3, 'route.invalidated', jsonb_build_object('route_id', r.id),
           CASE WHEN m.id IS NOT NULL THEN jsonb_build_array(jsonb_build_object('agency', m.agency_id))
                ELSE jsonb_build_array(jsonb_build_object('users', jsonb_build_array(r.requested_by))) END
      FROM routes r LEFT JOIN missions m ON m.id = r.mission_id
     WHERE r.incident_id = p_incident AND r.status = 'INVALIDATED'
       AND (m.id IS NOT NULL OR r.requested_by IS NOT NULL)
       AND EXISTS (SELECT FROM alert_closed_segments s WHERE s.alert_id = r.invalidated_by_alert_id
                      AND s.closed_at = now() AND s.xmin = r.xmin)
    ORDER BY place) AS c;
  RETURN raised;
END $$;

CREATE FUNCTION app.evaluate_hazards_for(p_hazard uuid, p_correlation uuid) RETURNS uuid[]
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = platform, public, pg_temp AS $$
DECLARE
  v_incident uuid;
BEGIN
  SELECT h.incident_id INTO v_incident FROM hazards h
   WHERE h.id = p_hazard AND h.incident_id = ANY (app.active_incident_ids());
  IF v_incident IS NULL OR (app.has_permission('hazard.report') OR app.has_permission('case.verify')
                            OR app.has_permission('alert.resolve')) IS NOT TRUE THEN
    RAISE EXCEPTION USING ERRCODE = 'RV404', MESSAGE = 'hazard_not_found';
  END IF;
  RETURN platform.run_hazard_engine(v_incident, p_correlation, app.current_user_id());
END $$;

-- The same people as before record assets: analysts and alert resolvers.
CREATE FUNCTION app.evaluate_hazards_near_asset(p_asset uuid, p_correlation uuid) RETURNS uuid[]
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = platform, public, pg_temp AS $$
DECLARE
  v_incident uuid;
BEGIN
  SELECT a.incident_id INTO v_incident FROM infrastructure_assets a
   WHERE a.id = p_asset AND a.incident_id = ANY (app.active_incident_ids());
  IF v_incident IS NULL
     OR (app.has_permission('analysis.run') OR app.has_permission('alert.resolve')) IS NOT TRUE THEN
    RAISE EXCEPTION USING ERRCODE = 'RV404', MESSAGE = 'asset_not_found';
  END IF;
  RETURN platform.run_hazard_engine(v_incident, p_correlation, app.current_user_id());
END $$;

-- OD-02. Raising stays with the engine's callers; ending an alert, deleting it
-- and reopening the roads it holds closed need alert.resolve.
DROP POLICY compound_alerts_engine ON public.compound_alerts;
CREATE POLICY compound_alerts_engine ON public.compound_alerts FOR INSERT TO rescuevision_app
  WITH CHECK (incident_id = ANY ((SELECT app.active_incident_ids())::uuid[])
              AND ((SELECT app.has_permission('analysis.run')) OR (SELECT app.has_permission('alert.resolve'))));
CREATE POLICY compound_alerts_resolve ON public.compound_alerts FOR UPDATE TO rescuevision_app
  USING (incident_id = ANY ((SELECT app.active_incident_ids())::uuid[]) AND (SELECT app.has_permission('alert.resolve')))
  WITH CHECK (incident_id = ANY ((SELECT app.active_incident_ids())::uuid[]) AND (SELECT app.has_permission('alert.resolve')));
CREATE POLICY compound_alerts_remove ON public.compound_alerts FOR DELETE TO rescuevision_app
  USING (incident_id = ANY ((SELECT app.active_incident_ids())::uuid[]) AND (SELECT app.has_permission('alert.resolve')));
CREATE POLICY hazard_closed_update ON public.road_segments AS RESTRICTIVE FOR UPDATE TO rescuevision_app
  USING (condition <> 'HAZARD_CLOSED' OR (SELECT app.has_permission('alert.resolve')))
  WITH CHECK (true);
CREATE POLICY hazard_closed_delete ON public.road_segments AS RESTRICTIVE FOR DELETE TO rescuevision_app
  USING (condition <> 'HAZARD_CLOSED' OR (SELECT app.has_permission('alert.resolve')));

------------------------------------------------------------------------------
-- OD-30: what one observation does to routing. The insert trigger has already
-- copied the condition; an older observation, or a road an alert holds closed,
-- changes nothing. Not granted to anyone.
------------------------------------------------------------------------------
CREATE FUNCTION platform.road_effects(p_observation bigint, p_correlation uuid, p_actor uuid)
RETURNS boolean
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = platform, public, pg_temp AS $$
DECLARE
  o       road_condition_observations%ROWTYPE;
  blocked boolean;
  v_incident uuid;
BEGIN
  SELECT * INTO o FROM road_condition_observations x WHERE x.id = p_observation;
  blocked := o.condition IN ('BLOCKED', 'FLOODED');
  UPDATE road_segments s
     SET cost = CASE WHEN blocked THEN -1 ELSE s.base_travel_s END,
         reverse_cost = CASE WHEN blocked OR s.oneway THEN -1 ELSE s.base_travel_s END
   WHERE s.id = o.segment_id AND s.condition_updated_at = o.observed_at AND s.condition <> 'HAZARD_CLOSED'
  RETURNING s.incident_id INTO v_incident;
  IF v_incident IS NULL THEN RETURN false; END IF;

  IF blocked THEN
    WITH cut AS (
      UPDATE routes r SET status = 'INVALIDATED'
       WHERE r.incident_id = v_incident AND r.status = 'ACTIVE'
         AND EXISTS (SELECT FROM route_segments rs WHERE rs.route_id = r.id AND rs.segment_id = o.segment_id)
      RETURNING r.id, r.mission_id, r.requested_by
    ), warned AS (
      INSERT INTO notifications (user_id, incident_id, kind, title, body, route_id, next_delivery_at)
      SELECT DISTINCT coalesce(a.user_id, t.user_id), v_incident, 'ROUTE_CHANGED'::notification_kind,
             'notifications.route_changed.title', 'notifications.route_changed.body', c.id, now()
        FROM cut c JOIN mission_assignments a ON a.mission_id = c.mission_id
        LEFT JOIN team_members t ON t.team_id = a.team_id AND t.left_at IS NULL
       WHERE a.released_at IS NULL AND a.response <> 'DECLINED' AND coalesce(a.user_id, t.user_id) IS NOT NULL
    )
    SELECT count(platform.append_event_system(v_incident, 'route.invalidated', 1,
             CASE WHEN m.id IS NOT NULL THEN jsonb_build_array(jsonb_build_object('agency', m.agency_id))
                  ELSE jsonb_build_array(jsonb_build_object('users', jsonb_build_array(c.requested_by))) END,
             jsonb_build_object('route_id', c.id), p_correlation, p_actor, NULL)) > 0
      INTO blocked
      FROM cut c LEFT JOIN missions m ON m.id = c.mission_id
     WHERE m.id IS NOT NULL OR c.requested_by IS NOT NULL;
  END IF;
  PERFORM platform.append_event_system(v_incident, 'road.condition_changed', 1, '[{"all": true}]',
    jsonb_build_object('segment_id', o.segment_id), p_correlation, p_actor, NULL);
  RETURN true;
END $$;

-- The reporter applies their own observation. Observation ids are bigint.
CREATE FUNCTION app.apply_road_observation(p_observation bigint, p_correlation uuid) RETURNS boolean
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = platform, public, pg_temp AS $$
BEGIN
  IF app.has_permission('hazard.report') IS NOT TRUE OR NOT EXISTS (
       SELECT FROM road_condition_observations o JOIN road_segments s ON s.id = o.segment_id
        WHERE o.id = p_observation AND o.reported_by = app.current_user_id()
          AND s.incident_id = ANY (app.active_incident_ids())) THEN
    RAISE EXCEPTION USING ERRCODE = 'RV404', MESSAGE = 'road_not_found';
  END IF;
  RETURN platform.road_effects(p_observation, p_correlation, app.current_user_id());
END $$;

------------------------------------------------------------------------------
-- OD-31: a citizen's report becomes a hazard or a road observation in one step.
------------------------------------------------------------------------------
CREATE FUNCTION app.convert_citizen_request(
  p_request uuid, p_target text, p_correlation uuid,
  p_hazard_type public.hazard_type, p_severity smallint, p_depth integer,
  p_segment bigint, p_condition public.road_condition,
  OUT hazard_id uuid, OUT observation_id bigint
)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = platform, public, pg_temp AS $$
DECLARE
  r       citizen_requests%ROWTYPE;
  v_state road_condition;
  me      uuid := app.current_user_id();
BEGIN
  SELECT * INTO r FROM citizen_requests q
   WHERE q.id = p_request AND q.incident_id = ANY (app.active_incident_ids()) FOR UPDATE;
  IF NOT FOUND OR app.has_permission('case.verify') IS NOT TRUE THEN
    RAISE EXCEPTION USING ERRCODE = 'RV404', MESSAGE = 'citizen_request_missing';
  END IF;
  IF r.status NOT IN ('RECEIVED', 'VERIFYING') THEN
    RAISE EXCEPTION USING ERRCODE = 'RV409', MESSAGE = 'citizen_request_decided';
  END IF;

  IF p_target = 'HAZARD' THEN
    INSERT INTO hazards (incident_id, hazard_type, geom, origin, severity, status, citizen_request_id,
                         location_error_m, attributes)
    VALUES (r.incident_id, p_hazard_type, r.location, 'CITIZEN_REPORTED', p_severity, 'CONFIRMED', r.id,
            r.location_accuracy_m, jsonb_strip_nulls(jsonb_build_object('water_depth_cm', p_depth)))
    RETURNING id INTO hazard_id;
    PERFORM platform.append_event_system(r.incident_id, 'hazard.reported', 1, '[{"all": true}]',
      jsonb_build_object('hazard_id', hazard_id), p_correlation, me, NULL);
    PERFORM platform.run_hazard_engine(r.incident_id, p_correlation, me);
  ELSIF p_target = 'ROAD_OBSERVATION' THEN
    SELECT s.condition INTO v_state FROM road_segments s
     WHERE s.id = p_segment AND s.incident_id = r.incident_id FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION USING ERRCODE = 'RV404', MESSAGE = 'road_not_found';
    ELSIF v_state = 'HAZARD_CLOSED' THEN
      RAISE EXCEPTION USING ERRCODE = 'RV409', MESSAGE = 'road_hazard_closed';
    END IF;
    INSERT INTO road_condition_observations (segment_id, condition, water_depth_cm, citizen_request_id, observed_at)
    VALUES (p_segment, p_condition, p_depth, r.id, r.created_at) RETURNING id INTO observation_id;
    PERFORM platform.road_effects(observation_id, p_correlation, me);
  ELSE
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'unknown conversion target';
  END IF;
  UPDATE citizen_requests SET status = 'CONVERTED', verified_by = me, verified_at = now() WHERE id = r.id;
END $$;

------------------------------------------------------------------------------
-- OD-04: requests outside every incident area, for the platform admin.
------------------------------------------------------------------------------
ALTER POLICY citizen_requests_staff_read ON public.citizen_requests
  USING ((SELECT app.has_permission('case.verify'))
         AND (incident_id = ANY ((SELECT app.visible_incident_ids())::uuid[])
              OR (incident_id IS NULL AND (SELECT app.is_platform_admin()))));
ALTER POLICY citizen_requests_staff_verify ON public.citizen_requests
  USING ((SELECT app.has_permission('case.verify'))
         AND (incident_id = ANY ((SELECT app.visible_incident_ids())::uuid[])
              OR (incident_id IS NULL AND (SELECT app.is_platform_admin()))))
  WITH CHECK (incident_id = ANY ((SELECT app.visible_incident_ids())::uuid[])
              OR (incident_id IS NULL AND (SELECT app.is_platform_admin())));

-- With individual access the admin cannot read a request once it belongs to an
-- incident, so attaching it is one command that also tells the incident.
CREATE FUNCTION platform.triage_unmatched_request(
  p_request uuid, p_incident uuid, p_reason text, p_correlation uuid
) RETURNS public.citizen_request_status
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = platform, public, pg_temp AS $$
DECLARE
  r citizen_requests%ROWTYPE;
  i incidents%ROWTYPE;
BEGIN
  IF (app.is_platform_admin() AND app.has_permission('case.verify')) IS NOT TRUE THEN
    RAISE EXCEPTION USING ERRCODE = 'RV404', MESSAGE = 'citizen_request_missing';
  END IF;
  SELECT * INTO r FROM citizen_requests q WHERE q.id = p_request FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'RV404', MESSAGE = 'citizen_request_missing';
  ELSIF r.incident_id IS NOT NULL OR r.status NOT IN ('RECEIVED', 'VERIFYING') THEN
    RAISE EXCEPTION USING ERRCODE = 'RV409', MESSAGE = 'citizen_request_decided';
  END IF;
  IF p_incident IS NULL THEN
    UPDATE citizen_requests SET status = 'REJECTED', rejection_reason = p_reason,
           verified_by = app.current_user_id(), verified_at = now() WHERE id = r.id;
    RETURN 'REJECTED';
  END IF;
  SELECT * INTO i FROM incidents x WHERE x.id = p_incident FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'RV404', MESSAGE = 'incident_not_found';
  ELSIF i.is_historical THEN
    RAISE EXCEPTION USING ERRCODE = 'RV403', MESSAGE = 'incident_read_only';
  ELSIF i.status = 'CLOSED' THEN
    RAISE EXCEPTION USING ERRCODE = 'RV409', MESSAGE = 'incident_closed';
  END IF;
  UPDATE citizen_requests SET incident_id = p_incident WHERE id = r.id;
  PERFORM platform.append_event_system(p_incident, 'citizen_request.received', 1,
    '[{"permission": "case.verify"}]',
    jsonb_build_object('citizen_request_id', r.id, 'request_type', r.request_type),
    p_correlation, app.current_user_id(), NULL);
  RETURN r.status;
END $$;

------------------------------------------------------------------------------
-- OD-05: a citizen's record and the block, for holders of citizen.block only.
-- The history leaves out place, description and photos: the decision rests on
-- how often and why requests were rejected.
------------------------------------------------------------------------------
ALTER POLICY citizens_admin_block ON public.citizens
  USING ((SELECT app.has_permission('citizen.block'))) WITH CHECK ((SELECT app.has_permission('citizen.block')));

CREATE FUNCTION platform.citizen_history(
  p_citizen uuid, p_before timestamptz, p_before_id uuid, p_limit integer
) RETURNS TABLE (id uuid, request_type public.citizen_request_type, created_at timestamptz,
                 status public.citizen_request_status, rejection_reason text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = platform, public, pg_temp AS $$
BEGIN
  IF app.has_permission('citizen.block') IS NOT TRUE
     OR NOT EXISTS (SELECT FROM citizens c WHERE c.id = p_citizen) THEN
    RAISE EXCEPTION USING ERRCODE = 'RV404', MESSAGE = 'citizen_missing';
  END IF;
  RETURN QUERY
    SELECT r.id, r.request_type, r.created_at, r.status, r.rejection_reason FROM citizen_requests r
     WHERE r.citizen_id = p_citizen
       AND (p_before_id IS NULL OR (r.created_at, r.id) < (p_before, p_before_id))
     ORDER BY r.created_at DESC, r.id DESC LIMIT least(p_limit, 101);
END $$;

CREATE FUNCTION platform.set_citizen_blocked(p_citizen uuid, p_blocked boolean, p_reason text)
RETURNS timestamptz
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = platform, public, pg_temp AS $$
DECLARE
  was boolean;
BEGIN
  SELECT c.is_blocked INTO was FROM citizens c
   WHERE c.id = p_citizen AND app.has_permission('citizen.block') FOR UPDATE;
  IF was IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = 'RV404', MESSAGE = 'citizen_missing';
  ELSIF was = p_blocked THEN
    RAISE EXCEPTION USING ERRCODE = 'RV409', MESSAGE = 'citizen_block_unchanged';
  END IF;
  UPDATE citizens SET is_blocked = p_blocked,
         blocked_at = CASE WHEN p_blocked THEN now() END,
         blocked_by = CASE WHEN p_blocked THEN app.current_user_id() END,
         blocked_reason = CASE WHEN p_blocked THEN p_reason END
   WHERE id = p_citizen;
  IF p_blocked THEN
    UPDATE citizen_sessions SET revoked_at = now() WHERE citizen_id = p_citizen AND revoked_at IS NULL;
  END IF;
  -- The phone number and name stay out of the audit log.
  INSERT INTO audit_log (actor_user_id, action, entity_table, entity_id, before, after, ip)
  VALUES (app.current_user_id(), CASE WHEN p_blocked THEN 'CITIZEN_BLOCKED' ELSE 'CITIZEN_UNBLOCKED' END,
          'citizens', p_citizen::text, jsonb_build_object('is_blocked', was),
          jsonb_build_object('is_blocked', p_blocked, 'reason', p_reason), inet_client_addr());
  RETURN CASE WHEN p_blocked THEN now() END;
END $$;

------------------------------------------------------------------------------
-- OD-09: a proven phone number gets its account. NULL means a blocked account.
-- Only verify_citizen_otp calls it, after the proof, so no role may execute it.
------------------------------------------------------------------------------
CREATE FUNCTION platform.register_citizen(p_phone text) RETURNS uuid
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = platform, public, pg_temp AS $$
DECLARE
  c citizens%ROWTYPE;
BEGIN
  INSERT INTO citizens (phone, phone_verified_at) VALUES (p_phone, now()) ON CONFLICT (phone) DO NOTHING;
  SELECT * INTO c FROM citizens x WHERE x.phone = p_phone FOR UPDATE;
  IF c.is_blocked THEN RETURN NULL; END IF;
  IF c.phone_verified_at IS NULL THEN UPDATE citizens SET phone_verified_at = now() WHERE id = c.id; END IF;
  RETURN c.id;
END $$;

CREATE OR REPLACE FUNCTION platform.verify_citizen_otp(p_id uuid, p_phone text, p_hash bytea, p_session_hash text)
RETURNS TABLE (outcome text, session_id uuid, valid_until timestamptz)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = platform, public, pg_temp AS $$
DECLARE
  challenge citizen_otp_challenges%ROWTYPE;
  actor uuid;
  pad bytea := public.gen_random_bytes(32);
BEGIN
  outcome := 'invalid';
  SELECT * INTO challenge FROM citizen_otp_challenges WHERE id = p_id FOR UPDATE;
  IF NOT FOUND OR challenge.consumed_at IS NOT NULL OR challenge.attempts >= 5
    OR challenge.expires_at <= clock_timestamp() THEN RETURN NEXT; RETURN; END IF;
  -- The attempt commits even for a wrong code. A fresh blind makes the bytea
  -- comparison independent of matching prefixes of the submitted verifier.
  UPDATE citizen_otp_challenges SET attempts = attempts + 1 WHERE id = p_id;
  IF p_phone IS DISTINCT FROM challenge.phone OR p_hash IS NULL OR octet_length(p_hash) <> 32
    OR sha256(pad || p_hash) <> sha256(pad || challenge.code_hmac) THEN RETURN NEXT; RETURN; END IF;
  UPDATE citizen_otp_challenges SET consumed_at = now() WHERE id = p_id;
  -- No unauthenticated directory lookup or creation. Only after successful proof.
  actor := platform.register_citizen(challenge.phone);
  IF actor IS NULL THEN outcome := 'blocked'; RETURN NEXT; RETURN; END IF;
  INSERT INTO citizen_sessions (citizen_id, token_hash) VALUES (actor, p_session_hash)
    RETURNING id, expires_at INTO session_id, valid_until;
  outcome := 'ok';
  RETURN NEXT;
END $$;

------------------------------------------------------------------------------
-- OD-10: the platform admin manages teams, members and vehicles of any agency.
------------------------------------------------------------------------------
ALTER POLICY teams_manage ON public.teams
  USING ((SELECT app.has_permission('team.manage'))
         AND ((SELECT app.is_platform_admin()) OR agency_id = (SELECT app.current_agency_id())))
  WITH CHECK ((SELECT app.has_permission('team.manage'))
         AND ((SELECT app.is_platform_admin()) OR agency_id = (SELECT app.current_agency_id())));
ALTER POLICY vehicles_manage ON public.vehicles
  USING ((SELECT app.has_permission('team.manage'))
         AND ((SELECT app.is_platform_admin()) OR agency_id = (SELECT app.current_agency_id())))
  WITH CHECK ((SELECT app.has_permission('team.manage'))
         AND ((SELECT app.is_platform_admin()) OR agency_id = (SELECT app.current_agency_id())));
ALTER POLICY team_members_manage ON public.team_members
  USING ((SELECT app.has_permission('team.manage'))
         AND EXISTS (SELECT 1 FROM public.teams t WHERE t.id = team_members.team_id
                       AND ((SELECT app.is_platform_admin()) OR t.agency_id = (SELECT app.current_agency_id()))))
  WITH CHECK ((SELECT app.has_permission('team.manage'))
         AND EXISTS (SELECT 1 FROM public.teams t WHERE t.id = team_members.team_id
                       AND ((SELECT app.is_platform_admin()) OR t.agency_id = (SELECT app.current_agency_id()))));

------------------------------------------------------------------------------
-- OD-11: a support agency leaves by itself. Its staff lose access with it
-- (trigger z_close_grants).
------------------------------------------------------------------------------
CREATE FUNCTION app.withdraw_from_incident(p_incident uuid) RETURNS public.incident_agencies
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = platform, public, pg_temp AS $$
DECLARE
  ia incident_agencies%ROWTYPE;
BEGIN
  IF (app.current_role_code() = 'COMMANDER' AND app.has_permission('incident.invite')
      AND p_incident = ANY (app.active_incident_ids())) IS NOT TRUE THEN
    RAISE EXCEPTION USING ERRCODE = 'RV404', MESSAGE = 'incident_not_found';
  END IF;
  SELECT * INTO ia FROM incident_agencies x
   WHERE x.incident_id = p_incident AND x.agency_id = app.current_agency_id() FOR UPDATE;
  IF ia.participation = 'LEAD' THEN
    RAISE EXCEPTION USING ERRCODE = 'RV409', MESSAGE = 'incident_lead_cannot_withdraw';
  END IF;
  UPDATE incident_agencies x SET status = 'WITHDRAWN'
   WHERE x.incident_id = p_incident AND x.agency_id = ia.agency_id AND x.status = 'ACTIVE' RETURNING * INTO ia;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'RV409', MESSAGE = 'support_not_participating';
  END IF;
  RETURN ia;
END $$;

------------------------------------------------------------------------------
-- OD-03 and OD-36: reports belong to the agency that wrote them.
------------------------------------------------------------------------------
CREATE POLICY reports_draft ON public.reports FOR UPDATE TO rescuevision_app
  USING (status = 'DRAFT' AND (SELECT app.has_permission('report.generate'))
         AND incident_id = ANY ((SELECT app.active_incident_ids())::uuid[])
         AND EXISTS (SELECT FROM public.users u WHERE u.id = reports.generated_by
                       AND u.agency_id = (SELECT app.current_agency_id())))
  WITH CHECK (status IN ('DRAFT', 'PENDING_APPROVAL')
         AND EXISTS (SELECT FROM public.users u WHERE u.id = reports.generated_by
                       AND u.agency_id = (SELECT app.current_agency_id())));
ALTER POLICY reports_approve ON public.reports
  USING (incident_id = ANY ((SELECT app.active_incident_ids())::uuid[]) AND (SELECT app.has_permission('report.approve'))
         AND EXISTS (SELECT FROM public.users u WHERE u.id = reports.generated_by
                       AND u.agency_id = (SELECT app.current_agency_id())))
  WITH CHECK (incident_id = ANY ((SELECT app.active_incident_ids())::uuid[]) AND (SELECT app.has_permission('report.approve'))
         AND EXISTS (SELECT FROM public.users u WHERE u.id = reports.generated_by
                       AND u.agency_id = (SELECT app.current_agency_id())));
ALTER POLICY report_shares_share ON public.report_shares
  WITH CHECK ((SELECT app.has_permission('report.share')) AND shared_by = (SELECT app.current_user_id())
              AND EXISTS (SELECT FROM public.reports r JOIN public.users u ON u.id = r.generated_by
                           WHERE r.id = report_shares.report_id AND r.status = 'PUBLISHED'
                             AND u.agency_id = (SELECT app.current_agency_id())));

-- An author without report.approve writes the commentary and submits. The old
-- PDF no longer matches the text, so its references may be cleared, not set.
CREATE FUNCTION platform.guard_report_draft() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = platform, public, pg_temp AS $$
DECLARE
  free constant text[] := ARRAY['commentary', 'status', 'job_id', 'pdf_storage_key', 'html_storage_key'];
BEGIN
  IF nullif(current_setting('app.user_id', true), '') IS NULL OR app.has_permission('report.approve') THEN
    RETURN NEW;
  END IF;
  IF (to_jsonb(NEW) - free) IS DISTINCT FROM (to_jsonb(OLD) - free)
     OR NEW.status NOT IN ('DRAFT', 'PENDING_APPROVAL')
     OR (NEW.job_id IS DISTINCT FROM OLD.job_id AND NEW.job_id IS NOT NULL)
     OR (NEW.pdf_storage_key IS DISTINCT FROM OLD.pdf_storage_key AND NEW.pdf_storage_key IS NOT NULL)
     OR (NEW.html_storage_key IS DISTINCT FROM OLD.html_storage_key AND NEW.html_storage_key IS NOT NULL) THEN
    RAISE EXCEPTION USING ERRCODE = '42501',
      MESSAGE = 'Without report.approve only the commentary and the submission may change';
  END IF;
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION platform.guard_report_draft() FROM PUBLIC;
CREATE TRIGGER a_guard_draft BEFORE UPDATE ON public.reports
  FOR EACH ROW EXECUTE FUNCTION platform.guard_report_draft();

------------------------------------------------------------------------------
-- OD-06: the permission follows the kind of job. Unknown kinds are refused.
------------------------------------------------------------------------------
ALTER POLICY processing_jobs_request ON public.processing_jobs
  WITH CHECK (incident_id = ANY ((SELECT app.active_incident_ids())::uuid[])
              AND requested_by = (SELECT app.current_user_id())
              AND CASE job_type::text
                    WHEN 'REPORT' THEN (SELECT app.has_permission('report.generate'))
                    WHEN 'ROUTE'  THEN (SELECT app.has_permission('route.plan'))
                    WHEN 'ANALYZE'          THEN (SELECT app.has_permission('analysis.run'))
                    WHEN 'STITCH'           THEN (SELECT app.has_permission('analysis.run'))
                    WHEN 'EMBED'            THEN (SELECT app.has_permission('analysis.run'))
                    WHEN 'IMPORT_BUILDINGS' THEN (SELECT app.has_permission('analysis.run'))
                    WHEN 'IMPORT_ROADS'     THEN (SELECT app.has_permission('analysis.run'))
                    WHEN 'REGISTER_RASTER'  THEN (SELECT app.has_permission('analysis.run'))
                    ELSE false END);

------------------------------------------------------------------------------
-- OD-07: a person confirms or rejects a detection. What the model saw stays.
------------------------------------------------------------------------------
CREATE POLICY person_detections_review ON public.person_detections FOR UPDATE TO rescuevision_app
  USING ((SELECT app.has_permission('case.verify')) AND incident_id = ANY ((SELECT app.active_incident_ids())::uuid[]))
  WITH CHECK (review_status IN ('CONFIRMED', 'REJECTED') AND reviewed_by = (SELECT app.current_user_id()));
CREATE TRIGGER a_only_review BEFORE UPDATE ON public.person_detections
  FOR EACH ROW EXECUTE FUNCTION platform.only_columns('review_status', 'reviewed_by', 'reviewed_at', 'review_note');

------------------------------------------------------------------------------
-- OD-25: an uploader supplies a missing position or leaves an image out.
------------------------------------------------------------------------------
CREATE POLICY images_correct ON public.images FOR UPDATE TO rescuevision_app
  USING ((SELECT app.has_permission('imagery.upload'))
         AND EXISTS (SELECT FROM public.capture_sessions s WHERE s.id = images.session_id))
  WITH CHECK ((SELECT app.has_permission('imagery.upload'))
         AND EXISTS (SELECT FROM public.capture_sessions s WHERE s.id = images.session_id));
CREATE TRIGGER a_only_position BEFORE UPDATE ON public.images
  FOR EACH ROW EXECUTE FUNCTION platform.only_columns(
    'camera_position', 'altitude_agl_m', 'gps_accuracy_m', 'excluded', 'excluded_reason');

------------------------------------------------------------------------------
-- OD-26: a responder proposes a grade; a reviewer decides.
------------------------------------------------------------------------------
CREATE POLICY building_assessments_propose ON public.building_assessments FOR INSERT TO rescuevision_app
  WITH CHECK ((SELECT app.has_permission('assessment.propose')) AND method = 'FIELD_INSPECTION'
              AND NOT is_current AND review_status = 'PENDING' AND inference_run_id IS NULL
              AND assessed_by = (SELECT app.current_user_id())
              AND EXISTS (SELECT FROM public.buildings b WHERE b.id = building_assessments.building_id));

------------------------------------------------------------------------------
-- OD-33: a case points only at a building of its own incident.
------------------------------------------------------------------------------
CREATE FUNCTION platform.case_building_in_incident() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = platform, public, pg_temp AS $$
BEGIN
  IF NEW.building_id IS NOT NULL AND NOT EXISTS (
       SELECT FROM buildings b WHERE b.id = NEW.building_id AND b.incident_id = NEW.incident_id) THEN
    RAISE EXCEPTION USING ERRCODE = '23514', CONSTRAINT = 'assistance_cases_building_incident',
      MESSAGE = 'the building belongs to another incident';
  END IF;
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION platform.case_building_in_incident() FROM PUBLIC;
CREATE TRIGGER b_building_incident BEFORE INSERT OR UPDATE OF building_id, incident_id ON public.assistance_cases
  FOR EACH ROW EXECUTE FUNCTION platform.case_building_in_incident();

------------------------------------------------------------------------------
-- Privileges
------------------------------------------------------------------------------
REVOKE EXECUTE ON FUNCTION platform.run_hazard_engine(uuid, uuid, uuid), platform.road_effects(bigint, uuid, uuid),
  platform.register_citizen(text), app.evaluate_hazards_for(uuid, uuid),
  app.evaluate_hazards_near_asset(uuid, uuid), app.apply_road_observation(bigint, uuid),
  app.convert_citizen_request(uuid, text, uuid, public.hazard_type, smallint, integer, bigint, public.road_condition),
  app.withdraw_from_incident(uuid), platform.triage_unmatched_request(uuid, uuid, text, uuid),
  platform.citizen_history(uuid, timestamptz, uuid, integer),
  platform.set_citizen_blocked(uuid, boolean, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.evaluate_hazards_for(uuid, uuid),
  app.evaluate_hazards_near_asset(uuid, uuid), app.apply_road_observation(bigint, uuid),
  app.convert_citizen_request(uuid, text, uuid, public.hazard_type, smallint, integer, bigint, public.road_condition),
  app.withdraw_from_incident(uuid), platform.triage_unmatched_request(uuid, uuid, text, uuid),
  platform.citizen_history(uuid, timestamptz, uuid, integer),
  platform.set_citizen_blocked(uuid, boolean, text) TO rescuevision_app;

-- migrate:down
-- Forward only.
