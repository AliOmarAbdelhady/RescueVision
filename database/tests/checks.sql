-- Self-checks run by build.sh. Each block raises an exception on failure,
-- so a broken schema stops the build (psql ON_ERROR_STOP).

-- 1. Table count matches the design (56 logical tables, partitions excluded).
DO $$
DECLARE n int;
BEGIN
  SELECT count(*) INTO n FROM pg_class c JOIN pg_namespace ns ON ns.oid = c.relnamespace
  WHERE ns.nspname = 'public' AND c.relkind IN ('r','p') AND NOT c.relispartition
    AND c.relname <> 'spatial_ref_sys';
  IF n <> 56 THEN RAISE EXCEPTION 'expected 56 tables, found %', n; END IF;
END $$;

-- 2. Every geometry column has a GiST index.
DO $$
DECLARE missing text;
BEGIN
  SELECT string_agg(f_table_name || '.' || f_geometry_column, ', ') INTO missing
  FROM geometry_columns g
  WHERE f_table_schema = 'public'
    AND EXISTS (SELECT 1 FROM pg_class r WHERE r.relname = g.f_table_name
                AND r.relkind IN ('r', 'p') AND NOT r.relispartition)   -- tables only, not views/partitions
    AND NOT EXISTS (
      SELECT 1 FROM pg_index i
      JOIN pg_class t  ON t.oid = i.indrelid
      JOIN pg_class ix ON ix.oid = i.indexrelid
      JOIN pg_am am    ON am.oid = ix.relam
      JOIN pg_attribute att ON att.attrelid = t.oid AND att.attnum = ANY (i.indkey)
      WHERE t.relname = g.f_table_name AND att.attname = g.f_geometry_column AND am.amname = 'gist');
  IF missing IS NOT NULL THEN RAISE EXCEPTION 'geometry columns without GiST index: %', missing; END IF;
END $$;

-- 3. Report foreign-key columns that have no index starting with them (informational).
DO $$
DECLARE missing text;
BEGIN
  SELECT string_agg(c.conrelid::regclass || '(' || a.attname || ')', ', ' ORDER BY 1) INTO missing
  FROM pg_constraint c
  JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = c.conkey[1]
  JOIN pg_class t ON t.oid = c.conrelid
  WHERE c.contype = 'f' AND array_length(c.conkey, 1) = 1 AND NOT t.relispartition
    AND NOT EXISTS (SELECT 1 FROM pg_index i WHERE i.indrelid = c.conrelid AND i.indkey[0] = c.conkey[1]);
  IF missing IS NOT NULL THEN RAISE NOTICE 'FK columns without a leading index: %', missing; END IF;
END $$;

-- 4. Platform-admin rule is enforced.
DO $$
BEGIN
  BEGIN
    INSERT INTO users (agency_id, role_code, full_name, email, password_hash)
    VALUES (NULL, 'COMMANDER', 'x', 'should-fail@test.local', 'x');
    RAISE EXCEPTION 'CHECK users_platform_admin_has_no_agency did not fire';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
END $$;

-- 5. Mission assignment must target a team XOR a user.
DO $$
DECLARE m uuid;
BEGIN
  SELECT id INTO m FROM missions LIMIT 1;
  IF m IS NULL THEN RETURN; END IF;   -- reference-only build
  BEGIN
    INSERT INTO mission_assignments (mission_id) VALUES (m);
    RAISE EXCEPTION 'CHECK mission_assignments_team_xor_user did not fire';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
END $$;

-- 6. Demo scenario: Electrified Water fired, closed El-Nile Street and cut the route.
DO $$
DECLARE inc uuid; n_alert int; n_closed int; n_invalid int; n_notified int; n_reopened int; a uuid;
BEGIN
  SELECT id INTO inc FROM incidents WHERE code = 'INC-2026-0001';
  IF inc IS NULL THEN RETURN; END IF;   -- reference-only build

  SELECT count(*), min(ca.id::text)::uuid INTO n_alert, a
  FROM compound_alerts ca JOIN hazard_rules r ON r.id = ca.rule_id
  WHERE ca.incident_id = inc AND r.code = 'ELECTRIFIED_WATER' AND ca.status = 'ACTIVE';
  IF n_alert <> 1 THEN RAISE EXCEPTION 'expected 1 Electrified Water alert, found %', n_alert; END IF;

  SELECT count(*) INTO n_closed FROM alert_closed_segments WHERE alert_id = a;
  IF n_closed = 0 THEN RAISE EXCEPTION 'Electrified Water alert closed no roads'; END IF;

  SELECT count(*) INTO n_invalid FROM routes WHERE invalidated_by_alert_id = a AND status = 'INVALIDATED';
  IF n_invalid <> 1 THEN RAISE EXCEPTION 'expected the rescue route to be invalidated, found %', n_invalid; END IF;

  SELECT count(*) INTO n_notified FROM notifications WHERE alert_id = a;
  IF n_notified = 0 THEN RAISE EXCEPTION 'no responder was warned'; END IF;

  IF NOT EXISTS (SELECT 1 FROM compound_alerts ca JOIN hazard_rules r ON r.id = ca.rule_id
                 WHERE ca.incident_id = inc AND r.code = 'COLLAPSE_ON_ROAD') THEN
    RAISE EXCEPTION 'Falling-Debris Zone alert did not fire';
  END IF;

  -- Re-running the engine must not duplicate alerts (idempotent).
  PERFORM evaluate_hazard_rules(inc);
  SELECT count(*) INTO n_alert FROM compound_alerts WHERE incident_id = inc;
  IF n_alert <> 2 THEN RAISE EXCEPTION 'rule engine is not idempotent: % alerts', n_alert; END IF;

  -- Resolving re-opens the street, then we roll back so the demo stays "live".
  BEGIN
    n_reopened := resolve_compound_alert(a, NULL, 'power cut by utility');
    IF n_reopened <> n_closed THEN RAISE EXCEPTION 'reopened % of % segments', n_reopened, n_closed; END IF;
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'rollback-ok';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM <> 'rollback-ok' THEN RAISE; END IF;
  END;

  -- F1: cost range present for every assessed demo building.
  IF EXISTS (SELECT 1 FROM v_building_status WHERE incident_id = inc AND (cost_low IS NULL OR cost_high < cost_low)) THEN
    RAISE EXCEPTION 'missing or invalid cost estimate';
  END IF;

  -- Citizen request auto-matched to the incident by location.
  IF EXISTS (SELECT 1 FROM citizen_requests WHERE incident_id IS NULL) THEN
    RAISE EXCEPTION 'citizen request was not matched to an incident';
  END IF;

  -- Live map cache follows the newest ping.
  IF (SELECT count(*) FROM responder_last_positions) <> 2 THEN
    RAISE EXCEPTION 'responder_last_positions not maintained';
  END IF;

  RAISE NOTICE 'Demo checks passed: % roads closed, % route invalidated, % responders warned',
               n_closed, n_invalid, n_notified;
END $$;

-- 7. pgRouting can route on the graph (detour around the closed street).
DO $$
DECLARE inc uuid; src bigint; dst bigint; hops int;
BEGIN
  SELECT id INTO inc FROM incidents WHERE code = 'INC-2026-0001';
  IF inc IS NULL THEN RETURN; END IF;
  SELECT r.source INTO src FROM road_segments r WHERE r.incident_id = inc AND r.name = 'El-Nile Street' ORDER BY ST_XMin(r.geom) LIMIT 1;
  SELECT r.target INTO dst FROM road_segments r WHERE r.incident_id = inc AND r.name = 'El-Nile Street' ORDER BY ST_XMax(r.geom) DESC LIMIT 1;
  SELECT count(*) INTO hops FROM pgr_dijkstra(
    format('SELECT id, source, target, cost, reverse_cost FROM road_segments WHERE incident_id = %L', inc),
    src, dst, directed => true);
  IF hops = 0 THEN RAISE EXCEPTION 'pgRouting found no detour'; END IF;
  IF EXISTS (SELECT 1 FROM pgr_dijkstra(
               format('SELECT id, source, target, cost, reverse_cost FROM road_segments WHERE incident_id = %L', inc),
               src, dst, directed => true) d
             JOIN road_segments s ON s.id = d.edge WHERE s.condition = 'HAZARD_CLOSED') THEN
    RAISE EXCEPTION 'detour uses a hazard-closed road';
  END IF;
  RAISE NOTICE 'pgRouting detour found: % steps, avoiding closed roads', hops;
END $$;

-- 8. Security: roles, Row-Level Security, column guards, audit trail.
-- Runs inside one transaction that is rolled back, acting as the app roles.
BEGIN;

CREATE FUNCTION pg_temp.act_as(p_role text, p_email text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  EXECUTE 'RESET ROLE';
  PERFORM set_config('app.user_id', coalesce((SELECT id::text FROM users WHERE email = p_email), ''), true);
  EXECUTE format('SET LOCAL ROLE %I', p_role);
END $$;
GRANT EXECUTE ON FUNCTION pg_temp.act_as(text, text) TO PUBLIC;

-- An agency that has not joined the demo incident, with its commander.
INSERT INTO agencies (name, agency_type) VALUES ('Outsider Fire Brigade', 'FIRE');
INSERT INTO users (agency_id, role_code, full_name, email, password_hash, status)
SELECT id, 'COMMANDER', 'Outsider Chief', 'chief@outsider.test', 'x', 'ACTIVE'
FROM agencies WHERE name = 'Outsider Fire Brigade';
INSERT INTO citizens (phone) VALUES ('+20 100 000 9999');

DO $$
DECLARE n int; ok boolean;
BEGIN
  -- No session user: default deny.
  PERFORM pg_temp.act_as('rescuevision_app', NULL);
  IF (SELECT count(*) FROM incidents) + (SELECT count(*) FROM users) + (SELECT count(*) FROM buildings) <> 0 THEN
    RAISE EXCEPTION 'RLS: rescuevision_app without a session user can read data';
  END IF;

  -- Outsider agency sees no incident data and only its own people.
  PERFORM pg_temp.act_as('rescuevision_app', 'chief@outsider.test');
  IF (SELECT count(*) FROM incidents WHERE NOT is_historical) <> 0
     OR (SELECT count(*) FROM buildings) <> 0 OR (SELECT count(*) FROM assistance_cases) <> 0
     OR (SELECT count(*) FROM compound_alerts) <> 0 THEN
    RAISE EXCEPTION 'RLS: an agency outside the incident can see it';
  END IF;
  IF (SELECT count(*) FROM users) <> 1 THEN
    RAISE EXCEPTION 'RLS: outsider sees % users, expected only themself', (SELECT count(*) FROM users);
  END IF;

  -- Password hashes are not readable by the API role.
  BEGIN
    PERFORM password_hash FROM users LIMIT 1;
    RAISE EXCEPTION 'Privileges: rescuevision_app can read password hashes';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  -- Partitions cannot be read directly (they would bypass the parent's RLS).
  BEGIN
    PERFORM 1 FROM responder_positions_default LIMIT 1;
    RAISE EXCEPTION 'Privileges: rescuevision_app can read a partition directly';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  -- The rest of this block exercises the demo scenario; a reference-only build
  -- (build.sh --no-demo) stops here, after the checks above that need no demo rows.
  -- Look as the owner: under the outsider's role RLS would hide the demo incident.
  EXECUTE 'RESET ROLE';
  IF NOT EXISTS (SELECT 1 FROM incidents WHERE code = 'INC-2026-0001') THEN
    RAISE NOTICE 'Security checks: demo-scenario part skipped (reference-only build)';
    RETURN;
  END IF;

  -- A joined agency sees the incident and its data.
  PERFORM pg_temp.act_as('rescuevision_app', 'para1@ems.demo');
  IF (SELECT count(*) FROM incidents) = 0 OR (SELECT count(*) FROM buildings) = 0
     OR (SELECT count(*) FROM compound_alerts) = 0 THEN
    RAISE EXCEPTION 'RLS: a participating responder cannot see the incident';
  END IF;
  -- Notifications are private to their recipient.
  IF EXISTS (SELECT 1 FROM notifications WHERE user_id <> app.current_user_id()) THEN
    RAISE EXCEPTION 'RLS: a user can read someone else''s notifications';
  END IF;
  -- A field responder cannot open an incident.
  BEGIN
    INSERT INTO incidents (code, name, disaster_type, severity, lead_agency_id, area)
    VALUES ('X-1', 'x', 'EARTHQUAKE', 1, app.current_agency_id(),
            ST_Multi(ST_MakeEnvelope(31.23, 30.04, 31.24, 30.05, 4326)));
    RAISE EXCEPTION 'RLS: a field responder created an incident';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  -- Draft reports stay inside the authoring agency (GOV analyst wrote it).
  PERFORM pg_temp.act_as('rescuevision_app', 'chief@fire.demo');
  IF (SELECT count(*) FROM reports WHERE status = 'DRAFT') <> 0 THEN
    RAISE EXCEPTION 'RLS: another agency can read a draft report';
  END IF;
  PERFORM pg_temp.act_as('rescuevision_app', 'coordinator@gov.demo');
  IF (SELECT count(*) FROM reports WHERE status = 'DRAFT') = 0 THEN
    RAISE EXCEPTION 'RLS: the authoring agency cannot read its draft report';
  END IF;

  IF (SELECT count(*) FROM app.get_login('coordinator@gov.demo')) <> 1 THEN
    RAISE EXCEPTION 'app.get_login() does not find an active user';
  END IF;

  -- Platform Admin sees every incident and the audit trail.
  PERFORM pg_temp.act_as('rescuevision_app', 'admin@rescuevision.local');
  SELECT count(*) INTO n FROM incidents;
  IF n <> (SELECT count(*) FROM incidents) OR n = 0 OR NOT EXISTS (SELECT 1 FROM audit_log) THEN
    RAISE EXCEPTION 'RLS: platform admin cannot see all incidents / audit log';
  END IF;

  -- The read-only analytics role never sees citizens' identities.
  PERFORM pg_temp.act_as('rescuevision_readonly', NULL);
  IF (SELECT count(*) FROM buildings) = 0 THEN RAISE EXCEPTION 'rescuevision_readonly cannot read buildings'; END IF;
  BEGIN
    PERFORM 1 FROM citizens LIMIT 1;
    RAISE EXCEPTION 'Privileges: rescuevision_readonly can read citizens';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  EXECUTE 'RESET ROLE';
END $$;

-- Column guard: an assigned responder may change a mission's status, not its target.
DO $$
DECLARE m uuid;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM incidents WHERE code = 'INC-2026-0001') THEN RETURN; END IF;  -- reference-only build
  SELECT ma.mission_id INTO m FROM mission_assignments ma JOIN users u ON u.id = ma.user_id
  WHERE u.email = 'officer@police.demo' LIMIT 1;
  PERFORM pg_temp.act_as('rescuevision_app', 'officer@police.demo');
  UPDATE missions SET status = 'IN_PROGRESS' WHERE id = m;
  IF NOT FOUND THEN RAISE EXCEPTION 'RLS: assignee cannot update their mission status'; END IF;
  BEGIN
    UPDATE missions SET title = title || ' (edited)' WHERE id = m;
    RAISE EXCEPTION 'Column guard: responder retitled a mission';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  -- Role escalation through the self-update policy is blocked.
  BEGIN
    UPDATE users SET role_code = 'PLATFORM_ADMIN' WHERE id = app.current_user_id();
    RAISE EXCEPTION 'Column guard: user promoted themself';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  EXECUTE 'RESET ROLE';
  IF NOT EXISTS (SELECT 1 FROM audit_log WHERE entity_table = 'missions' AND action = 'UPDATE'
                 AND actor_user_id = (SELECT id FROM users WHERE email = 'officer@police.demo')) THEN
    RAISE EXCEPTION 'Audit: mission update was not logged with its actor';
  END IF;
END $$;

-- Citizens see only their own requests.
DO $$
DECLARE c uuid;
BEGIN
  SELECT id INTO c FROM citizens WHERE phone = '+20 100 000 9999';
  PERFORM pg_temp.act_as('rescuevision_citizen', NULL);
  PERFORM app.set_session_citizen(c);
  IF (SELECT count(*) FROM citizen_requests) <> 0 OR (SELECT count(*) FROM citizens) <> 1 THEN
    RAISE EXCEPTION 'RLS: a citizen can see other citizens'' data';
  END IF;
  BEGIN
    PERFORM 1 FROM buildings LIMIT 1;
    RAISE EXCEPTION 'Privileges: rescuevision_citizen can read operational data';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  EXECUTE 'RESET ROLE';
END $$;

-- The hazard engine works for a commander under RLS: resolve the alert, roads re-open.
DO $$
DECLARE a uuid; reopened int;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM incidents WHERE code = 'INC-2026-0001') THEN RETURN; END IF;  -- reference-only build
  SELECT id INTO a FROM compound_alerts WHERE title LIKE 'Electrified Water%' AND status <> 'RESOLVED' LIMIT 1;
  PERFORM pg_temp.act_as('rescuevision_app', 'chief@fire.demo');
  reopened := resolve_compound_alert(a, app.current_user_id(), 'RLS test');
  IF reopened = 0 THEN RAISE EXCEPTION 'Hazard engine under RLS reopened no roads'; END IF;
  PERFORM pg_temp.act_as('rescuevision_app', 'analyst@gov.demo');
  PERFORM evaluate_hazard_rules((SELECT id FROM incidents WHERE code = 'INC-2026-0001'));
  EXECUTE 'RESET ROLE';
  RAISE NOTICE 'Security checks passed: RLS isolation, column guards, audit, citizen channel, engine under RLS (% roads reopened)', reopened;
END $$;

-- Deleting an original with two duplicates must raise a RESTRICT violation.
DO $$
DECLARE
  citizen uuid;
  original uuid;
  old_duplicate uuid;
  new_duplicate uuid;
  point geometry := ST_SetSRID(ST_MakePoint(31.2, 30.0), 4326);
BEGIN
  INSERT INTO citizens (phone) VALUES ('+20 100 000 9091') RETURNING id INTO citizen;
  INSERT INTO citizen_requests (citizen_id, request_type, location)
    VALUES (citizen, 'HAZARD', point) RETURNING id INTO original;
  INSERT INTO citizen_requests (citizen_id, request_type, location, status, duplicate_of_id)
    VALUES (citizen, 'HAZARD', point, 'DUPLICATE', original) RETURNING id INTO old_duplicate;
  INSERT INTO citizen_requests (citizen_id, request_type, location, status, duplicate_of_id)
    VALUES (citizen, 'HAZARD', point, 'DUPLICATE', original) RETURNING id INTO new_duplicate;

  BEGIN
    DELETE FROM citizen_requests WHERE id = original;
    RAISE EXCEPTION 'Original citizen request deleted while duplicates still refer to it';
  EXCEPTION WHEN restrict_violation THEN NULL;
  END;

  UPDATE citizen_requests SET status = 'RECEIVED', duplicate_of_id = NULL
    WHERE id = old_duplicate;
  UPDATE citizen_requests SET duplicate_of_id = old_duplicate
    WHERE id = new_duplicate;
  DELETE FROM citizen_requests WHERE id = original;
  IF NOT FOUND OR NOT EXISTS (
    SELECT 1 FROM citizen_requests WHERE id = new_duplicate AND duplicate_of_id = old_duplicate
  ) THEN
    RAISE EXCEPTION 'Reassigning duplicates should allow deletion and preserve the new link';
  END IF;
END $$;

-- OD-08 hardening, with its own data (no demo rows needed): who may take on an
-- identity, and a user who is not ACTIVE is nobody.
DO $$
DECLARE
  ag uuid; live uuid; hist uuid; m uuid;
  u_active uuid; u_suspended uuid; u_invited uuid; u_deleted uuid;
  f text;
BEGIN
  EXECUTE 'RESET ROLE';
  PERFORM set_config('app.user_id', '', true);

  -- Privileges. Any role can call set_config() itself, so a helper a role may
  -- execute is a helper it can point at any user.
  -- Every app.* function, present and future: the citizen channel may execute only
  -- its own two, analytics none.
  FOR f IN SELECT p.oid::regprocedure::text FROM pg_proc p
           WHERE p.pronamespace = 'app'::regnamespace LOOP
    IF has_function_privilege('rescuevision_readonly', f, 'EXECUTE') THEN
      RAISE EXCEPTION 'OD-08: rescuevision_readonly may execute %', f;
    END IF;
    IF f NOT IN ('app.set_session_citizen(uuid)', 'app.current_citizen_id()')
       AND has_function_privilege('rescuevision_citizen', f, 'EXECUTE') THEN
      RAISE EXCEPTION 'OD-08: rescuevision_citizen may execute %', f;
    END IF;
  END LOOP;
  FOREACH f IN ARRAY ARRAY['app.set_session_user(uuid)', 'app.set_session_citizen(uuid)',
                           'app.respond_to_invitation(uuid, boolean)', 'app.get_login(citext)'] LOOP
    IF has_function_privilege('rescuevision_worker', f, 'EXECUTE') THEN
      RAISE EXCEPTION 'OD-08: the worker may execute %', f;
    END IF;
  END LOOP;
  IF has_function_privilege('rescuevision_readonly', 'app.set_session_citizen(uuid)', 'EXECUTE') THEN
    RAISE EXCEPTION 'OD-08: analytics may act as a citizen';
  END IF;
  FOREACH f IN ARRAY ARRAY['app.set_session_user(uuid)', 'app.get_login(citext)',
                           'app.respond_to_invitation(uuid, boolean)', 'app.has_permission(text)'] LOOP
    IF NOT has_function_privilege('rescuevision_app', f, 'EXECUTE') THEN
      RAISE EXCEPTION 'OD-08: the staff API lost %', f;
    END IF;
  END LOOP;
  IF NOT has_function_privilege('rescuevision_citizen', 'app.set_session_citizen(uuid)', 'EXECUTE')
     OR NOT has_function_privilege('rescuevision_citizen', 'app.current_citizen_id()', 'EXECUTE')
     OR NOT has_function_privilege('rescuevision_worker', 'app.has_permission(text)', 'EXECUTE') THEN
    RAISE EXCEPTION 'OD-08: the citizen channel or the worker lost a function it needs';
  END IF;

  -- Fixtures: one agency leading one live and one historical incident, four users.
  INSERT INTO agencies (name, agency_type) VALUES ('OD-08 Test Agency', 'EMS') RETURNING id INTO ag;
  INSERT INTO incidents (code, name, disaster_type, severity, lead_agency_id, area)
  VALUES ('OD08-LIVE', 'OD-08 live', 'FLOOD', 2, ag,
          ST_Multi(ST_MakeEnvelope(31.20, 30.00, 31.21, 30.01, 4326))) RETURNING id INTO live;
  INSERT INTO incidents (code, name, disaster_type, severity, lead_agency_id, area, is_historical)
  VALUES ('OD08-HIST', 'OD-08 historical', 'FLOOD', 2, ag,
          ST_Multi(ST_MakeEnvelope(31.20, 30.00, 31.21, 30.01, 4326)), true) RETURNING id INTO hist;
  INSERT INTO incident_agencies (incident_id, agency_id, participation, status, joined_at)
  VALUES (live, ag, 'LEAD', 'ACTIVE', now())
  ON CONFLICT (incident_id, agency_id) DO UPDATE SET status = 'ACTIVE';
  INSERT INTO users (agency_id, role_code, full_name, email, password_hash, status)
  VALUES (ag, 'FIELD_RESPONDER', 'Active', 'active@od08.test', 'x', 'ACTIVE') RETURNING id INTO u_active;
  INSERT INTO users (agency_id, role_code, full_name, email, password_hash, status)
  VALUES (ag, 'FIELD_RESPONDER', 'Suspended', 'suspended@od08.test', 'x', 'SUSPENDED') RETURNING id INTO u_suspended;
  INSERT INTO users (agency_id, role_code, full_name, email, password_hash, status)
  VALUES (ag, 'FIELD_RESPONDER', 'Invited', 'invited@od08.test', 'x', 'INVITED') RETURNING id INTO u_invited;
  INSERT INTO users (agency_id, role_code, full_name, email, password_hash, status, deleted_at)
  VALUES (ag, 'FIELD_RESPONDER', 'Deleted', 'deleted@od08.test', 'x', 'ACTIVE', now()) RETURNING id INTO u_deleted;
  INSERT INTO missions (incident_id, agency_id, code, title, mission_type)
  VALUES (live, ag, 'OD08-M1', 'OD-08 mission', 'DAMAGE_SURVEY') RETURNING id INTO m;

  -- Allowed: an active user is themself and sees the live and the historical incident.
  PERFORM pg_temp.act_as('rescuevision_app', 'active@od08.test');
  IF app.current_user_id() IS DISTINCT FROM u_active
     OR NOT EXISTS (SELECT 1 FROM incidents WHERE id = live)
     OR NOT EXISTS (SELECT 1 FROM incidents WHERE id = hist) THEN
    RAISE EXCEPTION 'OD-08: an active user lost access to their incidents';
  END IF;

  -- Denied: no user set sees no incident, not even a historical one.
  PERFORM pg_temp.act_as('rescuevision_app', NULL);
  IF EXISTS (SELECT 1 FROM incidents) THEN
    RAISE EXCEPTION 'OD-08: incidents are readable with no user set';
  END IF;

  -- Denied: suspended, invited and deleted users are nobody, even with their id set.
  FOREACH f IN ARRAY ARRAY['suspended@od08.test', 'invited@od08.test', 'deleted@od08.test'] LOOP
    PERFORM pg_temp.act_as('rescuevision_app', f);
    IF app.current_user_id() IS NOT NULL THEN
      RAISE EXCEPTION 'OD-08: app.current_user_id() returns the % user', f;
    END IF;
    IF EXISTS (SELECT 1 FROM incidents) OR EXISTS (SELECT 1 FROM users)
       OR EXISTS (SELECT 1 FROM missions) THEN
      RAISE EXCEPTION 'OD-08: the % user can still read data', f;
    END IF;
  END LOOP;

  -- The column guard still holds for a user who is set but not ACTIVE (tested as the
  -- owner, so RLS does not hide the row and only the trigger decides).
  EXECUTE 'RESET ROLE';
  PERFORM set_config('app.user_id', u_suspended::text, true);
  BEGIN
    UPDATE missions SET title = 'renamed by a suspended user' WHERE id = m;
    RAISE EXCEPTION 'OD-08: the column guard let a suspended user change a mission title';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  -- ...and the worker and migrations, with no user set, are not restricted by it.
  PERFORM set_config('app.user_id', '', true);
  EXECUTE 'SET LOCAL ROLE rescuevision_worker';
  UPDATE missions SET title = 'renamed by the worker' WHERE id = m;
  IF NOT FOUND THEN RAISE EXCEPTION 'OD-08: the worker cannot update a mission'; END IF;
  EXECUTE 'RESET ROLE';

  RAISE NOTICE 'OD-08 checks passed: least-privilege helpers; unset, suspended, invited and deleted users see nothing; column guard holds';
END $$;

ROLLBACK;

-- Step 1.3: migrations are recorded by dbmate outside `public`, and the
-- `platform` schema is closed to everyone but the roles that need it.
BEGIN;
DO $$
DECLARE
  r text;
  missing text;
BEGIN
  IF to_regclass('dbmate.schema_migrations') IS NULL THEN
    RAISE EXCEPTION 'Migrations: dbmate.schema_migrations is missing';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM dbmate.schema_migrations WHERE version = '20261214000100') THEN
    RAISE EXCEPTION 'Migrations: the platform schema migration is not recorded';
  END IF;

  IF to_regnamespace('platform') IS NULL THEN
    RAISE EXCEPTION 'Platform: schema platform is missing';
  END IF;
  IF has_schema_privilege('public', 'platform', 'USAGE')
     OR has_schema_privilege('public', 'platform', 'CREATE') THEN
    RAISE EXCEPTION 'Platform: PUBLIC may use or create in schema platform';
  END IF;
  FOREACH r IN ARRAY ARRAY['rescuevision_app', 'rescuevision_worker', 'rescuevision_citizen'] LOOP
    IF NOT has_schema_privilege(r, 'platform', 'USAGE') THEN
      RAISE EXCEPTION 'Platform: % cannot use schema platform', r;
    END IF;
  END LOOP;
  FOREACH r IN ARRAY ARRAY['rescuevision_app', 'rescuevision_worker', 'rescuevision_citizen',
                           'rescuevision_readonly'] LOOP
    IF has_schema_privilege(r, 'platform', 'CREATE') THEN
      RAISE EXCEPTION 'Platform: % may create objects in schema platform', r;
    END IF;
  END LOOP;
  IF has_schema_privilege('rescuevision_readonly', 'platform', 'USAGE') THEN
    RAISE EXCEPTION 'Platform: the read-only role can use schema platform';
  END IF;

  -- A function the owner creates in platform is not executable by any
  -- application role until a migration grants it (the default privilege).
  CREATE FUNCTION platform.zz_check_default_privilege() RETURNS int
    LANGUAGE sql SECURITY DEFINER SET search_path = platform, pg_temp AS 'SELECT 1';
  SELECT string_agg(x, ', ') INTO missing
  FROM unnest(ARRAY['rescuevision_app', 'rescuevision_worker', 'rescuevision_citizen',
                    'rescuevision_readonly']) AS x
  WHERE has_function_privilege(x, 'platform.zz_check_default_privilege()', 'EXECUTE');
  IF missing IS NOT NULL THEN
    RAISE EXCEPTION 'Platform: new functions are executable by default by %', missing;
  END IF;

  RAISE NOTICE 'Migration checks passed: dbmate table outside public; platform schema closed to PUBLIC and the read-only role';
END $$;
ROLLBACK;

-- Step 1.4, MIG-01 to MIG-03: event log, outbox and idempotency keys, each
-- allowed and denied per role, with their own data (no demo rows needed).
BEGIN;
CREATE FUNCTION pg_temp.act_as(p_role text, p_user uuid) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  EXECUTE 'RESET ROLE';
  PERFORM set_config('app.user_id', coalesce(p_user::text, ''), true);
  PERFORM set_config('app.citizen_id', '', true);
  EXECUTE format('SET LOCAL ROLE %I', p_role);
END $$;
GRANT EXECUTE ON FUNCTION pg_temp.act_as(text, uuid) TO PUBLIC;

DO $$
DECLARE
  ag uuid; other_ag uuid; partner_ag uuid; inc uuid; other_inc uuid; hist_inc uuid;
  u uuid; u2 uuid; cmd uuid; partner uuid; outsider uuid; suspended uuid; cit uuid; blocked_cit uuid;
  s1 bigint; s2 bigint; n int; f text; r text;
  aud constant jsonb := '[{"all": true}]';
  corr constant uuid := '00000000-0000-4000-8000-000000000001';
BEGIN
  EXECUTE 'RESET ROLE';
  INSERT INTO agencies (name, agency_type) VALUES ('MIG Test Agency', 'EMS') RETURNING id INTO ag;
  INSERT INTO agencies (name, agency_type) VALUES ('MIG Other Agency', 'FIRE') RETURNING id INTO other_ag;
  INSERT INTO incidents (code, name, disaster_type, severity, lead_agency_id, area)
  VALUES ('MIG-LIVE', 'MIG live', 'FLOOD', 2, ag,
          ST_Multi(ST_MakeEnvelope(31.20, 30.00, 31.21, 30.01, 4326))) RETURNING id INTO inc;
  INSERT INTO incidents (code, name, disaster_type, severity, lead_agency_id, area)
  VALUES ('MIG-OTHER', 'MIG other', 'FLOOD', 2, other_ag,
          ST_Multi(ST_MakeEnvelope(31.20, 30.00, 31.21, 30.01, 4326))) RETURNING id INTO other_inc;
  INSERT INTO incident_agencies (incident_id, agency_id, participation, status, joined_at)
  VALUES (inc, ag, 'LEAD', 'ACTIVE', now()), (other_inc, other_ag, 'LEAD', 'ACTIVE', now())
  ON CONFLICT (incident_id, agency_id) DO UPDATE SET status = 'ACTIVE';
  INSERT INTO users (agency_id, role_code, full_name, email, password_hash, status)
  VALUES (ag, 'FIELD_RESPONDER', 'Mig One', 'one@mig.test', 'x', 'ACTIVE') RETURNING id INTO u;
  INSERT INTO users (agency_id, role_code, full_name, email, password_hash, status)
  VALUES (ag, 'FIELD_RESPONDER', 'Mig Two', 'two@mig.test', 'x', 'ACTIVE') RETURNING id INTO u2;
  INSERT INTO users (agency_id, role_code, full_name, email, password_hash, status)
  VALUES (other_ag, 'COMMANDER', 'Mig Outsider', 'out@mig.test', 'x', 'ACTIVE') RETURNING id INTO outsider;
  INSERT INTO users (agency_id, role_code, full_name, email, password_hash, status)
  VALUES (ag, 'COMMANDER', 'Mig Commander', 'cmd@mig.test', 'x', 'ACTIVE') RETURNING id INTO cmd;
  INSERT INTO users (agency_id, role_code, full_name, email, password_hash, status)
  VALUES (ag, 'FIELD_RESPONDER', 'Mig Suspended', 'susp@mig.test', 'x', 'SUSPENDED') RETURNING id INTO suspended;
  INSERT INTO agencies (name, agency_type) VALUES ('MIG Partner Agency', 'POLICE') RETURNING id INTO partner_ag;
  INSERT INTO incident_agencies (incident_id, agency_id, participation, status, joined_at)
  VALUES (inc, partner_ag, 'SUPPORT', 'ACTIVE', now());
  INSERT INTO users (agency_id, role_code, full_name, email, password_hash, status)
  VALUES (partner_ag, 'FIELD_RESPONDER', 'Mig Partner', 'partner@mig.test', 'x', 'ACTIVE') RETURNING id INTO partner;
  INSERT INTO incidents (code, name, disaster_type, severity, lead_agency_id, area, is_historical)
  VALUES ('MIG-HIST', 'MIG historical', 'FLOOD', 2, other_ag,
          ST_Multi(ST_MakeEnvelope(31.20, 30.00, 31.21, 30.01, 4326)), true) RETURNING id INTO hist_inc;
  INSERT INTO citizens (phone) VALUES ('+20 100 000 7001') RETURNING id INTO cit;
  INSERT INTO citizens (phone, is_blocked, blocked_at, blocked_reason)
  VALUES ('+20 100 000 7002', true, now(), 'abuse') RETURNING id INTO blocked_cit;

  -- Function attributes and who may execute what.
  FOREACH f IN ARRAY ARRAY[
    'platform.append_event_system(uuid,text,bigint,jsonb,jsonb,uuid,uuid,timestamptz)',
    'platform.append_event(uuid,text,bigint,jsonb,jsonb,uuid,timestamptz)',
    'platform.append_event_worker(uuid,text,bigint,jsonb,jsonb,uuid,timestamptz)'] LOOP
    IF NOT (SELECT prosecdef AND proconfig @> ARRAY['search_path=platform, public, pg_temp']
            FROM pg_proc WHERE oid = f::regprocedure) THEN
      RAISE EXCEPTION 'MIG-01: % must be SECURITY DEFINER with a fixed search_path', f;
    END IF;
    FOREACH r IN ARRAY ARRAY['rescuevision_app', 'rescuevision_worker', 'rescuevision_citizen',
                             'rescuevision_readonly'] LOOP
      IF has_function_privilege(r, f, 'EXECUTE') <> (
           (f LIKE 'platform.append_event(%' AND r = 'rescuevision_app')
           OR (f LIKE 'platform.append_event_worker(%' AND r = 'rescuevision_worker')) THEN
        RAISE EXCEPTION 'MIG-01: wrong EXECUTE privilege on % for %', f, r;
      END IF;
    END LOOP;
  END LOOP;

  -- MIG-01 allowed: a member appends; cursors count up from 1; the actor is the user.
  PERFORM pg_temp.act_as('rescuevision_app', u);
  s1 := platform.append_event(inc, 'mission.created', 1, aud, '{"mission_id": "x"}', corr);
  s2 := platform.append_event(inc, 'mission.updated', 1,
                              ('[{"users": ["' || u2 || '"]}, {"permission": "case.verify"}]')::jsonb, '{}', corr);
  IF s1 <> 1 OR s2 <> 2 THEN RAISE EXCEPTION 'MIG-01: cursors % and %, expected 1 and 2', s1, s2; END IF;
  -- Event 2 is addressed to u2 and to case.verify holders, so u reads only event 1.
  IF (SELECT array_agg(seq ORDER BY seq) FROM platform.incident_events
      WHERE incident_id = inc AND actor_id = u) IS DISTINCT FROM ARRAY[1::bigint]
     OR (SELECT last_seq FROM platform.incident_event_counters WHERE incident_id = inc) <> 2 THEN
    RAISE EXCEPTION 'MIG-01: the member cannot read back its events with the actor set';
  END IF;

  -- The audience helpers: the staff API only (its read policy calls them with
  -- the reader's rights); the citizen trigger function: nobody.
  FOREACH f IN ARRAY ARRAY['platform.can_receive_event(jsonb)', 'platform.is_valid_audience(jsonb)',
                           'platform.citizen_request_incident_from_location()'] LOOP
    FOREACH r IN ARRAY ARRAY['rescuevision_app', 'rescuevision_worker', 'rescuevision_citizen',
                             'rescuevision_readonly'] LOOP
      IF has_function_privilege(r, f, 'EXECUTE')
         <> (r = 'rescuevision_app' AND f NOT LIKE '%incident_from_location%') THEN
        RAISE EXCEPTION 'MIG-01: wrong EXECUTE privilege on % for %', f, r;
      END IF;
    END LOOP;
  END LOOP;
  -- An audience of the wrong shape matches nobody, and never raises.
  IF platform.can_receive_event('{"all": true}')
     OR platform.can_receive_event(('[{"users": "' || u || '"}]')::jsonb)
     OR platform.can_receive_event('[{"agency": "not-a-uuid"}]')
     OR platform.can_receive_event(NULL) THEN
    RAISE EXCEPTION 'MIG-01: a malformed audience matched a user';
  END IF;

  -- MIG-01 denied: another incident; no user; direct writes; bad envelopes.
  BEGIN
    PERFORM platform.append_event(other_inc, 'mission.created', 1, aud, '{}', corr);
    RAISE EXCEPTION 'MIG-01: appended to an incident the user cannot see';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  IF EXISTS (SELECT 1 FROM platform.incident_events WHERE incident_id = other_inc) THEN
    RAISE EXCEPTION 'MIG-01: a user reads events of an incident they cannot see';
  END IF;
  BEGIN
    INSERT INTO platform.incident_events (incident_id, seq, type, schema_version, correlation_id, audience, payload)
    VALUES (inc, 99, 'x.y', 1, corr, aud, '{}');
    RAISE EXCEPTION 'MIG-01: the API inserted an event directly';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    UPDATE platform.incident_events SET payload = '{}' WHERE incident_id = inc;
    RAISE EXCEPTION 'MIG-01: the API updated an event';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    DELETE FROM platform.incident_events WHERE incident_id = inc;
    RAISE EXCEPTION 'MIG-01: the API deleted an event';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    UPDATE platform.incident_event_counters SET last_seq = 0;
    RAISE EXCEPTION 'MIG-01: the API moved a cursor';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  FOREACH f IN ARRAY ARRAY['[]', '[{"all": false}]', '[{"agency": "nope"}]', '[{"users": []}]',
                           '[{"all": true, "agency": "00000000-0000-4000-8000-000000000001"}]',
                           '{"all": true}', '[{"role": "COMMANDER"}]', '[{"users": "x"}]',
                           '[{"users": [1]}]', '[{"permission": "Case Verify"}]', '[["all"]]',
                           '"all"', 'null', '[{"agency": "00000000-0000-4000-8000-00000000000G"}]'] LOOP
    BEGIN
      PERFORM platform.append_event(inc, 'mission.created', 1, f::jsonb, '{}', corr);
      RAISE EXCEPTION 'MIG-01: accepted the audience %', f;
    EXCEPTION WHEN check_violation THEN NULL;
    END;
  END LOOP;
  BEGIN
    PERFORM platform.append_event(inc, 'Mission Created', 1, aud, '{}', corr);
    RAISE EXCEPTION 'MIG-01: accepted a malformed event type';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
  BEGIN
    PERFORM platform.append_event(inc, 'mission.created', 1, aud,
                                  jsonb_build_object('big', repeat('x', 20000)), corr);
    RAISE EXCEPTION 'MIG-01: accepted an oversized payload';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
  -- A rejected append leaves no gap: the next cursor is still 3.
  IF platform.append_event(inc, 'zone.changed', 1, aud, '{}', corr) <> 3 THEN
    RAISE EXCEPTION 'MIG-01: a failed append left a gap in the cursors';
  END IF;

  PERFORM pg_temp.act_as('rescuevision_app', NULL);
  IF EXISTS (SELECT 1 FROM platform.incident_events) THEN
    RAISE EXCEPTION 'MIG-01: events are readable with no user set';
  END IF;
  BEGIN
    PERFORM platform.append_event(inc, 'zone.changed', 1, aud, '{}', corr);
    RAISE EXCEPTION 'MIG-01: appended with no user set';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  -- Revoked membership: once the agency withdraws, its users see no events.
  EXECUTE 'RESET ROLE';
  UPDATE incident_agencies SET status = 'WITHDRAWN' WHERE incident_id = inc AND agency_id = ag;
  PERFORM pg_temp.act_as('rescuevision_app', u);
  IF EXISTS (SELECT 1 FROM platform.incident_events) THEN
    RAISE EXCEPTION 'MIG-01: a withdrawn agency still reads the incident''s events';
  END IF;
  BEGIN
    PERFORM platform.append_event(inc, 'zone.changed', 1, aud, '{}', corr);
    RAISE EXCEPTION 'MIG-01: a withdrawn agency appended an event';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  EXECUTE 'RESET ROLE';
  UPDATE incident_agencies SET status = 'ACTIVE' WHERE incident_id = inc AND agency_id = ag;

  -- The worker appends without an actor and reads everything; nobody else reads.
  PERFORM pg_temp.act_as('rescuevision_worker', NULL);
  s1 := platform.append_event_worker(other_inc, 'job.progress', 1, aud, '{}', corr);
  IF s1 <> 1 OR (SELECT actor_id FROM platform.incident_events WHERE incident_id = other_inc AND seq = 1) IS NOT NULL
     OR (SELECT count(*) FROM platform.incident_events WHERE incident_id IN (inc, other_inc)) <> 4 THEN
    RAISE EXCEPTION 'MIG-01: the worker append or read is wrong';
  END IF;
  FOREACH r IN ARRAY ARRAY['rescuevision_citizen', 'rescuevision_readonly'] LOOP
    PERFORM pg_temp.act_as(r, NULL);
    BEGIN
      PERFORM 1 FROM platform.incident_events;
      RAISE EXCEPTION 'MIG-01: % can read the event log', r;
    EXCEPTION WHEN insufficient_privilege THEN NULL;
    END;
  END LOOP;

  -- MIG-01 audience: the read policy shows an event only to its audience.
  EXECUTE 'RESET ROLE';
  DELETE FROM platform.incident_events WHERE incident_id = inc;
  PERFORM pg_temp.act_as('rescuevision_app', cmd);
  PERFORM platform.append_event(inc, 'report.updated', 1,
                                ('[{"agency": "' || ag || '"}]')::jsonb, '{}', corr);
  PERFORM platform.append_event(inc, 'mission.updated', 1,
                                ('[{"users": ["' || u2 || '"]}]')::jsonb, '{}', corr);
  PERFORM platform.append_event(inc, 'case.updated', 1, '[{"permission": "case.verify"}]', '{}', corr);
  PERFORM platform.append_event(inc, 'zone.changed', 1, aud, '{}', corr);
  FOR r, f IN SELECT * FROM (VALUES
      ('partner', 'zone.changed'),
      ('u', 'report.updated,zone.changed'),
      ('u2', 'mission.updated,report.updated,zone.changed'),
      ('cmd', 'case.updated,report.updated,zone.changed')) AS t(who, expected) LOOP
    PERFORM pg_temp.act_as('rescuevision_app',
      CASE r WHEN 'partner' THEN partner WHEN 'u' THEN u WHEN 'u2' THEN u2 ELSE cmd END);
    IF (SELECT string_agg(type, ',' ORDER BY type) FROM platform.incident_events WHERE incident_id = inc)
       IS DISTINCT FROM f THEN
      RAISE EXCEPTION 'MIG-01: % reads the wrong events: %', r,
        (SELECT string_agg(type, ',' ORDER BY type) FROM platform.incident_events WHERE incident_id = inc);
    END IF;
  END LOOP;
  -- Seeing a historical incident is not taking part in it.
  PERFORM pg_temp.act_as('rescuevision_app', u);
  IF NOT hist_inc = ANY (app.visible_incident_ids()) THEN
    RAISE EXCEPTION 'MIG-01: precondition: historical incidents are visible';
  END IF;
  BEGIN
    PERFORM platform.append_event(hist_inc, 'mission.created', 1, aud, '{}', corr);
    RAISE EXCEPTION 'MIG-01: appended to a historical incident the agency never joined';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  PERFORM pg_temp.act_as('rescuevision_app', suspended);
  BEGIN
    PERFORM platform.append_event(inc, 'mission.created', 1, aud, '{}', corr);
    RAISE EXCEPTION 'MIG-01: a suspended user appended an event';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  -- MIG-02 outbox: the API enqueues fresh rows and cannot read them back.
  PERFORM pg_temp.act_as('rescuevision_app', u);
  INSERT INTO platform.outbox (kind, payload) VALUES ('PUSH', '{"alert_id": "x"}');
  BEGIN
    PERFORM 1 FROM platform.outbox;
    RAISE EXCEPTION 'MIG-02: the API can read the outbox';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    INSERT INTO platform.outbox (kind, payload, dispatched_at) VALUES ('PUSH', '{}', now());
    RAISE EXCEPTION 'MIG-02: the API enqueued an already dispatched row';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    INSERT INTO platform.outbox (kind, payload) VALUES ('FAX', '{}');
    RAISE EXCEPTION 'MIG-02: accepted an unknown kind';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
  BEGIN
    INSERT INTO platform.outbox (kind, payload, created_at, available_at)
    VALUES ('JOB', '{}', '2000-01-01', '2000-01-01');
    RAISE EXCEPTION 'MIG-02: the API enqueued a backdated row';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    INSERT INTO platform.outbox (kind, payload, available_at) VALUES ('JOB', '{}', now() - interval '1 hour');
    RAISE EXCEPTION 'MIG-02: the API enqueued a row that jumps the queue';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    INSERT INTO platform.outbox (kind, payload, available_at) VALUES ('JOB', '{}', now() + interval '30 days');
    RAISE EXCEPTION 'MIG-02: the API enqueued a row due in a month';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  FOREACH r IN ARRAY ARRAY['none', 'suspended'] LOOP
    PERFORM pg_temp.act_as('rescuevision_app', CASE r WHEN 'suspended' THEN suspended END);
    BEGIN
      INSERT INTO platform.outbox (kind, payload) VALUES ('SMS', '{}');
      RAISE EXCEPTION 'MIG-02: the API enqueued with % user', r;
    EXCEPTION WHEN insufficient_privilege THEN NULL;
    END;
  END LOOP;
  PERFORM pg_temp.act_as('rescuevision_worker', NULL);
  PERFORM 1 FROM platform.outbox WHERE dispatched_at IS NULL FOR UPDATE SKIP LOCKED;
  UPDATE platform.outbox SET dispatched_at = now(), attempts = attempts + 1 WHERE kind = 'PUSH';
  IF NOT FOUND THEN RAISE EXCEPTION 'MIG-02: the worker cannot claim a row'; END IF;
  FOREACH r IN ARRAY ARRAY['rescuevision_citizen', 'rescuevision_readonly'] LOOP
    PERFORM pg_temp.act_as(r, NULL);
    BEGIN
      INSERT INTO platform.outbox (kind, payload) VALUES ('SMS', '{}');
      RAISE EXCEPTION 'MIG-02: % can write the outbox', r;
    EXCEPTION WHEN insufficient_privilege THEN NULL;
    END;
  END LOOP;

  -- MIG-03 idempotency keys: own keys only; one per (actor, operation, key).
  PERFORM pg_temp.act_as('rescuevision_app', u);
  INSERT INTO platform.idempotency_keys (actor_kind, actor_id, operation, key, request_hash, expires_at)
  VALUES ('USER', u, 'sos.raise', 'k-1', sha256('a'), now() + interval '7 days');
  BEGIN
    INSERT INTO platform.idempotency_keys (actor_kind, actor_id, operation, key, request_hash, expires_at)
    VALUES ('USER', u, 'sos.raise', 'k-1', sha256('b'), now() + interval '7 days');
    RAISE EXCEPTION 'MIG-03: a duplicate key was stored';
  EXCEPTION WHEN unique_violation THEN NULL;
  END;
  BEGIN
    INSERT INTO platform.idempotency_keys (actor_kind, actor_id, operation, key, request_hash, expires_at)
    VALUES ('USER', u2, 'sos.raise', 'k-2', sha256('a'), now() + interval '7 days');
    RAISE EXCEPTION 'MIG-03: a user stored a key for another user';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    INSERT INTO platform.idempotency_keys (actor_kind, actor_id, operation, key, request_hash, expires_at)
    VALUES ('USER', u, 'sos.raise', 'bad key with spaces', sha256('a'), now() + interval '7 days');
    RAISE EXCEPTION 'MIG-03: accepted a key with spaces';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
  BEGIN
    INSERT INTO platform.idempotency_keys (actor_kind, actor_id, operation, key, request_hash, expires_at)
    VALUES ('USER', u, 'sos.raise', 'k-long', sha256('a'), '2099-01-01');
    RAISE EXCEPTION 'MIG-03: a key was stored with a longer life';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    INSERT INTO platform.idempotency_keys (actor_kind, actor_id, operation, key, request_hash, status,
                                           response_status, expires_at)
    VALUES ('USER', u, 'sos.raise', 'k-done', sha256('a'), 'COMPLETED', 200, now() + interval '7 days');
    RAISE EXCEPTION 'MIG-03: a key was stored already completed';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  FOREACH f IN ARRAY ARRAY['request_hash = sha256(''x'')', 'expires_at = ''2099-01-01''',
                           'operation = ''other''', 'actor_id = actor_id'] LOOP
    BEGIN
      EXECUTE format('UPDATE platform.idempotency_keys SET %s WHERE key = %L', f, 'k-1');
      RAISE EXCEPTION 'MIG-03: the API changed a key with %', f;
    EXCEPTION WHEN insufficient_privilege THEN NULL;
    END;
  END LOOP;
  UPDATE platform.idempotency_keys SET status = 'COMPLETED', response_status = 201, response_body = '{}'
  WHERE key = 'k-1';
  IF NOT FOUND THEN RAISE EXCEPTION 'MIG-03: the owner of a key cannot complete it'; END IF;
  -- The answer is written once.
  UPDATE platform.idempotency_keys SET status = 'COMPLETED', response_status = 500, response_body = '{"x": 1}'
  WHERE key = 'k-1';
  IF FOUND OR (SELECT response_status FROM platform.idempotency_keys WHERE key = 'k-1') <> 201 THEN
    RAISE EXCEPTION 'MIG-03: a completed key was overwritten';
  END IF;
  PERFORM pg_temp.act_as('rescuevision_app', suspended);
  IF EXISTS (SELECT 1 FROM platform.idempotency_keys) THEN
    RAISE EXCEPTION 'MIG-03: a suspended user sees keys';
  END IF;
  PERFORM pg_temp.act_as('rescuevision_app', u2);
  IF EXISTS (SELECT 1 FROM platform.idempotency_keys) THEN
    RAISE EXCEPTION 'MIG-03: another user sees a key';
  END IF;
  PERFORM pg_temp.act_as('rescuevision_app', NULL);
  IF EXISTS (SELECT 1 FROM platform.idempotency_keys) THEN
    RAISE EXCEPTION 'MIG-03: keys are readable with no user set';
  END IF;
  EXECUTE 'RESET ROLE';
  PERFORM set_config('app.citizen_id', cit::text, true);
  EXECUTE 'SET LOCAL ROLE rescuevision_citizen';
  IF EXISTS (SELECT 1 FROM platform.idempotency_keys) THEN
    RAISE EXCEPTION 'MIG-03: a citizen sees a staff key';
  END IF;
  INSERT INTO platform.idempotency_keys (actor_kind, actor_id, operation, key, request_hash, expires_at)
  VALUES ('CITIZEN', cit, 'request.submit', 'k-1', sha256('a'), now() + interval '7 days');
  -- A citizen blocked while a request is in flight cannot complete its key.
  EXECUTE 'RESET ROLE';
  PERFORM set_config('app.citizen_id', '', true);
  UPDATE citizens SET is_blocked = true, blocked_at = now(), blocked_reason = 'abuse' WHERE id = cit;
  PERFORM set_config('app.citizen_id', cit::text, true);
  EXECUTE 'SET LOCAL ROLE rescuevision_citizen';
  UPDATE platform.idempotency_keys SET status = 'COMPLETED', response_status = 201, response_body = '{}'
  WHERE key = 'k-1';
  IF FOUND THEN RAISE EXCEPTION 'MIG-03: a blocked citizen completed a key'; END IF;
  EXECUTE 'RESET ROLE';
  PERFORM set_config('app.citizen_id', '', true);
  IF (SELECT status FROM platform.idempotency_keys WHERE actor_kind = 'CITIZEN' AND key = 'k-1') <> 'IN_PROGRESS' THEN
    RAISE EXCEPTION 'MIG-03: a blocked citizen''s key changed';
  END IF;
  UPDATE citizens SET is_blocked = false, blocked_at = NULL, blocked_reason = NULL WHERE id = cit;
  -- A blocked citizen neither stores nor reads keys.
  EXECUTE 'RESET ROLE';
  PERFORM set_config('app.citizen_id', blocked_cit::text, true);
  EXECUTE 'SET LOCAL ROLE rescuevision_citizen';
  BEGIN
    INSERT INTO platform.idempotency_keys (actor_kind, actor_id, operation, key, request_hash, expires_at)
    VALUES ('CITIZEN', blocked_cit, 'request.submit', 'k-b', sha256('a'), now() + interval '7 days');
    RAISE EXCEPTION 'MIG-03: a blocked citizen stored a key';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  -- The worker sees and deletes only expired keys.
  PERFORM pg_temp.act_as('rescuevision_worker', NULL);
  IF EXISTS (SELECT 1 FROM platform.idempotency_keys) THEN
    RAISE EXCEPTION 'MIG-03: the worker sees unexpired keys';
  END IF;
  EXECUTE 'RESET ROLE';
  UPDATE platform.idempotency_keys SET created_at = now() - interval '8 days', expires_at = now() - interval '1 day'
  WHERE actor_kind = 'USER';
  PERFORM pg_temp.act_as('rescuevision_worker', NULL);
  DELETE FROM platform.idempotency_keys;
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> 1 THEN RAISE EXCEPTION 'MIG-03: the worker deleted % keys, expected the 1 expired', n; END IF;
  PERFORM pg_temp.act_as('rescuevision_readonly', NULL);
  BEGIN
    PERFORM 1 FROM platform.idempotency_keys;
    RAISE EXCEPTION 'MIG-03: analytics can read idempotency keys';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  EXECUTE 'RESET ROLE';

  RAISE NOTICE 'Platform table checks passed: event log, outbox and idempotency keys, allowed and denied per role';
END $$;
ROLLBACK;

-- Step 1.4, MIG-04: staff sign-in. Times are moved by the owner (now() is fixed
-- inside one transaction), so expiry is proved both ways without waiting.
BEGIN;
CREATE FUNCTION pg_temp.act_as(p_role text, p_user uuid) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  EXECUTE 'RESET ROLE';
  PERFORM set_config('app.user_id', coalesce(p_user::text, ''), true);
  EXECUTE format('SET LOCAL ROLE %I', p_role);
END $$;
GRANT EXECUTE ON FUNCTION pg_temp.act_as(text, uuid) TO PUBLIC;
CREATE FUNCTION pg_temp.h(p text) RETURNS text LANGUAGE sql AS $$ SELECT encode(sha256(p::bytea), 'hex') $$;
GRANT EXECUTE ON FUNCTION pg_temp.h(text) TO PUBLIC;

DO $$
DECLARE
  ag uuid; other_ag uuid; resp uuid; admin uuid; invited uuid; invited2 uuid; padmin uuid;
  outsider uuid; suspended uuid; ts timestamptz;
  web uuid; mob uuid; mob2 uuid; mob3 uuid; tok uuid; n bigint; f text; r text; ok boolean;
  st record;
  pw constant text := '$argon2id$v=19$m=19456,t=2,p=1$c2FsdHNhbHRzYWx0$' || repeat('h', 43);
  citizen_grants constant text[] := ARRAY[
    'platform.issue_citizen_otp(uuid,text,inet,bytea)',
    'platform.verify_citizen_otp(uuid,text,bytea,text)',
    'platform.resolve_citizen_session(uuid,text)'];
  worker_grants constant text[] := ARRAY[
    'platform.expire_incident_assignments()', 'platform.job_authorized(uuid)',
    'platform.may_notify(uuid,uuid,uuid)',
    'platform.purge_expired_data(timestamp with time zone)'];
  granted constant text[] := citizen_grants || worker_grants || ARRAY[
    'platform.mfa_enabled(uuid)', 'platform.mfa_setup(uuid,bytea)',
    'platform.mfa_enable(uuid,bigint,text[])', 'platform.mfa_open(uuid,text)',
    'platform.mfa_advance(uuid,text,bigint,text)',
    'platform.write_security_audit(text,uuid,jsonb)', 'platform.login_state(uuid)',
    'platform.record_login_result(uuid,boolean)', 'platform.create_session(uuid,text,text,text,text)',
    'platform.resolve_session(uuid,text)', 'platform.rotate_session(uuid,text,text,text)',
    'platform.revoke_session(uuid)', 'platform.revoke_user_sessions(uuid)',
    'platform.issue_action_token(uuid,text,text)', 'platform.accept_invitation(uuid,text,text)',
    'platform.reset_password(uuid,text,text)', 'platform.session_is_live(uuid)',
    'platform.suspend_user(uuid)', 'platform.reactivate_user(uuid)',
    'platform.set_change_note(text)',
    'platform.assign_to_incident(uuid,uuid,boolean,timestamp with time zone)',
    'platform.revoke_incident_assignment(uuid,uuid,bigint,text)',
    'platform.answer_incident_assignment(uuid,bigint,boolean)', 'platform.my_invitations()',
    'platform.answer_agency_invitation(uuid,uuid,bigint,boolean)',
    'platform.staff_without_access(uuid,uuid,uuid)',
    'platform.declare_incident(text,text,disaster_type,smallint,geometry)',
    'platform.incident_overlap(geometry)', 'platform.reopen_declined_mission(uuid)',
    'platform.triage_unmatched_request(uuid,uuid,text,uuid)',
    'platform.citizen_history(uuid,timestamp with time zone,uuid,integer)',
    'platform.set_citizen_blocked(uuid,boolean,text)',
    'platform.apply_utility_power_states(text,text,uuid,jsonb)'];
BEGIN
  EXECUTE 'RESET ROLE';
  INSERT INTO agencies (name, agency_type) VALUES ('MIG04 Agency', 'EMS') RETURNING id INTO ag;
  INSERT INTO agencies (name, agency_type) VALUES ('MIG04 Other', 'FIRE') RETURNING id INTO other_ag;
  INSERT INTO users (agency_id, role_code, full_name, email, password_hash, status)
  VALUES (ag, 'FIELD_RESPONDER', 'R', 'resp@mig04.test', 'x', 'ACTIVE') RETURNING id INTO resp;
  INSERT INTO users (agency_id, role_code, full_name, email, password_hash, status)
  VALUES (ag, 'AGENCY_ADMIN', 'A', 'admin@mig04.test', 'x', 'ACTIVE') RETURNING id INTO admin;
  INSERT INTO users (agency_id, role_code, full_name, email, password_hash, status)
  VALUES (ag, 'FIELD_RESPONDER', 'I', 'invited@mig04.test', 'x', 'INVITED') RETURNING id INTO invited;
  INSERT INTO users (agency_id, role_code, full_name, email, password_hash, status)
  VALUES (other_ag, 'AGENCY_ADMIN', 'O', 'out@mig04.test', 'x', 'ACTIVE') RETURNING id INTO outsider;
  INSERT INTO users (agency_id, role_code, full_name, email, password_hash, status)
  VALUES (ag, 'FIELD_RESPONDER', 'S', 'susp@mig04.test', 'x', 'SUSPENDED') RETURNING id INTO suspended;
  INSERT INTO users (agency_id, role_code, full_name, email, password_hash, status)
  VALUES (ag, 'FIELD_RESPONDER', 'I2', 'invited2@mig04.test', 'x', 'INVITED') RETURNING id INTO invited2;
  INSERT INTO users (agency_id, role_code, full_name, email, password_hash, status)
  VALUES (NULL, 'PLATFORM_ADMIN', 'P', 'padmin@mig04.test', 'x', 'ACTIVE') RETURNING id INTO padmin;

  -- Every function is SECURITY DEFINER with a fixed search_path, executable by
  -- its named API role only. The helpers are executable by nobody.
  FOR f IN SELECT p.oid::regprocedure::text FROM pg_proc p
           WHERE p.pronamespace = 'platform'::regnamespace
             AND p.proname NOT IN ('append_event', 'append_event_worker', 'append_event_system',
                                   'is_valid_audience', 'can_receive_event',
                                   'notice_readable', 'event_subject_readable',
                                   'citizen_request_incident_from_location') LOOP
    FOREACH r IN ARRAY ARRAY['rescuevision_app', 'rescuevision_worker', 'rescuevision_citizen',
                             'rescuevision_readonly'] LOOP
      IF has_function_privilege(r, f, 'EXECUTE') <> (f = ANY (granted) AND
        r = CASE WHEN f = ANY (citizen_grants) THEN 'rescuevision_citizen'
                 WHEN f = ANY (worker_grants) THEN 'rescuevision_worker' ELSE 'rescuevision_app' END) THEN
        RAISE EXCEPTION 'MIG-04: wrong EXECUTE privilege on % for %', f, r;
      END IF;
      IF has_function_privilege(r, f, 'EXECUTE WITH GRANT OPTION') IS DISTINCT FROM false THEN
        RAISE EXCEPTION 'MIG-04: unexpected EXECUTE grant option on % for %', f, r;
      END IF;
    END LOOP;
    IF f = ANY (granted) AND NOT (SELECT prosecdef AND proconfig @> ARRAY['search_path=platform, public, pg_temp']
                                  FROM pg_proc WHERE oid = f::regprocedure) THEN
      RAISE EXCEPTION 'MIG-04: % must be SECURITY DEFINER with a fixed search_path', f;
    END IF;
  END LOOP;

  -- Lockout: nine failures leave the account open, the tenth locks it.
  PERFORM pg_temp.act_as('rescuevision_app', NULL);
  FOR i IN 1..8 LOOP PERFORM platform.record_login_result(resp, false); END LOOP;
  SELECT * INTO st FROM platform.record_login_result(resp, false);
  IF st.just_locked THEN RAISE EXCEPTION 'MIG-04: the ninth failure reported a lock'; END IF;
  SELECT * INTO st FROM platform.login_state(resp);
  IF st.failed_logins <> 9 OR st.locked_until IS NOT NULL THEN RAISE EXCEPTION 'MIG-04: locked too early'; END IF;
  SELECT * INTO st FROM platform.record_login_result(resp, false);
  IF st.locked_until IS NULL THEN RAISE EXCEPTION 'MIG-04: ten failures did not lock the account'; END IF;
  IF st.just_locked IS NOT TRUE THEN RAISE EXCEPTION 'MIG-04: the locking failure did not say so'; END IF;
  -- A failure while locked changes nothing and does not report a new lock.
  SELECT * INTO st FROM platform.record_login_result(resp, false);
  IF st.just_locked OR st.locked_until IS NULL THEN
    RAISE EXCEPTION 'MIG-04: a failure while locked reported a new lock: %', row_to_json(st);
  END IF;
  BEGIN
    PERFORM platform.create_session(resp, 'WEB', pg_temp.h('w'), NULL, 'test');
    RAISE EXCEPTION 'MIG-04: a locked account got a session';
  EXCEPTION WHEN invalid_authorization_specification THEN NULL;
  END;
  -- The lock lapses after its time; a success then clears the counter.
  EXECUTE 'RESET ROLE';
  UPDATE platform.user_security SET locked_until = now() - interval '1 second' WHERE user_id = resp;
  PERFORM pg_temp.act_as('rescuevision_app', NULL);
  SELECT * INTO st FROM platform.record_login_result(resp, true);
  IF st.failed_logins <> 0 OR st.locked_until IS NOT NULL THEN RAISE EXCEPTION 'MIG-04: success did not reset'; END IF;

  -- The API never reads or writes session, lockout or token rows directly.
  BEGIN
    PERFORM access_token_hash FROM platform.staff_sessions;
    RAISE EXCEPTION 'MIG-04: the API can read a token hash';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  FOREACH f IN ARRAY ARRAY[
    'INSERT INTO platform.staff_sessions (user_id, client_kind, family_id, access_token_hash, access_expires_at, idle_expires_at, expires_at) VALUES (''' || resp || ''', ''WEB'', uuidv7(), ''' || pg_temp.h('x') || ''', now() + interval ''1 hour'', now() + interval ''1 hour'', now() + interval ''1 hour'')',
    'UPDATE platform.staff_sessions SET revoked_at = NULL',
    'DELETE FROM platform.staff_sessions',
    'SELECT 1 FROM platform.user_security',
    'UPDATE platform.user_security SET locked_until = NULL',
    'SELECT 1 FROM platform.user_action_tokens'] LOOP
    BEGIN
      EXECUTE f;
      RAISE EXCEPTION 'MIG-04: the API ran: %', f;
    EXCEPTION WHEN insufficient_privilege THEN NULL;
    END;
  END LOOP;

  -- Web session: resolves; wrong secret, revoked, idle, absolute expiry, suspended do not.
  SELECT session_id INTO web FROM platform.create_session(resp, 'WEB', pg_temp.h('w'), NULL, 'browser');
  IF (SELECT user_id FROM platform.resolve_session(web, pg_temp.h('w'))) IS DISTINCT FROM resp THEN
    RAISE EXCEPTION 'MIG-04: a fresh web session does not resolve';
  END IF;
  IF EXISTS (SELECT 1 FROM platform.resolve_session(web, pg_temp.h('wrong'))) THEN
    RAISE EXCEPTION 'MIG-04: a wrong secret resolved';
  END IF;
  BEGIN
    PERFORM platform.create_session(resp, 'WEB', pg_temp.h('w2'), pg_temp.h('r'), 'browser');
    RAISE EXCEPTION 'MIG-04: a web session took a refresh token';
  EXCEPTION WHEN invalid_parameter_value THEN NULL;
  END;
  -- Idle: one second left resolves and slides the window; one second past does not.
  EXECUTE 'RESET ROLE';
  UPDATE platform.staff_sessions SET idle_expires_at = now() + interval '1 second',
         last_seen_at = now() - interval '29 minutes 59 seconds' WHERE id = web;
  PERFORM pg_temp.act_as('rescuevision_app', NULL);
  IF NOT EXISTS (SELECT 1 FROM platform.resolve_session(web, pg_temp.h('w'))) THEN
    RAISE EXCEPTION 'MIG-04: a web session with time left did not resolve';
  END IF;
  EXECUTE 'RESET ROLE';
  IF (SELECT idle_expires_at FROM platform.staff_sessions WHERE id = web) <> now() + interval '30 minutes' THEN
    RAISE EXCEPTION 'MIG-04: using a web session did not slide its idle window';
  END IF;
  -- Absolute: sliding never passes the 12-hour limit.
  UPDATE platform.staff_sessions SET expires_at = now() + interval '10 minutes',
         access_expires_at = now() + interval '10 minutes', idle_expires_at = now() + interval '5 minutes',
         last_seen_at = now() - interval '2 minutes' WHERE id = web;
  PERFORM pg_temp.act_as('rescuevision_app', NULL);
  PERFORM platform.resolve_session(web, pg_temp.h('w'));
  EXECUTE 'RESET ROLE';
  IF (SELECT idle_expires_at FROM platform.staff_sessions WHERE id = web) <> now() + interval '10 minutes' THEN
    RAISE EXCEPTION 'MIG-04: sliding moved the idle window past the absolute expiry';
  END IF;
  UPDATE platform.staff_sessions SET idle_expires_at = now() - interval '1 second' WHERE id = web;
  PERFORM pg_temp.act_as('rescuevision_app', NULL);
  IF EXISTS (SELECT 1 FROM platform.resolve_session(web, pg_temp.h('w'))) THEN
    RAISE EXCEPTION 'MIG-04: an idle web session resolved';
  END IF;
  EXECUTE 'RESET ROLE';
  UPDATE platform.staff_sessions SET idle_expires_at = now() + interval '10 minutes' WHERE id = web;
  UPDATE users SET status = 'SUSPENDED' WHERE id = resp;
  PERFORM pg_temp.act_as('rescuevision_app', NULL);
  IF EXISTS (SELECT 1 FROM platform.resolve_session(web, pg_temp.h('w'))) THEN
    RAISE EXCEPTION 'MIG-04: a suspended user''s session resolved';
  END IF;
  BEGIN
    PERFORM platform.create_session(suspended, 'WEB', pg_temp.h('s'), NULL, NULL);
    RAISE EXCEPTION 'MIG-04: a suspended user got a session';
  EXCEPTION WHEN invalid_authorization_specification THEN NULL;
  END;
  EXECUTE 'RESET ROLE';
  UPDATE users SET status = 'ACTIVE' WHERE id = resp;

  -- Mobile: rotation gives a new pair; reusing the old refresh token revokes the family.
  PERFORM pg_temp.act_as('rescuevision_app', NULL);
  SELECT session_id INTO mob FROM platform.create_session(resp, 'MOBILE', pg_temp.h('a1'), pg_temp.h('r1'), 'phone');
  SELECT session_id INTO mob2 FROM platform.rotate_session(mob, pg_temp.h('r1'), pg_temp.h('a2'), pg_temp.h('r2'));
  IF mob2 IS NULL OR EXISTS (SELECT 1 FROM platform.resolve_session(mob, pg_temp.h('a1')))
     OR NOT EXISTS (SELECT 1 FROM platform.resolve_session(mob2, pg_temp.h('a2'))) THEN
    RAISE EXCEPTION 'MIG-04: rotation did not replace the old pair';
  END IF;
  IF NOT (SELECT reused FROM platform.rotate_session(mob, pg_temp.h('r1'), pg_temp.h('a3'), pg_temp.h('r3'))) THEN
    RAISE EXCEPTION 'MIG-04: reusing a rotated refresh token was not detected';
  END IF;
  IF EXISTS (SELECT 1 FROM platform.resolve_session(mob2, pg_temp.h('a2'))) THEN
    RAISE EXCEPTION 'MIG-04: refresh-token reuse left the family signed in';
  END IF;
  IF EXISTS (SELECT 1 FROM platform.rotate_session(mob2, pg_temp.h('wrong'), pg_temp.h('a4'), pg_temp.h('r4'))) THEN
    RAISE EXCEPTION 'MIG-04: a wrong refresh token rotated';
  END IF;
  -- Access tokens expire after 15 minutes even while the refresh token lives.
  SELECT session_id INTO mob FROM platform.create_session(resp, 'MOBILE', pg_temp.h('a5'), pg_temp.h('r5'), 'phone');
  EXECUTE 'RESET ROLE';
  UPDATE platform.staff_sessions SET access_expires_at = now() - interval '1 second' WHERE id = mob;
  PERFORM pg_temp.act_as('rescuevision_app', NULL);
  IF EXISTS (SELECT 1 FROM platform.resolve_session(mob, pg_temp.h('a5'))) THEN
    RAISE EXCEPTION 'MIG-04: an expired access token resolved';
  END IF;

  -- Signing out with a rotated session ends its successor too (the family).
  SELECT session_id INTO mob FROM platform.create_session(resp, 'MOBILE', pg_temp.h('f1'), pg_temp.h('g1'), 'phone');
  SELECT session_id INTO mob2 FROM platform.rotate_session(mob, pg_temp.h('g1'), pg_temp.h('f2'), pg_temp.h('g2'));
  PERFORM pg_temp.act_as('rescuevision_app', resp);
  PERFORM platform.revoke_session(mob);
  PERFORM pg_temp.act_as('rescuevision_app', NULL);
  IF EXISTS (SELECT 1 FROM platform.resolve_session(mob2, pg_temp.h('f2'))) THEN
    RAISE EXCEPTION 'MIG-04: signing out left the rotated session signed in';
  END IF;

  -- Sign-out: own session only.
  SELECT session_id INTO web FROM platform.create_session(resp, 'WEB', pg_temp.h('w9'), NULL, NULL);
  PERFORM pg_temp.act_as('rescuevision_app', outsider);
  IF platform.revoke_session(web) THEN RAISE EXCEPTION 'MIG-04: a user ended someone else''s session'; END IF;
  PERFORM pg_temp.act_as('rescuevision_app', resp);
  IF NOT platform.revoke_session(web) THEN RAISE EXCEPTION 'MIG-04: a user cannot sign out'; END IF;
  IF (SELECT count(*) FROM platform.staff_sessions) = 0 THEN
    RAISE EXCEPTION 'MIG-04: a user cannot list their own sessions';
  END IF;
  PERFORM pg_temp.act_as('rescuevision_app', outsider);
  IF EXISTS (SELECT 1 FROM platform.staff_sessions) THEN
    RAISE EXCEPTION 'MIG-04: a user sees another user''s sessions';
  END IF;

  -- Revoke everything: another agency's admin no; a responder for a colleague no; own admin yes.
  BEGIN
    PERFORM platform.revoke_user_sessions(resp);
    RAISE EXCEPTION 'MIG-04: another agency''s admin revoked sessions';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  PERFORM pg_temp.act_as('rescuevision_app', suspended);
  BEGIN
    PERFORM platform.revoke_user_sessions(resp);
    RAISE EXCEPTION 'MIG-04: a user who is not active revoked sessions';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  PERFORM pg_temp.act_as('rescuevision_app', admin);
  IF platform.revoke_user_sessions(resp) < 1 THEN RAISE EXCEPTION 'MIG-04: the agency admin revoked nothing'; END IF;

  -- Invitation: only someone who manages the user; single use; wrong secret refused.
  PERFORM pg_temp.act_as('rescuevision_app', resp);
  BEGIN
    PERFORM platform.issue_action_token(invited, 'INVITE', pg_temp.h('inv'));
    RAISE EXCEPTION 'MIG-04: a responder issued an invitation';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  PERFORM pg_temp.act_as('rescuevision_app', outsider);
  BEGIN
    PERFORM platform.issue_action_token(invited, 'INVITE', pg_temp.h('inv'));
    RAISE EXCEPTION 'MIG-04: another agency''s admin issued an invitation';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  PERFORM pg_temp.act_as('rescuevision_app', admin);
  SELECT token_id INTO tok FROM platform.issue_action_token(invited, 'INVITE', pg_temp.h('inv'));
  PERFORM pg_temp.act_as('rescuevision_app', NULL);
  IF platform.accept_invitation(tok, pg_temp.h('nope'), pw) IS NOT NULL THEN
    RAISE EXCEPTION 'MIG-04: an invitation accepted a wrong secret';
  END IF;
  BEGIN
    PERFORM platform.accept_invitation(tok, pg_temp.h('inv'), 'plain-text-password');
    RAISE EXCEPTION 'MIG-04: a password that is not an Argon2id hash was stored';
  EXCEPTION WHEN invalid_parameter_value THEN NULL;
  END;
  IF platform.accept_invitation(tok, pg_temp.h('inv'), pw) IS DISTINCT FROM invited THEN
    RAISE EXCEPTION 'MIG-04: a valid invitation was refused';
  END IF;
  IF platform.accept_invitation(tok, pg_temp.h('inv'), pw) IS NOT NULL THEN
    RAISE EXCEPTION 'MIG-04: an invitation was used twice';
  END IF;
  EXECUTE 'RESET ROLE';
  IF (SELECT status FROM users WHERE id = invited) <> 'ACTIVE'
     OR (SELECT password_hash FROM users WHERE id = invited) <> pw THEN
    RAISE EXCEPTION 'MIG-04: accepting an invitation did not activate the user';
  END IF;

  -- Password reset: before sign-in; ends every session and clears the lockout; expires.
  PERFORM pg_temp.act_as('rescuevision_app', NULL);
  PERFORM platform.create_session(resp, 'WEB', pg_temp.h('w10'), NULL, NULL);
  PERFORM platform.record_login_result(resp, false);
  SELECT token_id INTO tok FROM platform.issue_action_token(resp, 'PASSWORD_RESET', pg_temp.h('rst'));
  EXECUTE 'RESET ROLE';
  UPDATE platform.user_action_tokens SET expires_at = now() - interval '1 second',
         created_at = now() - interval '31 minutes' WHERE id = tok;
  PERFORM pg_temp.act_as('rescuevision_app', NULL);
  IF platform.reset_password(tok, pg_temp.h('rst'), pw) IS NOT NULL THEN
    RAISE EXCEPTION 'MIG-04: an expired reset token worked';
  END IF;
  SELECT token_id INTO tok FROM platform.issue_action_token(resp, 'PASSWORD_RESET', pg_temp.h('rst2'));
  IF platform.reset_password(tok, pg_temp.h('rst2'), pw) IS DISTINCT FROM resp THEN
    RAISE EXCEPTION 'MIG-04: a valid reset token was refused';
  END IF;
  EXECUTE 'RESET ROLE';
  IF EXISTS (SELECT 1 FROM platform.staff_sessions WHERE user_id = resp AND revoked_at IS NULL)
     OR (SELECT failed_logins FROM platform.user_security WHERE user_id = resp) <> 0 THEN
    RAISE EXCEPTION 'MIG-04: a password reset left sessions open or the counter set';
  END IF;
  PERFORM pg_temp.act_as('rescuevision_app', NULL);
  BEGIN
    PERFORM platform.issue_action_token(suspended, 'PASSWORD_RESET', pg_temp.h('rst3'));
    RAISE EXCEPTION 'MIG-04: a suspended user got a reset token';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  -- Review fixes (step 1.4 test round): NULL arguments are refused, never
  -- read as a default.
  PERFORM pg_temp.act_as('rescuevision_app', NULL);
  BEGIN
    PERFORM platform.create_session(resp, NULL, pg_temp.h('n1'), pg_temp.h('n2'), NULL);
    RAISE EXCEPTION 'MIG-04: a session was created with no client kind';
  EXCEPTION WHEN invalid_parameter_value THEN NULL;
  END;
  BEGIN
    PERFORM platform.write_security_audit(NULL, resp, NULL);
    RAISE EXCEPTION 'MIG-04: a security audit row without an action was accepted';
  EXCEPTION WHEN invalid_parameter_value THEN NULL;
  END;

  -- While locked, a correct password does not lift the lock and more failures
  -- do not extend it.
  FOR i IN 1..10 LOOP PERFORM platform.record_login_result(resp, false); END LOOP;
  EXECUTE 'RESET ROLE';
  UPDATE platform.user_security SET locked_until = now() + interval '5 minutes' WHERE user_id = resp;
  PERFORM pg_temp.act_as('rescuevision_app', NULL);
  BEGIN
    PERFORM platform.record_login_result(resp, true);
    RAISE EXCEPTION 'MIG-04: a correct password lifted the lock';
  EXCEPTION WHEN invalid_authorization_specification THEN NULL;
  END;
  FOR i IN 1..10 LOOP PERFORM platform.record_login_result(resp, false); END LOOP;
  IF (SELECT locked_until FROM platform.login_state(resp)) <> now() + interval '5 minutes' THEN
    RAISE EXCEPTION 'MIG-04: failures while locked extended the lock';
  END IF;
  -- Failures an hour apart do not add up.
  EXECUTE 'RESET ROLE';
  UPDATE platform.user_security SET locked_until = NULL, failed_logins = 9,
         last_failed_at = now() - interval '2 hours' WHERE user_id = resp;
  PERFORM pg_temp.act_as('rescuevision_app', NULL);
  SELECT * INTO st FROM platform.login_state(resp);
  IF st.failed_logins <> 0 THEN
    RAISE EXCEPTION 'MIG-04: login_state still reports old failures: %', row_to_json(st);
  END IF;
  SELECT * INTO st FROM platform.record_login_result(resp, false);
  IF st.failed_logins <> 1 OR st.locked_until IS NOT NULL THEN
    RAISE EXCEPTION 'MIG-04: an old failure still counted: %', row_to_json(st);
  END IF;
  PERFORM platform.record_login_result(resp, true);
  -- A user who is not active cannot record a successful sign-in.
  BEGIN
    PERFORM platform.record_login_result(suspended, true);
    RAISE EXCEPTION 'MIG-04: a suspended user recorded a successful sign-in';
  EXCEPTION WHEN invalid_authorization_specification THEN NULL;
  END;
  EXECUTE 'RESET ROLE';
  IF (SELECT last_login_at FROM users WHERE id = suspended) IS NOT NULL THEN
    RAISE EXCEPTION 'MIG-04: a suspended user''s last sign-in moved';
  END IF;

  -- An invitation is accepted before sign-in, never with an identity set.
  PERFORM pg_temp.act_as('rescuevision_app', admin);
  SELECT token_id INTO tok FROM platform.issue_action_token(invited2, 'INVITE', pg_temp.h('inv2'));
  PERFORM pg_temp.act_as('rescuevision_app', resp);
  BEGIN
    PERFORM platform.accept_invitation(tok, pg_temp.h('inv2'), pw);
    RAISE EXCEPTION 'MIG-04: an invitation was accepted with an identity set';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  -- Who may end every session of a user.
  BEGIN
    PERFORM platform.revoke_user_sessions(invited);
    RAISE EXCEPTION 'MIG-04: a responder signed a colleague out everywhere';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  PERFORM platform.revoke_user_sessions(resp);
  PERFORM pg_temp.act_as('rescuevision_app', admin);
  BEGIN
    PERFORM platform.revoke_user_sessions(padmin);
    RAISE EXCEPTION 'MIG-04: an agency admin signed the platform admin out';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  PERFORM pg_temp.act_as('rescuevision_app', padmin);
  PERFORM platform.revoke_user_sessions(admin);

  -- An MFA challenge lives five minutes; a password reset uses up every open token.
  PERFORM pg_temp.act_as('rescuevision_app', NULL);
  IF (SELECT expires_at FROM platform.issue_action_token(resp, 'MFA_CHALLENGE', pg_temp.h('mfa')))
     <> now() + interval '5 minutes' THEN
    RAISE EXCEPTION 'MIG-04: an MFA challenge has the wrong life';
  END IF;
  SELECT token_id INTO tok FROM platform.issue_action_token(resp, 'PASSWORD_RESET', pg_temp.h('rst4'));
  PERFORM platform.reset_password(tok, pg_temp.h('rst4'), pw);
  EXECUTE 'RESET ROLE';
  IF EXISTS (SELECT 1 FROM platform.user_action_tokens WHERE user_id = resp AND consumed_at IS NULL) THEN
    RAISE EXCEPTION 'MIG-04: a password reset left a token usable';
  END IF;

  -- Mobile limits: the refresh window is 24 hours and the family ends after 7
  -- days, fixed at sign-in, so deleting old rows never extends it.
  PERFORM pg_temp.act_as('rescuevision_app', NULL);
  SELECT session_id INTO mob FROM platform.create_session(resp, 'MOBILE', pg_temp.h('b1'), pg_temp.h('s1'), NULL);
  EXECUTE 'RESET ROLE';
  SELECT family_expires_at INTO ts FROM platform.staff_sessions WHERE id = mob;
  IF ts <> now() + interval '7 days'
     OR (SELECT expires_at FROM platform.staff_sessions WHERE id = mob) <> now() + interval '24 hours' THEN
    RAISE EXCEPTION 'MIG-04: a new mobile family has the wrong limits';
  END IF;
  PERFORM pg_temp.act_as('rescuevision_app', NULL);
  SELECT session_id INTO mob2 FROM platform.rotate_session(mob, pg_temp.h('s1'), pg_temp.h('b2'), pg_temp.h('s2'));
  EXECUTE 'RESET ROLE';
  DELETE FROM platform.staff_sessions WHERE id = mob;
  PERFORM pg_temp.act_as('rescuevision_app', NULL);
  SELECT session_id INTO mob3 FROM platform.rotate_session(mob2, pg_temp.h('s2'), pg_temp.h('b3'), pg_temp.h('s3'));
  EXECUTE 'RESET ROLE';
  IF (SELECT family_expires_at FROM platform.staff_sessions WHERE id = mob3) IS DISTINCT FROM ts THEN
    RAISE EXCEPTION 'MIG-04: deleting an old session moved the family''s end';
  END IF;
  -- Past the refresh window: no new pair.
  UPDATE platform.staff_sessions SET created_at = now() - interval '25 hours',
         expires_at = now() - interval '1 second', access_expires_at = now() - interval '1 second'
   WHERE id = mob3;
  PERFORM pg_temp.act_as('rescuevision_app', NULL);
  IF EXISTS (SELECT 1 FROM platform.rotate_session(mob3, pg_temp.h('s3'), pg_temp.h('b4'), pg_temp.h('s4'))) THEN
    RAISE EXCEPTION 'MIG-04: a refresh token past its 24 hours rotated';
  END IF;
  -- At the family's end: no new pair, and no error.
  SELECT session_id INTO mob FROM platform.create_session(resp, 'MOBILE', pg_temp.h('c1'), pg_temp.h('t1'), NULL);
  EXECUTE 'RESET ROLE';
  UPDATE platform.staff_sessions SET created_at = now() - interval '7 days 1 hour',
         family_expires_at = now(), expires_at = now(), access_expires_at = now() - interval '1 hour'
   WHERE id = mob;
  PERFORM pg_temp.act_as('rescuevision_app', NULL);
  IF EXISTS (SELECT 1 FROM platform.rotate_session(mob, pg_temp.h('t1'), pg_temp.h('c2'), pg_temp.h('t2'))) THEN
    RAISE EXCEPTION 'MIG-04: a family past 7 days rotated';
  END IF;

  -- Security audit: fixed actions only; written even before an identity is set.
  PERFORM platform.write_security_audit('LOGIN_FAILED', resp, '{"reason": "bad_password"}');
  BEGIN
    PERFORM platform.write_security_audit('DROP TABLE', resp, NULL);
    RAISE EXCEPTION 'MIG-04: an unknown security action was written';
  EXCEPTION WHEN invalid_parameter_value THEN NULL;
  END;
  EXECUTE 'RESET ROLE';
  IF NOT EXISTS (SELECT 1 FROM audit_log WHERE entity_table = 'security' AND action = 'LOGIN_FAILED'
                 AND entity_id = resp::text) THEN
    RAISE EXCEPTION 'MIG-04: the security audit row is missing';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM audit_log WHERE entity_table = 'security' AND action = 'REFRESH_REUSED') THEN
    RAISE EXCEPTION 'MIG-04: refresh-token reuse was not audited';
  END IF;

  -- Other roles cannot reach any of it.
  FOREACH r IN ARRAY ARRAY['rescuevision_worker', 'rescuevision_citizen', 'rescuevision_readonly'] LOOP
    PERFORM pg_temp.act_as(r, NULL);
    BEGIN
      PERFORM platform.resolve_session(web, pg_temp.h('w'));
      RAISE EXCEPTION 'MIG-04: % can resolve sessions', r;
    EXCEPTION WHEN insufficient_privilege THEN NULL;
    END;
  END LOOP;
  EXECUTE 'RESET ROLE';

  RAISE NOTICE 'Sign-in checks passed: lockout, web idle and absolute expiry, mobile rotation and reuse, sign-out, revocation, invitation, reset, audit';
END $$;
ROLLBACK;

-- Step 1.4, MIG-15, MIG-16, OD-34 and OD-38, with their own data.
BEGIN;
CREATE FUNCTION pg_temp.act_as(p_role text, p_user uuid) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  EXECUTE 'RESET ROLE';
  PERFORM set_config('app.user_id', coalesce(p_user::text, ''), true);
  PERFORM set_config('app.citizen_id', '', true);
  EXECUTE format('SET LOCAL ROLE %I', p_role);
END $$;
GRANT EXECUTE ON FUNCTION pg_temp.act_as(text, uuid) TO PUBLIC;

DO $$
DECLARE
  ag uuid; inc uuid; cmd uuid; resp uuid; m uuid; a uuid; c uuid; cit uuid; req uuid; r record;
  bad text; ts timestamptz; f text; n bigint; sos uuid; closed_inc uuid; cit2 uuid;
BEGIN
  EXECUTE 'RESET ROLE';
  -- A concurrent index build that did not finish leaves an invalid index behind.
  SELECT string_agg(i.indexrelid::regclass::text, ', ') INTO bad FROM pg_index i WHERE NOT i.indisvalid;
  IF bad IS NOT NULL THEN RAISE EXCEPTION 'Invalid indexes (an unfinished concurrent build?): %', bad; END IF;
  SELECT string_agg(conrelid::regclass || '.' || conname, ', ') INTO bad FROM pg_constraint WHERE NOT convalidated;
  IF bad IS NOT NULL THEN RAISE EXCEPTION 'Constraints left NOT VALID: %', bad; END IF;

  INSERT INTO agencies (name, agency_type) VALUES ('MIG16 Agency', 'FIRE') RETURNING id INTO ag;
  INSERT INTO incidents (code, name, disaster_type, severity, lead_agency_id, area)
  VALUES ('MIG16-LIVE', 'MIG16', 'FLOOD', 2, ag, ST_Multi(ST_MakeEnvelope(31.20, 30.00, 31.21, 30.01, 4326)))
  RETURNING id INTO inc;
  INSERT INTO incident_agencies (incident_id, agency_id, participation, status, joined_at)
  VALUES (inc, ag, 'LEAD', 'ACTIVE', now()) ON CONFLICT (incident_id, agency_id) DO UPDATE SET status = 'ACTIVE';
  INSERT INTO users (agency_id, role_code, full_name, email, password_hash, status)
  VALUES (ag, 'COMMANDER', 'C', 'cmd@mig16.test', 'x', 'ACTIVE') RETURNING id INTO cmd;
  INSERT INTO users (agency_id, role_code, full_name, email, password_hash, status)
  VALUES (ag, 'FIELD_RESPONDER', 'R', 'resp@mig16.test', 'x', 'ACTIVE') RETURNING id INTO resp;
  INSERT INTO missions (incident_id, agency_id, code, title, mission_type)
  VALUES (inc, ag, 'MIG16-M1', 'MIG16 mission', 'DAMAGE_SURVEY') RETURNING id INTO m;
  INSERT INTO mission_assignments (mission_id, user_id, assigned_by) VALUES (m, resp, cmd) RETURNING id INTO a;

  -- MIG-15: the actor and note reach the mission history; the worker records no actor.
  PERFORM pg_temp.act_as('rescuevision_app', cmd);
  PERFORM set_config('app.change_note', 'road blocked, going around', true);
  UPDATE missions SET status = 'ASSIGNED' WHERE id = m;
  EXECUTE 'RESET ROLE';
  SELECT * INTO r FROM mission_status_history WHERE mission_id = m AND to_status = 'ASSIGNED';
  IF r.changed_by IS DISTINCT FROM cmd OR r.note IS DISTINCT FROM 'road blocked, going around' THEN
    RAISE EXCEPTION 'MIG-15: mission history lacks the actor or note: %', row_to_json(r);
  END IF;
  PERFORM pg_temp.act_as('rescuevision_worker', NULL);
  PERFORM set_config('app.change_note', 'job 42', true);
  UPDATE missions SET status = 'CANCELLED' WHERE id = m;
  PERFORM set_config('app.change_note', '', true);
  EXECUTE 'RESET ROLE';
  SELECT * INTO r FROM mission_status_history WHERE mission_id = m AND to_status = 'CANCELLED';
  IF r.changed_by IS NOT NULL OR r.note IS DISTINCT FROM 'job 42' THEN
    RAISE EXCEPTION 'MIG-15: a worker change should have no actor and the job note: %', row_to_json(r);
  END IF;
  UPDATE missions SET status = 'PLANNED' WHERE id = m;

  -- MIG-15: case events carry the actor and the note.
  INSERT INTO assistance_cases (incident_id, code, source, reported_by, location)
  VALUES (inc, 'MIG16-C1', 'RESPONDER_REPORT', resp, ST_SetSRID(ST_MakePoint(31.205, 30.005), 4326))
  RETURNING id INTO c;
  PERFORM pg_temp.act_as('rescuevision_app', cmd);
  PERFORM set_config('app.change_note', 'confirmed by drone', true);
  UPDATE assistance_cases SET status = 'VERIFIED', verified_by = cmd WHERE id = c;
  PERFORM set_config('app.change_note', '', true);
  EXECUTE 'RESET ROLE';
  SELECT * INTO r FROM case_events WHERE case_id = c AND to_status = 'VERIFIED';
  IF r.actor_id IS DISTINCT FROM cmd OR r.note IS DISTINCT FROM 'confirmed by drone' THEN
    RAISE EXCEPTION 'MIG-15: the case event lacks the actor or note: %', row_to_json(r);
  END IF;

  -- OD-34: the assignee may now answer with a time and a reason, still nothing else.
  PERFORM pg_temp.act_as('rescuevision_app', resp);
  BEGIN
    UPDATE mission_assignments SET vehicle_id = NULL, released_at = now() WHERE id = a;
    RAISE EXCEPTION 'OD-34: the assignee changed a column outside the answer';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    UPDATE mission_assignments SET responded_at = now() - interval '1 day' WHERE id = a;
    RAISE EXCEPTION 'OD-34: the assignee backdated their answer';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  UPDATE mission_assignments SET response = 'DECLINED', response_note = 'vehicle broken'
  WHERE id = a;
  IF NOT FOUND THEN RAISE EXCEPTION 'OD-34: the assignee cannot decline with a reason'; END IF;
  -- OD-43 (b): after declining, the mission is no longer theirs to touch.
  UPDATE mission_assignments SET response = 'ACCEPTED' WHERE id = a;
  IF FOUND THEN RAISE EXCEPTION 'OD-43: a responder who declined still writes to the assignment'; END IF;
  UPDATE missions SET status = 'IN_PROGRESS' WHERE id = m;
  IF FOUND THEN RAISE EXCEPTION 'OD-43: a responder who declined still updates the mission'; END IF;
  EXECUTE 'RESET ROLE';

  -- MIG-16: the server dates every answer and ignores a time sent with it,
  -- even from a commander, who may set any column.
  PERFORM pg_temp.act_as('rescuevision_app', cmd);
  SELECT responded_at INTO ts FROM mission_assignments WHERE id = a;
  IF ts IS DISTINCT FROM now() THEN
    RAISE EXCEPTION 'MIG-16: the answer was not dated by the server: %', ts;
  END IF;
  UPDATE mission_assignments SET response_note = 'still broken', responded_at = NULL WHERE id = a;
  SELECT responded_at INTO ts FROM mission_assignments WHERE id = a;
  IF ts IS DISTINCT FROM now() THEN
    RAISE EXCEPTION 'MIG-16: an edit that kept the answer changed its time: %', ts;
  END IF;
  UPDATE mission_assignments SET response = 'PENDING', responded_at = now() WHERE id = a;
  SELECT responded_at INTO ts FROM mission_assignments WHERE id = a;
  IF ts IS NOT NULL THEN RAISE EXCEPTION 'MIG-16: a pending answer kept a time'; END IF;
  INSERT INTO mission_assignments (mission_id, user_id, assigned_by, response, responded_at)
  SELECT mission_id, cmd, cmd, 'ACCEPTED', '2000-01-01' FROM mission_assignments WHERE id = a
  RETURNING responded_at INTO ts;
  IF ts IS DISTINCT FROM now() THEN
    RAISE EXCEPTION 'MIG-16: a new answer kept the time it was sent with: %', ts;
  END IF;
  EXECUTE 'RESET ROLE';
  INSERT INTO citizens (phone) VALUES ('+20 100 000 7101') RETURNING id INTO cit;
  INSERT INTO citizen_requests (citizen_id, request_type, location)
  VALUES (cit, 'HAZARD', ST_SetSRID(ST_MakePoint(31.205, 30.005), 4326)) RETURNING id INTO req;
  BEGIN
    UPDATE citizen_requests SET status = 'REJECTED' WHERE id = req;
    RAISE EXCEPTION 'MIG-16: a request was rejected without a reason';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
  UPDATE citizen_requests SET status = 'REJECTED', rejection_reason = 'outside the area' WHERE id = req;
  BEGIN
    UPDATE citizens SET is_blocked = true WHERE id = cit;
    RAISE EXCEPTION 'MIG-16: a citizen was blocked without a time and reason';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
  BEGIN
    INSERT INTO sos_alerts (incident_id, user_id, location, location_error_m)
    VALUES (inc, resp, ST_SetSRID(ST_MakePoint(31.205, 30.005), 4326), -1);
    RAISE EXCEPTION 'MIG-16: a negative location error was stored';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
  UPDATE citizens SET is_blocked = true, blocked_at = now(), blocked_reason = 'abuse', blocked_by = cmd
  WHERE id = cit;

  -- OD-38: a blocked citizen cannot unblock themself or change their phone; a
  -- citizen may still change their name and language.
  PERFORM set_config('app.citizen_id', cit::text, true);
  EXECUTE 'SET LOCAL ROLE rescuevision_citizen';
  BEGIN
    UPDATE citizens SET is_blocked = false, blocked_at = NULL, blocked_reason = NULL, blocked_by = NULL
    WHERE id = cit;
    RAISE EXCEPTION 'OD-38: a blocked citizen unblocked themself';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  EXECUTE 'RESET ROLE';
  PERFORM set_config('app.citizen_id', '', true);
  UPDATE citizens SET is_blocked = false, blocked_at = NULL, blocked_reason = NULL, blocked_by = NULL
  WHERE id = cit;
  PERFORM set_config('app.citizen_id', cit::text, true);
  EXECUTE 'SET LOCAL ROLE rescuevision_citizen';
  BEGIN
    UPDATE citizens SET phone = '+20 100 000 7999' WHERE id = cit;
    RAISE EXCEPTION 'OD-38: a citizen changed their verified phone number';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  UPDATE citizens SET full_name = 'Name', preferred_language = 'en' WHERE id = cit;
  IF NOT FOUND THEN RAISE EXCEPTION 'OD-38: a citizen cannot change their name and language'; END IF;
  EXECUTE 'RESET ROLE';
  PERFORM set_config('app.citizen_id', '', true);

  -- MIG-16: every other new constraint, refused one way and accepted the other.
  INSERT INTO sos_alerts (incident_id, user_id, location, location_error_m)
  VALUES (inc, resp, ST_SetSRID(ST_MakePoint(31.205, 30.005), 4326), 12.5) RETURNING id INTO sos;
  UPDATE sos_alerts SET resolution_note = repeat('x', 2000) WHERE id = sos;
  INSERT INTO hazards (incident_id, hazard_type, geom, severity, origin, reported_by, location_error_m)
  VALUES (inc, 'DEBRIS', ST_SetSRID(ST_MakePoint(31.205, 30.005), 4326), 3, 'RESPONDER_REPORTED', resp, 0);
  UPDATE mission_assignments SET response_note = repeat('x', 1000) WHERE id = a;
  UPDATE citizen_requests SET rejection_reason = repeat('x', 1000) WHERE id = req;
  FOREACH f IN ARRAY ARRAY[
    format('UPDATE mission_assignments SET response_note = repeat(%L, 1001) WHERE id = %L', 'x', a),
    format('UPDATE sos_alerts SET resolution_note = repeat(%L, 2001) WHERE id = %L', 'x', sos),
    format('UPDATE sos_alerts SET location_error_m = -0.5 WHERE id = %L', sos),
    format('INSERT INTO hazards (incident_id, hazard_type, geom, severity, origin, reported_by, location_error_m) '
           'VALUES (%L, %L, ST_SetSRID(ST_MakePoint(31.205, 30.005), 4326), 3, %L, %L, -1)',
           inc, 'DEBRIS', 'RESPONDER_REPORTED', resp),
    format('UPDATE citizen_requests SET rejection_reason = repeat(%L, 1001) WHERE id = %L', 'x', req),
    format('UPDATE citizen_requests SET rejection_reason = NULL WHERE id = %L', req),
    format('UPDATE citizens SET blocked_at = now() WHERE id = %L', cit),
    format('UPDATE citizens SET is_blocked = true, blocked_at = now(), blocked_reason = repeat(%L, 1001) '
           'WHERE id = %L', 'x', cit)] LOOP
    BEGIN
      EXECUTE f;
      RAISE EXCEPTION 'MIG-16: a constraint let through: %', f;
    EXCEPTION WHEN check_violation THEN NULL;
    END;
  END LOOP;
  BEGIN
    UPDATE citizens SET is_blocked = true, blocked_at = now(), blocked_reason = 'abuse',
           blocked_by = '00000000-0000-4000-8000-00000000dead' WHERE id = cit;
    RAISE EXCEPTION 'MIG-16: a citizen was blocked by a user who does not exist';
  EXCEPTION WHEN foreign_key_violation THEN NULL;
  END;

  -- Row-Level Security is on for every table in public and platform (rule D2).
  -- Partitions are closed by grants instead (15_security.sql); spatial_ref_sys
  -- belongs to PostGIS.
  SELECT string_agg(c.oid::regclass::text, ', ') INTO bad
  FROM pg_class c JOIN pg_namespace ns ON ns.oid = c.relnamespace
  WHERE ns.nspname IN ('public', 'platform') AND c.relkind IN ('r', 'p') AND NOT c.relispartition
    AND c.relname <> 'spatial_ref_sys' AND NOT c.relrowsecurity;
  IF bad IS NOT NULL THEN RAISE EXCEPTION 'D2: tables without Row-Level Security: %', bad; END IF;

  -- The trigger functions MIG-15 replaced keep the attributes 15_security.sql gave them.
  FOREACH f IN ARRAY ARRAY['public.log_mission_status()', 'public.log_case_changes()'] LOOP
    IF NOT (SELECT prosecdef AND proconfig @> ARRAY['search_path=public, pg_temp']
            FROM pg_proc WHERE oid = f::regprocedure) THEN
      RAISE EXCEPTION 'MIG-15: % lost SECURITY DEFINER or its search_path', f;
    END IF;
  END LOOP;

  -- MIG-01: a citizen request inside a live incident reaches staff as one event.
  SELECT count(*) INTO n FROM platform.incident_events
  WHERE incident_id = inc AND type = 'citizen_request.received'
    AND payload ->> 'citizen_request_id' = req::text
    AND audience = '[{"permission": "case.verify"}]';
  IF n <> 1 THEN RAISE EXCEPTION 'MIG-01: a citizen request appended % events, expected 1', n; END IF;

  -- OD-40: a citizen cannot choose the incident. A request naming a closed
  -- incident is matched by location instead, and the closed incident gets no
  -- event. A system insert into a closed incident keeps it but raises no event.
  EXECUTE 'RESET ROLE';
  INSERT INTO incidents (code, name, disaster_type, severity, lead_agency_id, area, status,
                         started_at, closed_at)
  VALUES ('MIG16-CLOSED', 'MIG16 closed', 'FLOOD', 2, ag,
          ST_Multi(ST_MakeEnvelope(31.20, 30.00, 31.21, 30.01, 4326)), 'CLOSED',
          now() - interval '2 days', now() - interval '1 day') RETURNING id INTO closed_inc;
  INSERT INTO citizens (phone) VALUES ('+20 100 000 7102') RETURNING id INTO cit2;
  PERFORM set_config('app.user_id', '', true);
  PERFORM set_config('app.citizen_id', cit2::text, true);
  EXECUTE 'SET LOCAL ROLE rescuevision_citizen';
  INSERT INTO citizen_requests (citizen_id, incident_id, request_type, location)
  VALUES (cit2, closed_inc, 'HAZARD', ST_SetSRID(ST_MakePoint(31.205, 30.005), 4326));
  EXECUTE 'RESET ROLE';
  PERFORM set_config('app.citizen_id', '', true);
  IF (SELECT incident_id FROM citizen_requests WHERE citizen_id = cit2) IS DISTINCT FROM inc THEN
    RAISE EXCEPTION 'OD-40: the citizen chose the incident: %',
      (SELECT incident_id FROM citizen_requests WHERE citizen_id = cit2);
  END IF;
  INSERT INTO citizen_requests (citizen_id, incident_id, request_type, location)
  VALUES (cit2, closed_inc, 'HAZARD', ST_SetSRID(ST_MakePoint(31.205, 30.005), 4326));
  IF NOT EXISTS (SELECT 1 FROM citizen_requests WHERE incident_id = closed_inc) THEN
    RAISE EXCEPTION 'OD-40: a system insert lost its incident';
  END IF;
  IF EXISTS (SELECT 1 FROM platform.incident_events WHERE incident_id = closed_inc) THEN
    RAISE EXCEPTION 'MIG-01: a closed incident received a citizen request event';
  END IF;
  INSERT INTO incidents (code, name, disaster_type, severity, lead_agency_id, area, is_historical)
  VALUES ('MIG16-HIST', 'MIG16 historical', 'FLOOD', 2, ag,
          ST_Multi(ST_MakeEnvelope(31.20, 30.00, 31.21, 30.01, 4326)), true) RETURNING id INTO closed_inc;
  INSERT INTO citizen_requests (citizen_id, incident_id, request_type, location)
  VALUES (cit2, closed_inc, 'HAZARD', ST_SetSRID(ST_MakePoint(31.205, 30.005), 4326));
  IF NOT EXISTS (SELECT 1 FROM citizen_requests WHERE incident_id = closed_inc)
     OR EXISTS (SELECT 1 FROM platform.incident_events WHERE incident_id = closed_inc) THEN
    RAISE EXCEPTION 'MIG-01: a historical incident received a citizen request event';
  END IF;

  RAISE NOTICE 'History and column checks passed: actor and note in history, decline reason (OD-34), MIG-16 constraints, citizen self-update guard (OD-38), no invalid index or constraint';
END $$;
-- MIG-19: the stream's session check reads only the caller's own session and
-- never slides the web idle window.
DO $$
DECLARE
  ag uuid; me uuid; other uuid; web uuid; mob uuid; theirs uuid; idle timestamptz;
BEGIN
  EXECUTE 'RESET ROLE';
  INSERT INTO agencies (name, agency_type) VALUES ('MIG19 Agency', 'EMS') RETURNING id INTO ag;
  INSERT INTO users (agency_id, role_code, full_name, email, password_hash, status)
  VALUES (ag, 'FIELD_RESPONDER', 'M', 'me@mig19.test', 'x', 'ACTIVE') RETURNING id INTO me;
  INSERT INTO users (agency_id, role_code, full_name, email, password_hash, status)
  VALUES (ag, 'FIELD_RESPONDER', 'O', 'other@mig19.test', 'x', 'ACTIVE') RETURNING id INTO other;
  PERFORM pg_temp.act_as('rescuevision_app', NULL);
  SELECT session_id INTO web FROM platform.create_session(me, 'WEB', encode(sha256('mig19w'::bytea), 'hex'), NULL, 'b');
  SELECT session_id INTO mob
  FROM platform.create_session(me, 'MOBILE', encode(sha256('mig19m'::bytea), 'hex'), encode(sha256('mig19r'::bytea), 'hex'), 'p');
  SELECT session_id INTO theirs FROM platform.create_session(other, 'WEB', encode(sha256('mig19o'::bytea), 'hex'), NULL, 'b');
  EXECUTE 'RESET ROLE';
  SELECT idle_expires_at INTO idle FROM platform.staff_sessions WHERE id = web;

  PERFORM pg_temp.act_as('rescuevision_app', NULL);
  IF platform.session_is_live(web) THEN RAISE EXCEPTION 'MIG-19: live without an identity'; END IF;
  PERFORM pg_temp.act_as('rescuevision_app', me);
  IF NOT platform.session_is_live(web) OR NOT platform.session_is_live(mob) THEN
    RAISE EXCEPTION 'MIG-19: an own valid session is not live';
  END IF;
  IF platform.session_is_live(theirs) THEN RAISE EXCEPTION 'MIG-19: another user''s session is live'; END IF;
  IF platform.session_is_live(uuidv7()) THEN RAISE EXCEPTION 'MIG-19: an unknown session is live'; END IF;
  EXECUTE 'RESET ROLE';
  IF (SELECT idle_expires_at FROM platform.staff_sessions WHERE id = web) IS DISTINCT FROM idle THEN
    RAISE EXCEPTION 'MIG-19: the check slid the idle window';
  END IF;

  -- Idle and access expiry, revocation and suspension each end it (the absolute
  -- expiry is never before the access expiry, by constraint).
  UPDATE platform.staff_sessions SET idle_expires_at = now() - interval '1 second' WHERE id = web;
  PERFORM pg_temp.act_as('rescuevision_app', me);
  IF platform.session_is_live(web) THEN RAISE EXCEPTION 'MIG-19: an idle web session is live'; END IF;
  EXECUTE 'RESET ROLE';
  UPDATE platform.staff_sessions SET access_expires_at = now() - interval '1 second' WHERE id = mob;
  PERFORM pg_temp.act_as('rescuevision_app', me);
  IF platform.session_is_live(mob) THEN RAISE EXCEPTION 'MIG-19: an expired access token is live'; END IF;
  EXECUTE 'RESET ROLE';
  UPDATE platform.staff_sessions SET access_expires_at = now() + interval '5 minutes' WHERE id = mob;
  UPDATE platform.staff_sessions SET idle_expires_at = now() + interval '10 minutes' WHERE id = web;
  UPDATE platform.staff_sessions SET revoked_at = now() WHERE id = web;
  PERFORM pg_temp.act_as('rescuevision_app', me);
  IF platform.session_is_live(web) THEN RAISE EXCEPTION 'MIG-19: a revoked session is live'; END IF;
  IF NOT platform.session_is_live(mob) THEN RAISE EXCEPTION 'MIG-19: the mobile session was lost'; END IF;
  EXECUTE 'RESET ROLE';
  PERFORM set_config('app.user_id', '', true);
  UPDATE users SET status = 'SUSPENDED' WHERE id = me;
  PERFORM pg_temp.act_as('rescuevision_app', me);
  IF platform.session_is_live(mob) THEN RAISE EXCEPTION 'MIG-19: a suspended user''s session is live'; END IF;
  EXECUTE 'RESET ROLE';

  RAISE NOTICE 'Stream session check passed (MIG-19)';
END $$;

ROLLBACK;

BEGIN;
CREATE FUNCTION pg_temp.act_as(p_role text, p_user uuid) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  EXECUTE 'RESET ROLE';
  PERFORM set_config('app.user_id', coalesce(p_user::text, ''), true);
  PERFORM set_config('app.citizen_id', '', true);
  EXECUTE format('SET LOCAL ROLE %I', p_role);
END $$;
GRANT EXECUTE ON FUNCTION pg_temp.act_as(text, uuid) TO PUBLIC;
CREATE FUNCTION pg_temp.h(p text) RETURNS text LANGUAGE sql AS $$ SELECT encode(sha256(p::bytea), 'hex') $$;
GRANT EXECUTE ON FUNCTION pg_temp.h(text) TO PUBLIC;
CREATE FUNCTION pg_temp.refused(p_sql text, p_state text) RETURNS boolean LANGUAGE plpgsql AS $$
BEGIN
  EXECUTE p_sql;
  RETURN false;
EXCEPTION WHEN OTHERS THEN
  IF SQLSTATE <> p_state THEN
    RAISE EXCEPTION 'expected SQLSTATE % from %, got % (%)', p_state, p_sql, SQLSTATE, SQLERRM;
  END IF;
  RETURN true;
END $$;
GRANT EXECUTE ON FUNCTION pg_temp.refused(text, text) TO PUBLIC;

-- MIG-20: agency guard (OD-36), no loops in the agency tree, suspension and
-- reactivation.
DO $$
DECLARE
  ag uuid; other_ag uuid; child uuid; admin uuid; other_admin uuid; padmin uuid; resp uuid;
  invited uuid; other_resp uuid; cmd uuid; n bigint; s user_status; sess uuid;
  argon text := '$argon2id$v=19$m=19456,t=2,p=1$' || repeat('a', 22) || '$' || repeat('b', 43);
BEGIN
  EXECUTE 'RESET ROLE';
  INSERT INTO agencies (name, agency_type) VALUES ('MIG20 EMS', 'EMS') RETURNING id INTO ag;
  INSERT INTO agencies (name, agency_type) VALUES ('MIG20 Fire', 'FIRE') RETURNING id INTO other_ag;
  INSERT INTO agencies (name, agency_type, parent_agency_id) VALUES ('MIG20 Child', 'EMS', ag) RETURNING id INTO child;
  INSERT INTO users (agency_id, role_code, full_name, email, password_hash, status)
  VALUES (ag, 'AGENCY_ADMIN', 'A', 'admin@mig20.test', argon, 'ACTIVE') RETURNING id INTO admin;
  INSERT INTO users (agency_id, role_code, full_name, email, password_hash, status)
  VALUES (other_ag, 'AGENCY_ADMIN', 'B', 'admin2@mig20.test', argon, 'ACTIVE') RETURNING id INTO other_admin;
  INSERT INTO users (agency_id, role_code, full_name, email, password_hash, status)
  VALUES (NULL, 'PLATFORM_ADMIN', 'P', 'padmin@mig20.test', argon, 'ACTIVE') RETURNING id INTO padmin;
  INSERT INTO users (agency_id, role_code, full_name, email, password_hash, status)
  VALUES (ag, 'FIELD_RESPONDER', 'R', 'resp@mig20.test', argon, 'ACTIVE') RETURNING id INTO resp;
  INSERT INTO users (agency_id, role_code, full_name, email, password_hash, status)
  VALUES (ag, 'FIELD_RESPONDER', 'I', 'invited@mig20.test', '!', 'INVITED') RETURNING id INTO invited;
  INSERT INTO users (agency_id, role_code, full_name, email, password_hash, status)
  VALUES (other_ag, 'FIELD_RESPONDER', 'O', 'other@mig20.test', argon, 'ACTIVE') RETURNING id INTO other_resp;
  INSERT INTO users (agency_id, role_code, full_name, email, password_hash, status)
  VALUES (ag, 'COMMANDER', 'C', 'cmd@mig20.test', argon, 'ACTIVE') RETURNING id INTO cmd;

  -- 1. OD-36: the agency admin edits name, phone, jurisdiction and parent only.
  PERFORM pg_temp.act_as('rescuevision_app', admin);
  UPDATE agencies SET name = 'MIG20 EMS Renamed', phone = '+20 100' WHERE id = ag;
  IF NOT pg_temp.refused(format('UPDATE agencies SET agency_type = %L WHERE id = %L', 'FIRE', ag), '42501') THEN
    RAISE EXCEPTION 'MIG-20: an agency admin changed the agency type';
  END IF;
  IF NOT pg_temp.refused(format('UPDATE agencies SET is_active = false WHERE id = %L', ag), '42501') THEN
    RAISE EXCEPTION 'MIG-20: an agency admin deactivated the agency';
  END IF;
  UPDATE agencies SET name = 'hijacked' WHERE id = other_ag;
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> 0 THEN RAISE EXCEPTION 'MIG-20: an agency admin changed another agency'; END IF;
  PERFORM pg_temp.act_as('rescuevision_app', padmin);
  UPDATE agencies SET agency_type = 'GOVERNMENT', is_active = false WHERE id = other_ag;
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> 1 THEN RAISE EXCEPTION 'MIG-20: the platform admin could not change type and state'; END IF;

  -- 2. No loops: direct, through a child, and the agency as its own parent.
  IF NOT pg_temp.refused(format('UPDATE agencies SET parent_agency_id = %L WHERE id = %L', child, ag), '23514') THEN
    RAISE EXCEPTION 'MIG-20: a two-agency loop was accepted';
  END IF;
  UPDATE agencies SET parent_agency_id = other_ag WHERE id = ag;
  IF NOT pg_temp.refused(format('UPDATE agencies SET parent_agency_id = %L WHERE id = %L', child, other_ag), '23514') THEN
    RAISE EXCEPTION 'MIG-20: a three-agency loop was accepted';
  END IF;
  IF NOT pg_temp.refused(format('UPDATE agencies SET parent_agency_id = %L WHERE id = %L', ag, ag), '23514') THEN
    RAISE EXCEPTION 'MIG-20: an agency became its own parent';
  END IF;
  UPDATE agencies SET parent_agency_id = NULL WHERE id = ag;

  -- 3. Suspension: who may, and what it ends.
  PERFORM pg_temp.act_as('rescuevision_app', NULL);
  SELECT session_id INTO sess FROM platform.create_session(resp, 'WEB', pg_temp.h('mig20w'), NULL, 'b');
  PERFORM platform.create_session(resp, 'MOBILE', pg_temp.h('mig20m'), pg_temp.h('mig20r'), 'p');
  PERFORM platform.record_login_result(resp, false);
  PERFORM pg_temp.act_as('rescuevision_app', admin);
  PERFORM platform.issue_action_token(invited, 'INVITE', pg_temp.h('mig20i'));

  PERFORM pg_temp.act_as('rescuevision_app', NULL);
  IF NOT pg_temp.refused(format('SELECT platform.suspend_user(%L)', resp), '42501') THEN
    RAISE EXCEPTION 'MIG-20: suspended with no identity';
  END IF;
  PERFORM pg_temp.act_as('rescuevision_app', cmd);
  IF NOT pg_temp.refused(format('SELECT platform.suspend_user(%L)', resp), '42501') THEN
    RAISE EXCEPTION 'MIG-20: a commander suspended a user';
  END IF;
  PERFORM pg_temp.act_as('rescuevision_app', other_admin);
  IF NOT pg_temp.refused(format('SELECT platform.suspend_user(%L)', resp), '42501') THEN
    RAISE EXCEPTION 'MIG-20: an admin suspended another agency''s user';
  END IF;
  PERFORM pg_temp.act_as('rescuevision_app', admin);
  IF NOT pg_temp.refused(format('SELECT platform.suspend_user(%L)', padmin), '42501') THEN
    RAISE EXCEPTION 'MIG-20: an agency admin suspended the platform admin';
  END IF;
  IF NOT pg_temp.refused(format('SELECT platform.suspend_user(%L)', admin), '55000') THEN
    RAISE EXCEPTION 'MIG-20: an admin suspended themself';
  END IF;
  IF NOT pg_temp.refused(format('SELECT platform.suspend_user(%L)', uuidv7()), '22023') THEN
    RAISE EXCEPTION 'MIG-20: an unknown user was not refused';
  END IF;
  n := platform.suspend_user(resp);
  IF n <> 2 THEN RAISE EXCEPTION 'MIG-20: suspension ended % sessions, not 2', n; END IF;
  IF NOT pg_temp.refused(format('SELECT platform.suspend_user(%L)', resp), '55000') THEN
    RAISE EXCEPTION 'MIG-20: a suspended user was suspended again';
  END IF;
  PERFORM platform.suspend_user(invited);
  EXECUTE 'RESET ROLE';
  IF (SELECT status FROM users WHERE id = resp) <> 'SUSPENDED' THEN
    RAISE EXCEPTION 'MIG-20: the user is not suspended';
  END IF;
  IF EXISTS (SELECT 1 FROM platform.staff_sessions WHERE user_id = resp AND revoked_at IS NULL) THEN
    RAISE EXCEPTION 'MIG-20: a session outlived the suspension';
  END IF;
  IF EXISTS (SELECT 1 FROM platform.user_action_tokens WHERE user_id = invited AND consumed_at IS NULL) THEN
    RAISE EXCEPTION 'MIG-20: an invitation outlived the suspension';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM audit_log WHERE entity_table = 'users' AND entity_id = resp::text
                   AND actor_user_id = admin AND after ->> 'status' = 'SUSPENDED') THEN
    RAISE EXCEPTION 'MIG-20: the suspension is not in the audit trail under the admin';
  END IF;

  -- Reactivation: back to ACTIVE with a password (lockout cleared), to INVITED without.
  UPDATE platform.user_security SET locked_until = now() + interval '15 minutes' WHERE user_id = resp;
  PERFORM pg_temp.act_as('rescuevision_app', other_admin);
  IF NOT pg_temp.refused(format('SELECT platform.reactivate_user(%L)', resp), '42501') THEN
    RAISE EXCEPTION 'MIG-20: an admin reactivated another agency''s user';
  END IF;
  PERFORM pg_temp.act_as('rescuevision_app', admin);
  IF NOT pg_temp.refused(format('SELECT platform.reactivate_user(%L)', cmd), '55000') THEN
    RAISE EXCEPTION 'MIG-20: an active user was reactivated';
  END IF;
  s := platform.reactivate_user(resp);
  IF s <> 'ACTIVE' THEN RAISE EXCEPTION 'MIG-20: reactivated to %, not ACTIVE', s; END IF;
  s := platform.reactivate_user(invited);
  IF s <> 'INVITED' THEN RAISE EXCEPTION 'MIG-20: a user without a password became %', s; END IF;
  EXECUTE 'RESET ROLE';
  IF (SELECT locked_until FROM platform.login_state(resp)) IS NOT NULL
     OR (SELECT failed_logins FROM platform.login_state(resp)) <> 0 THEN
    RAISE EXCEPTION 'MIG-20: reactivation kept the lockout';
  END IF;
  IF (SELECT status FROM users WHERE id = resp) <> 'ACTIVE' THEN
    RAISE EXCEPTION 'MIG-20: the reactivated user is not active';
  END IF;

  -- The platform admin manages any agency's users, but not another's as an agency admin would.
  PERFORM pg_temp.act_as('rescuevision_app', padmin);
  PERFORM platform.suspend_user(other_resp);
  IF platform.reactivate_user(other_resp) <> 'ACTIVE' THEN
    RAISE EXCEPTION 'MIG-20: the platform admin could not reactivate';
  END IF;
  EXECUTE 'RESET ROLE';
  IF has_function_privilege('rescuevision_citizen', 'platform.suspend_user(uuid)', 'EXECUTE')
     OR has_function_privilege('rescuevision_worker', 'platform.reactivate_user(uuid)', 'EXECUTE')
     OR has_function_privilege('rescuevision_app', 'platform.lock_managed_user(uuid, text)', 'EXECUTE')
     OR has_function_privilege('rescuevision_app', 'platform.may_manage_user(uuid, text)', 'EXECUTE') THEN
    RAISE EXCEPTION 'MIG-20: a function is executable by a role that must not have it';
  END IF;

  RAISE NOTICE 'Agency and user administration passed (MIG-20)';
END $$;

ROLLBACK;

-- MIG-21: only a live caller can supply a note, and it ends at commit or rollback.
BEGIN;
DO $$
DECLARE
  actor uuid;
  agency uuid;
BEGIN
  INSERT INTO agencies(name, agency_type) VALUES ('MIG21 agency', 'EMS') RETURNING id INTO agency;
  INSERT INTO users(agency_id, role_code, full_name, email, password_hash, status)
    VALUES (agency, 'COMMANDER', 'MIG21', 'commander@mig21.test', '!', 'ACTIVE') RETURNING id INTO actor;
  PERFORM set_config('app.user_id', '', true);
  SET LOCAL ROLE rescuevision_app;
  BEGIN
    PERFORM platform.set_change_note('no identity');
    RAISE EXCEPTION 'MIG-21: accepted a note without an actor';
  EXCEPTION WHEN insufficient_privilege THEN
    RAISE NOTICE 'MIG-21: caller without identity refused';
  END;
  PERFORM app.set_session_user(actor);
  PERFORM platform.set_change_note('Evacuation complete');
  IF current_setting('app.change_note', true) IS DISTINCT FROM 'Evacuation complete'
      OR app.current_user_id() IS DISTINCT FROM actor THEN
    RAISE EXCEPTION 'MIG-21: wrong note or changed actor';
  END IF;
  BEGIN
    PERFORM platform.set_change_note(repeat('n', 2001));
    RAISE EXCEPTION 'MIG-21: accepted an overlong note';
  EXCEPTION WHEN invalid_parameter_value THEN
    RAISE NOTICE 'MIG-21: overlong note refused';
  END;
END $$;
ROLLBACK;
DO $$
BEGIN
  IF nullif(current_setting('app.change_note', true), '') IS NOT NULL THEN
    RAISE EXCEPTION 'MIG-21: note leaked to the next transaction';
  END IF;
END $$;

-- MIG-12. Four agency roles across four agency types and one platform preset.
BEGIN;
DO $$
DECLARE
  responder uuid;
  admin_id uuid;
BEGIN
  WITH agency AS (INSERT INTO agencies(name,agency_type) VALUES ('Preset test','FIRE') RETURNING id)
  INSERT INTO users(agency_id,role_code,full_name,email,password_hash,status)
  SELECT id,'FIELD_RESPONDER','Preset member','member@preset.test','!','ACTIVE'
  FROM agency RETURNING id INTO responder;
  INSERT INTO users(role_code,full_name,email,password_hash,status)
  VALUES ('PLATFORM_ADMIN','Preset admin','admin@preset.test','!','ACTIVE') RETURNING id INTO admin_id;
  PERFORM platform.seed_view_presets();
  IF (SELECT count(*) FROM platform.view_presets) <> 17 THEN
    RAISE EXCEPTION 'MIG-12: incorrect preset coverage';
  END IF;
  PERFORM set_config('app.user_id','',true);
  EXECUTE 'SET LOCAL ROLE rescuevision_app';
  IF EXISTS(SELECT 1 FROM platform.view_presets) THEN
    RAISE EXCEPTION 'MIG-12: anonymous read';
  END IF;
  PERFORM set_config('app.user_id',responder::text,true);
  IF (SELECT count(*) FROM platform.view_presets) <> 17 THEN
    RAISE EXCEPTION 'MIG-12: signed-in read failed';
  END IF;
  UPDATE platform.view_presets SET version=version+1;
  IF FOUND THEN RAISE EXCEPTION 'MIG-12: responder updated a preset'; END IF;
  PERFORM set_config('app.user_id',admin_id::text,true);
  UPDATE platform.view_presets SET version=version+1 WHERE agency_type IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'MIG-12: admin could not update'; END IF;
END $$;
ROLLBACK;

-- MIG-06 / MIG-13. These are worker internals. Job payloads stay in public.
BEGIN;
DO $$
DECLARE
  agency uuid;
  incident uuid;
  original uuid;
  retry uuid;
  role_name text;
BEGIN
  FOREACH role_name IN ARRAY ARRAY['rescuevision_app','rescuevision_citizen','rescuevision_readonly'] LOOP
    IF has_schema_privilege(role_name,'procrastinate','USAGE') THEN
      RAISE EXCEPTION 'MIG-06: % has queue access', role_name;
    END IF;
  END LOOP;
  IF NOT has_table_privilege('rescuevision_worker','procrastinate.procrastinate_jobs','INSERT') THEN
    RAISE EXCEPTION 'MIG-06: worker cannot enqueue';
  END IF;
  INSERT INTO agencies(name,agency_type) VALUES ('Queue fixture','EMS') RETURNING id INTO agency;
  INSERT INTO incidents(code,name,disaster_type,severity,lead_agency_id,area)
    VALUES ('QUEUE-CHECK','Queue check','FLOOD',2,agency,
      ST_Multi(ST_MakeEnvelope(31,30,31.01,30.01,4326))) RETURNING id INTO incident;
  BEGIN
    INSERT INTO processing_jobs(incident_id,job_type,status) VALUES (incident,'EMBED','FAILED');
    RAISE EXCEPTION 'MIG-06: failed job without error';
  EXCEPTION WHEN check_violation THEN
    RAISE NOTICE 'MIG-06: error required';
  END;
  INSERT INTO processing_jobs(incident_id,job_type,status,error_code)
    VALUES (incident,'EMBED','FAILED','service_unavailable') RETURNING id INTO original;
  INSERT INTO processing_jobs(incident_id,job_type,retried_from_job_id)
    VALUES (incident,'EMBED',original) RETURNING id INTO retry;
  IF (SELECT retried_from_job_id FROM processing_jobs WHERE id=retry) IS DISTINCT FROM original THEN
    RAISE EXCEPTION 'MIG-06: missing retry link';
  END IF;
END $$;
ROLLBACK;

-- MIG-06. The sixth pending job is refused globally, not per visible incident.
BEGIN;
DO $$
DECLARE
  agency uuid;
  incident uuid;
BEGIN
  INSERT INTO agencies(name,agency_type) VALUES ('Capacity fixture','EMS') RETURNING id INTO agency;
  INSERT INTO incidents(code,name,disaster_type,severity,lead_agency_id,area)
    VALUES ('CAPACITY-CHECK','Capacity check','FLOOD',2,agency,
      ST_Multi(ST_MakeEnvelope(31,30,31.01,30.01,4326))) RETURNING id INTO incident;
  INSERT INTO processing_jobs(incident_id,job_type)
    SELECT incident,'EMBED' FROM generate_series(1,5-(SELECT count(*) FROM processing_jobs WHERE status='QUEUED'));
  BEGIN
    INSERT INTO processing_jobs(incident_id,job_type) VALUES (incident,'EMBED');
    RAISE EXCEPTION 'MIG-06: a sixth heavy job was admitted';
  EXCEPTION WHEN SQLSTATE 'RV503' THEN
    RAISE NOTICE 'MIG-06: queue limit holds';
  END;
END $$;
ROLLBACK;

-- MIG-22. Mark read is the only application update to a notification.
DO $$
BEGIN
  IF EXISTS (
    SELECT FROM pg_attribute WHERE attrelid='public.notifications'::regclass
      AND attnum>0 AND NOT attisdropped AND
      has_column_privilege('rescuevision_app',attrelid,attname,'UPDATE')<>(attname='read_at')
  ) THEN RAISE EXCEPTION 'MIG-22: notification update privileges differ from read_at only'; END IF;
  IF NOT has_column_privilege('rescuevision_worker','notifications','delivered_at','UPDATE') THEN
    RAISE EXCEPTION 'MIG-22: worker cannot record delivery';
  END IF;
END $$;

-- MIG-07. No unauthenticated access and no ownerless intent.
BEGIN;
DO $$
BEGIN
  BEGIN
    INSERT INTO platform.upload_intents(purpose,quarantine_key,declared_mime,declared_size)
    VALUES ('SOS_PHOTO','quarantine/'||uuidv7(),'image/jpeg',1);
    RAISE EXCEPTION 'MIG-07: missing owner allowed';
  EXCEPTION WHEN check_violation THEN
    RAISE NOTICE 'MIG-07: owner required';
  END;
  IF has_table_privilege('rescuevision_citizen','platform.deleted_objects','SELECT')
    OR has_column_privilege('rescuevision_app','platform.upload_intents','result_id','UPDATE') THEN
    RAISE EXCEPTION 'MIG-07: wrong worker-only privileges';
  END IF;
END $$;
ROLLBACK;

-- MIG-11. Every opening and resolution order restores the pre-alert road state.
BEGIN;
DO $$
DECLARE
  agency uuid;
  inc uuid;
  responder uuid;
  outside_user uuid;
  stale uuid;
  point geometry := ST_SetSRID(ST_MakePoint(31,30),4326);
  segment bigint;
  start_node bigint;
  end_node bigint;
  first_alert uuid;
  second_alert uuid;
  iteration integer;
  capture uuid;
  raster uuid;
  job uuid;
  inference uuid;
  suspected uuid;
  report uuid;
BEGIN
  IF EXISTS (SELECT FROM pg_proc WHERE oid IN ('evaluate_hazard_rules(uuid)'::regprocedure,
       'resolve_compound_alert(uuid,uuid,text,boolean)'::regprocedure)
       AND (prosecdef OR proconfig IS NOT NULL)) THEN
    RAISE EXCEPTION 'MIG-11: function security attributes changed';
  END IF;
  INSERT INTO agencies(name,agency_type) VALUES ('Rule test','EMS') RETURNING id INTO agency;
  INSERT INTO users(agency_id,role_code,full_name,email,password_hash,status)
    VALUES (agency,'FIELD_RESPONDER','Near','near@rules.test','!','ACTIVE') RETURNING id INTO responder;
  INSERT INTO users(agency_id,role_code,full_name,email,password_hash,status)
    VALUES (agency,'FIELD_RESPONDER','Far','far@rules.test','!','ACTIVE') RETURNING id INTO outside_user;
  INSERT INTO users(agency_id,role_code,full_name,email,password_hash,status)
    VALUES (agency,'FIELD_RESPONDER','Stale','stale@rules.test','!','ACTIVE') RETURNING id INTO stale;
  FOR iteration IN 0..3 LOOP
    INSERT INTO incidents(code,name,disaster_type,severity,lead_agency_id,area)
      VALUES ('RULE-CHECK-'||iteration,'Engine check','FLOOD',2,agency,
        ST_Multi(ST_MakeEnvelope(30.9,29.9,31.1,30.1,4326))) RETURNING id INTO inc;
    INSERT INTO incident_agencies(incident_id,agency_id,participation,status)
      VALUES (inc,agency,'LEAD','ACTIVE');
    INSERT INTO road_nodes(incident_id,geom) VALUES (inc,point) RETURNING id INTO start_node;
    INSERT INTO road_nodes(incident_id,geom) VALUES (inc,ST_Translate(point,0.001,0))
      RETURNING id INTO end_node;
    INSERT INTO road_segments(incident_id,source,target,geom,length_m,base_travel_s,condition,cost,reverse_cost)
      VALUES (inc,start_node,end_node,ST_MakeLine(point,ST_Translate(point,0.001,0)),96,11,'DAMAGED',21,32)
      RETURNING id INTO segment;
    INSERT INTO infrastructure_assets(incident_id,asset_type,geom,power_state)
      VALUES (inc,'TRANSFORMER',point,'ENERGIZED');
    INSERT INTO hazards(incident_id,hazard_type,geom,severity,origin,reported_by,expires_at)
      VALUES (inc,'GAS_LEAK',point,4,'RESPONDER_REPORTED',responder,now()-interval '1 second'),
             (inc,'FIRE',point,4,'RESPONDER_REPORTED',responder,NULL);
    IF EXISTS(SELECT FROM evaluate_hazard_rules(inc)) THEN
      RAISE EXCEPTION 'MIG-11: expired partner caused a closure';
    END IF;
    IF iteration=0 THEN
      INSERT INTO capture_sessions(incident_id,source_type,phase) VALUES(inc,'DRONE','POST_EVENT')
        RETURNING id INTO capture;
      INSERT INTO raster_products(session_id,product_type,storage_key,resolution_m,bounds)
        VALUES(capture,'ORTHOMOSAIC','fixture',1,ST_MakeEnvelope(30.9,29.9,31.1,30.1,4326))
        RETURNING id INTO raster;
      INSERT INTO processing_jobs(incident_id,job_type,status) VALUES(inc,'ANALYZE','SUCCEEDED')
        RETURNING id INTO job;
      INSERT INTO inference_runs(job_id,model_id,post_raster_id)
        SELECT job,id,raster FROM ai_models LIMIT 1 RETURNING id INTO inference;
      INSERT INTO hazards(incident_id,hazard_type,geom,severity,origin,inference_run_id)
        VALUES(inc,'FLOOD_WATER',point,5,'AI_DETECTED',inference) RETURNING id INTO suspected;
      IF EXISTS(SELECT FROM evaluate_hazard_rules(inc)) THEN
        RAISE EXCEPTION 'MIG-11: unconfirmed AI hazard caused a closure';
      END IF;
      UPDATE hazards SET status='CONFIRMED' WHERE id=suspected;
    ELSE
      INSERT INTO hazards(incident_id,hazard_type,geom,severity,origin,reported_by)
        VALUES(inc,CASE WHEN iteration<2 THEN 'FLOOD_WATER' ELSE 'COLLAPSE_RISK' END::hazard_type,
          point,5,'RESPONDER_REPORTED',responder);
    END IF;
    INSERT INTO responder_positions(user_id,incident_id,recorded_at,geom,accuracy_m)
      VALUES(responder,inc,now(),ST_Project(point::geography,49,0)::geometry,3),
            (outside_user,inc,now(),ST_Project(point::geography,51,0)::geometry,3),
            (stale,inc,now()-interval '6 minutes',point,3);
    SELECT * INTO STRICT first_alert FROM evaluate_hazard_rules(inc);
    IF iteration=0 AND (
        NOT EXISTS(SELECT FROM notifications WHERE user_id=responder AND alert_id=first_alert
                   AND next_delivery_at<=now())
        OR EXISTS(SELECT FROM notifications WHERE user_id IN (outside_user,stale) AND alert_id=first_alert)
    ) THEN RAISE EXCEPTION 'MIG-11: incident freshness or buffer mismatch'; END IF;
    INSERT INTO hazards(incident_id,hazard_type,geom,severity,origin,reported_by)
      VALUES(inc,CASE WHEN iteration<2 THEN 'COLLAPSE_RISK' ELSE 'FLOOD_WATER' END::hazard_type,
        point,5,'RESPONDER_REPORTED',responder);
    SELECT * INTO STRICT second_alert FROM evaluate_hazard_rules(inc);
    INSERT INTO hazards(incident_id,hazard_type,geom,severity,origin,reported_by)
      VALUES(inc,'FLOOD_WATER',ST_Translate(point,0.00001,0),5,'RESPONDER_REPORTED',responder)
      RETURNING id INTO report;
    IF EXISTS(SELECT FROM evaluate_hazard_rules(inc)) THEN
      RAISE EXCEPTION 'MIG-11: duplicate report created another alert in order %',iteration;
    END IF;
    IF iteration=0 AND (SELECT count(*) FROM notifications
                         WHERE user_id=responder AND alert_id=first_alert)<>1 THEN
      RAISE EXCEPTION 'MIG-11: repeated report sent a second warning';
    END IF;
    IF NOT EXISTS(SELECT FROM compound_alert_sources WHERE hazard_id=report
                  AND alert_id IN (first_alert,second_alert)) THEN
      RAISE EXCEPTION 'MIG-11: duplicate report did not join the same alert';
    END IF;
    PERFORM resolve_compound_alert(CASE WHEN iteration%2=0 THEN first_alert ELSE second_alert END,responder);
    IF NOT EXISTS (SELECT FROM road_segments WHERE id=segment AND condition='HAZARD_CLOSED'
                   AND cost=-1 AND reverse_cost=-1) THEN
      RAISE EXCEPTION 'MIG-11: reopened before final resolution';
    END IF;
    PERFORM resolve_compound_alert(CASE WHEN iteration%2=0 THEN second_alert ELSE first_alert END,responder);
    IF NOT EXISTS (SELECT FROM road_segments WHERE id=segment AND condition='DAMAGED'
                   AND cost=21 AND reverse_cost=32) THEN
      RAISE EXCEPTION 'MIG-11: failed restoration in order %',iteration;
    END IF;
  END LOOP;
END $$;
ROLLBACK;

-- MIG-23: only staff can use the incident routing entry point.
DO $$
DECLARE signature text:='app.plan_routes(uuid,bigint,bigint,uuid,public.route_algorithm)';
BEGIN
  IF to_regclass('public.road_nodes_geography_idx') IS NULL THEN
    RAISE EXCEPTION 'MIG-23: missing geography index';
  END IF;
  IF NOT has_function_privilege('rescuevision_app',signature,'EXECUTE')
     OR has_function_privilege('rescuevision_citizen',signature,'EXECUTE')
     OR has_function_privilege('rescuevision_readonly',signature,'EXECUTE')
     OR (SELECT prosecdef FROM pg_proc WHERE oid=signature::regprocedure) THEN
    RAISE EXCEPTION 'MIG-23: invalid routing grants or rights';
  END IF;
  IF EXISTS (
    SELECT FROM pg_proc p JOIN pg_depend d ON d.objid=p.oid
    JOIN pg_extension e ON e.oid=d.refobjid AND e.extname='pgrouting'
    WHERE d.classid='pg_proc'::regclass AND d.deptype='e' AND p.prokind='f'
      AND 'text'::regtype=ANY(p.proargtypes)
      AND (has_function_privilege('rescuevision_citizen',p.oid,'EXECUTE')
        OR has_function_privilege('rescuevision_readonly',p.oid,'EXECUTE'))
  ) THEN RAISE EXCEPTION 'MIG-23: SQL-taking route entry point still public'; END IF;
END $$;

BEGIN;
DO $$
DECLARE agency uuid; actor uuid; inc uuid; vehicle uuid; src bigint; dst bigint; edge bigint;
BEGIN
  INSERT INTO agencies(name,agency_type) VALUES ('MIG23 agency','EMS') RETURNING id INTO agency;
  INSERT INTO users(agency_id,role_code,full_name,email,password_hash,status)
    VALUES (agency,'COMMANDER','MIG23','commander@mig23.test','!','ACTIVE') RETURNING id INTO actor;
  INSERT INTO incidents(code,name,disaster_type,severity,lead_agency_id,area)
    VALUES ('MIG23','Routing','FLOOD',2,agency,ST_Multi(ST_MakeEnvelope(31,30,32,31,4326)))
    RETURNING id INTO inc;
  INSERT INTO incident_agencies(incident_id,agency_id,participation,status) VALUES(inc,agency,'LEAD','ACTIVE');
  INSERT INTO vehicles(agency_id,call_sign,vehicle_type,max_water_depth_cm)
    VALUES(agency,'Route check','AMBULANCE',30) RETURNING id INTO vehicle;
  INSERT INTO road_nodes(incident_id,geom) VALUES(inc,ST_SetSRID(ST_Point(31,30),4326)) RETURNING id INTO src;
  INSERT INTO road_nodes(incident_id,geom) VALUES(inc,ST_SetSRID(ST_Point(31.001,30),4326)) RETURNING id INTO dst;
  INSERT INTO road_segments(incident_id,source,target,geom,oneway,length_m,base_travel_s,
                            condition,water_depth_cm,cost,reverse_cost)
    VALUES(inc,src,dst,ST_GeomFromText('LINESTRING(31 30,31.001 30)',4326),true,100,12,
           'FLOODED',30,-1,-1) RETURNING id INTO edge;
  PERFORM set_config('app.user_id','',true);
  SET LOCAL ROLE rescuevision_app;
  PERFORM app.set_session_user(actor);
  IF (SELECT count(*) FROM app.plan_routes(inc,src,dst,vehicle,'ASTAR')
        WHERE segment_id=edge AND travel_s=12 AND node_id=src)<>1 THEN
    RAISE EXCEPTION 'MIG-23: vehicle cannot pass at its exact limit';
  END IF;
  IF EXISTS (SELECT FROM app.plan_routes(inc,dst,src,vehicle,'DIJKSTRA')) THEN
    RAISE EXCEPTION 'MIG-23: reversed a one-way road';
  END IF;
  UPDATE road_segments SET water_depth_cm=31 WHERE id=edge;
  IF EXISTS (SELECT FROM app.plan_routes(inc,src,dst,vehicle,'DIJKSTRA')) THEN
    RAISE EXCEPTION 'MIG-23: road deeper than vehicle limit';
  END IF;
END $$;
ROLLBACK;

-- MIG-08. Review fields are complete or absent (who may write them: OD-07 below).
DO $$
BEGIN
  IF (SELECT count(*) FROM pg_constraint WHERE conrelid='public.person_detections'::regclass
      AND conname IN ('detection_review_actor','detection_review_fields') AND convalidated)<>2 THEN
    RAISE EXCEPTION 'MIG-08: unvalidated detection review fields';
  END IF;
END $$;

BEGIN;
DO $$
DECLARE actor uuid; challenge uuid:=uuidv7(); proof bytea:=gen_random_bytes(32);
        outcome_row record; phone_number text:='+201000001001'; i integer;
BEGIN
  INSERT INTO citizens(phone) VALUES(phone_number) RETURNING id INTO actor;
  IF has_table_privilege('rescuevision_citizen','platform.citizen_otp_challenges','SELECT')
    OR has_column_privilege('rescuevision_citizen','platform.citizen_sessions','token_hash','SELECT') THEN
    RAISE EXCEPTION 'MIG-05: credential hashes visible';
  END IF;
  SET LOCAL ROLE rescuevision_citizen;
  IF NOT platform.issue_citizen_otp(challenge,phone_number,'192.0.2.1',proof) THEN
    RAISE EXCEPTION 'MIG-05: first send refused';
  END IF;
  FOR i IN 1..5 LOOP
    SELECT * INTO outcome_row FROM platform.verify_citizen_otp(challenge,phone_number,
         decode(repeat('00',32),'hex'),repeat('1',64));
    IF outcome_row.outcome<>'invalid' THEN RAISE EXCEPTION 'MIG-05: incorrect OTP accepted'; END IF;
  END LOOP;
  IF EXISTS (SELECT FROM platform.verify_citizen_otp(challenge,phone_number,proof,repeat('1',64))
      WHERE outcome='ok') THEN RAISE EXCEPTION 'MIG-05: sixth attempt accepted'; END IF;
  challenge:=uuidv7();
  PERFORM platform.issue_citizen_otp(challenge,phone_number,'192.0.2.1',proof);
  SELECT * INTO outcome_row FROM platform.verify_citizen_otp(challenge,phone_number,proof,repeat('2',64));
  IF outcome_row.outcome<>'ok' OR
     platform.resolve_citizen_session(outcome_row.session_id,repeat('2',64)) IS DISTINCT FROM actor THEN
    RAISE EXCEPTION 'MIG-05: existing citizen could not sign in';
  END IF;
  IF EXISTS (SELECT FROM platform.verify_citizen_otp(challenge,phone_number,proof,repeat('3',64))
      WHERE outcome='ok') THEN RAISE EXCEPTION 'MIG-05: replay accepted'; END IF;
  PERFORM platform.issue_citizen_otp(uuidv7(),phone_number,'192.0.2.1',proof);
  IF platform.issue_citizen_otp(uuidv7(),phone_number,'192.0.2.1',proof) THEN
    RAISE EXCEPTION 'MIG-05: phone quota exceeded';
  END IF;
END $$;
ROLLBACK;

DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM public.geometry_columns WHERE f_table_schema='public'
      AND f_table_name='case_events' AND f_geometry_column='location'
      AND type='POINT' AND srid=4326) THEN
    RAISE EXCEPTION 'MIG-24: case event location must be a WGS84 point';
  END IF;
END $$;

BEGIN;
DO $$
DECLARE
  incident uuid;
  first_session uuid;
  second_session uuid;
  digest text := repeat('0',64);
BEGIN
  SELECT id INTO incident FROM incidents LIMIT 1;
  IF incident IS NULL THEN
    INSERT INTO agencies(name,agency_type) VALUES ('MIG17','FIRE');
    INSERT INTO incidents(code,name,disaster_type,severity,lead_agency_id,area)
      SELECT 'MIG17','Test','FLOOD',2,id,ST_Multi(ST_MakeEnvelope(31,30,32,31,4326))
      FROM agencies WHERE name='MIG17' RETURNING id INTO incident;
  END IF;
  INSERT INTO capture_sessions(incident_id,phase,source_type)
    VALUES (incident,'PRE_EVENT','DRONE') RETURNING id INTO first_session;
  INSERT INTO capture_sessions(incident_id,phase,source_type)
    VALUES (incident,'POST_EVENT','DRONE') RETURNING id INTO second_session;
  INSERT INTO images(session_id,storage_key,sha256,width_px,height_px)
    VALUES (first_session,'first',digest,1,1),(second_session,'second',digest,1,1);
  BEGIN
    INSERT INTO images(session_id,storage_key,sha256,width_px,height_px)
      VALUES (first_session,'repeated',digest,1,1);
    RAISE EXCEPTION 'MIG-17: repeated photo within one session';
  EXCEPTION WHEN unique_violation THEN
    IF SQLERRM NOT LIKE '%images_session_checksum%' THEN RAISE; END IF;
  END;
END $$;
ROLLBACK;

BEGIN;
DO $$
DECLARE
  candidate uuid;
  violated text;
BEGIN
  INSERT INTO ai_models(name,version,task,architecture)
    VALUES ('MIG10','test','DAMAGE_CLASSIFICATION','test') RETURNING id INTO candidate;
  BEGIN
    UPDATE ai_models SET is_active=true WHERE id=candidate;
    RAISE EXCEPTION 'MIG-10: incomplete model activation';
  EXCEPTION WHEN check_violation THEN
    GET STACKED DIAGNOSTICS violated = CONSTRAINT_NAME;
    IF violated <> 'active_model_has_evidence' THEN RAISE; END IF;
  END;
END $$;
ROLLBACK;

DO $$
BEGIN
  IF (SELECT count(*) FROM pg_constraint
      WHERE conrelid='public.inference_runs'::regclass AND convalidated
        AND conname IN ('inference_image_session_fk','inference_exact_source')) <> 2
    OR NOT EXISTS (SELECT FROM pg_trigger
      WHERE tgrelid='public.inference_runs'::regclass AND tgname='check_image_run'
        AND tgenabled='O') THEN
    RAISE EXCEPTION 'MIG-10: image runs require scoped provenance';
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_constraint WHERE convalidated
      AND conrelid='public.building_assessments'::regclass
      AND conname='assessment_correction_note')
    OR (SELECT count(*) FROM information_schema.columns WHERE table_schema='public'
      AND table_name='reports' AND column_name IN ('commentary','review_note')) <> 2 THEN
    RAISE EXCEPTION 'MIG-09: missing review notes or correction guard';
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_constraint WHERE convalidated
      AND conrelid='public.inference_runs'::regclass AND conname='inference_distinct_rasters') THEN
    RAISE EXCEPTION 'MIG-10: raster inputs must remain distinct';
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT FROM pg_attribute WHERE attrelid='public.inference_runs'::regclass
      AND attname='post_raster_id' AND NOT attnotnull AND NOT attisdropped
  ) THEN
    RAISE EXCEPTION 'MIG-10: legacy raster requirement still blocks image sessions';
  END IF;
END $$;

-- MIG-25. Neither an anonymous caller nor an unknown challenge can enable a factor.
DO $$
BEGIN
  IF platform.mfa_setup(uuidv7(),NULL) IS NOT NULL
    OR platform.mfa_enable(uuidv7(),NULL,NULL)
    OR EXISTS (SELECT FROM platform.mfa_open(uuidv7(),repeat('a',64)))
    OR platform.mfa_advance(uuidv7(),repeat('a',64),1,NULL) THEN
    RAISE EXCEPTION 'MIG-25 accepted an unknown session or challenge';
  END IF;
END $$;

-- MIG-05. Check effective rights, including inherited grants. OID zero is PUBLIC.
DO $$
DECLARE
  principal oid;
  relation regclass;
  col name;
  permission text;
  expected boolean;
BEGIN
  FOREACH principal IN ARRAY ARRAY[0::oid, 'rescuevision_app'::regrole::oid,
                                    'rescuevision_citizen'::regrole::oid] LOOP
    FOREACH relation IN ARRAY ARRAY['platform.citizen_otp_challenges'::regclass,
                                     'platform.citizen_sessions'::regclass] LOOP
      FOREACH permission IN ARRAY ARRAY['SELECT','INSERT','UPDATE','DELETE','TRUNCATE',
                                         'REFERENCES','TRIGGER','MAINTAIN'] LOOP
        IF has_table_privilege(principal, relation, permission) IS DISTINCT FROM false
           OR has_table_privilege(principal, relation, permission || ' WITH GRANT OPTION')
              IS DISTINCT FROM false THEN
          RAISE EXCEPTION 'MIG-05: unexpected table % on % for role %', permission, relation, principal;
        END IF;
      END LOOP;
      FOR col IN SELECT attname FROM pg_attribute
                 WHERE attrelid = relation AND attnum > 0 AND NOT attisdropped LOOP
        FOREACH permission IN ARRAY ARRAY['SELECT','INSERT','UPDATE','REFERENCES'] LOOP
          expected := principal = 'rescuevision_citizen'::regrole
            AND relation = 'platform.citizen_sessions'::regclass
            AND ((permission = 'SELECT' AND col IN ('id','citizen_id','expires_at','revoked_at'))
                 OR (permission = 'UPDATE' AND col = 'revoked_at'));
          IF has_column_privilege(principal, relation, col, permission) IS DISTINCT FROM expected
             OR has_column_privilege(principal, relation, col, permission || ' WITH GRANT OPTION')
                IS DISTINCT FROM false THEN
            RAISE EXCEPTION 'MIG-05: wrong % on %.% for role %', permission, relation, col, principal;
          END IF;
        END LOOP;
      END LOOP;
    END LOOP;
  END LOOP;
END $$;

-- The decisions approved on 19 December 2026, each both ways: the person it is
-- for succeeds and the person it is not for is refused.
BEGIN;
CREATE FUNCTION pg_temp.act(p_user uuid) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  PERFORM set_config('app.user_id', coalesce(p_user::text, ''), true);
  IF p_user IS NOT NULL THEN SET LOCAL ROLE rescuevision_app; END IF;
END $$;
-- 'ok N' with the rows touched, or the refusal. A refused statement changes nothing.
CREATE FUNCTION pg_temp.try(p_user uuid, p_sql text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE n bigint; state text; msg text;
BEGIN
  PERFORM pg_temp.act(p_user);
  BEGIN
    EXECUTE p_sql; GET DIAGNOSTICS n = ROW_COUNT;
  EXCEPTION WHEN OTHERS THEN
    GET STACKED DIAGNOSTICS state = RETURNED_SQLSTATE, msg = MESSAGE_TEXT;
    RESET ROLE; PERFORM pg_temp.act(NULL);
    RETURN CASE WHEN state LIKE 'RV%' THEN msg ELSE state END;
  END;
  RESET ROLE; PERFORM pg_temp.act(NULL);
  RETURN 'ok ' || n;
END $$;
CREATE FUNCTION pg_temp.want(p_name text, p_got text, p_want text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF p_got IS DISTINCT FROM p_want THEN RAISE EXCEPTION '%: got %, want %', p_name, p_got, p_want; END IF;
END $$;

DO $$
DECLARE
  ag uuid; ag2 uuid; plat uuid; adm uuid; cmd uuid; ana uuid; res uuid; cmd2 uuid; ana2 uuid;
  inc uuid; other uuid; done uuid; c uuid := uuidv7(); corr text;
  zone text := 'ST_SetSRID(ST_MakePoint(10.5,10.5),4326)';
  hz uuid; line uuid; alert uuid; seg bigint; seg2 bigint; n1 bigint; n2 bigint; obs bigint;
  bld uuid; bld2 uuid; cas uuid; cap uuid; img uuid; med uuid; det bigint; model uuid; job uuid; run uuid; ras uuid;
  rep uuid; rep2 uuid; cit uuid; req uuid; req2 uuid; req3 uuid; ses uuid; mis uuid; rte uuid; n bigint; x text;
BEGIN
  INSERT INTO agencies (name, agency_type) VALUES ('Approved A', 'FIRE') RETURNING id INTO ag;
  INSERT INTO agencies (name, agency_type) VALUES ('Approved B', 'EMS') RETURNING id INTO ag2;
  INSERT INTO users (agency_id, role_code, full_name, email, password_hash, status) VALUES
    (NULL, 'PLATFORM_ADMIN', 'P', 'p@od.test', 'x', 'ACTIVE') RETURNING id INTO plat;
  INSERT INTO users (agency_id, role_code, full_name, email, password_hash, status) VALUES
    (ag, 'AGENCY_ADMIN', 'M', 'm@od.test', 'x', 'ACTIVE') RETURNING id INTO adm;
  INSERT INTO users (agency_id, role_code, full_name, email, password_hash, status) VALUES
    (ag, 'COMMANDER', 'C', 'c@od.test', 'x', 'ACTIVE') RETURNING id INTO cmd;
  INSERT INTO users (agency_id, role_code, full_name, email, password_hash, status) VALUES
    (ag, 'ANALYST', 'A', 'a@od.test', 'x', 'ACTIVE') RETURNING id INTO ana;
  INSERT INTO users (agency_id, role_code, full_name, email, password_hash, status) VALUES
    (ag, 'FIELD_RESPONDER', 'R', 'r@od.test', 'x', 'ACTIVE') RETURNING id INTO res;
  INSERT INTO users (agency_id, role_code, full_name, email, password_hash, status) VALUES
    (ag2, 'COMMANDER', 'C2', 'c2@od.test', 'x', 'ACTIVE') RETURNING id INTO cmd2;
  INSERT INTO users (agency_id, role_code, full_name, email, password_hash, status) VALUES
    (ag2, 'ANALYST', 'A2', 'a2@od.test', 'x', 'ACTIVE') RETURNING id INTO ana2;
  INSERT INTO incidents (code, name, disaster_type, severity, lead_agency_id, area) VALUES
    ('OD-LIVE', 'live', 'FLOOD', 2, ag, ST_Multi(ST_MakeEnvelope(10, 10, 11, 11, 4326))) RETURNING id INTO inc;
  INSERT INTO incidents (code, name, disaster_type, severity, lead_agency_id, area) VALUES
    ('OD-OTHER', 'other', 'FLOOD', 2, ag2, ST_Multi(ST_MakeEnvelope(20, 20, 21, 21, 4326))) RETURNING id INTO other;
  INSERT INTO incidents (code, name, disaster_type, severity, lead_agency_id, area, status, closed_at) VALUES
    ('OD-CLOSED', 'closed', 'FLOOD', 2, ag, ST_Multi(ST_MakeEnvelope(30, 30, 31, 31, 4326)), 'CLOSED', now())
    RETURNING id INTO done;
  INSERT INTO incident_agencies (incident_id, agency_id, participation, status, joined_at) VALUES
    (inc, ag, 'LEAD', 'ACTIVE', now()), (inc, ag2, 'SUPPORT', 'ACTIVE', now()),
    (other, ag2, 'LEAD', 'ACTIVE', now()), (done, ag, 'LEAD', 'ACTIVE', now());
  corr := quote_literal(c) || '::uuid';

  -- OD-01, OD-02 and OD-12: a responder's flood next to a live line.
  INSERT INTO infrastructure_assets (incident_id, asset_type, geom, power_state) VALUES
    (inc, 'POWER_LINE', ST_SetSRID(ST_MakePoint(10.5, 10.5), 4326), 'ENERGIZED') RETURNING id INTO line;
  INSERT INTO road_nodes (incident_id, geom) VALUES (inc, ST_SetSRID(ST_MakePoint(10.4999, 10.5), 4326)) RETURNING id INTO n1;
  INSERT INTO road_nodes (incident_id, geom) VALUES (inc, ST_SetSRID(ST_MakePoint(10.5001, 10.5), 4326)) RETURNING id INTO n2;
  INSERT INTO road_segments (incident_id, source, target, geom, length_m, base_travel_s, cost, reverse_cost) VALUES
    (inc, n1, n2, ST_SetSRID(ST_MakeLine(ST_MakePoint(10.4999, 10.5), ST_MakePoint(10.5001, 10.5)), 4326), 20, 2, 2, 2)
    RETURNING id INTO seg;
  PERFORM pg_temp.want('OD-01 report', pg_temp.try(res, format(
    'INSERT INTO hazards (incident_id, hazard_type, geom, origin, severity, reported_by) VALUES (%L, ''FLOOD_WATER'', %s, ''RESPONDER_REPORTED'', 4, %L)',
    inc, zone, res)), 'ok 1');
  SELECT id INTO hz FROM hazards WHERE incident_id = inc;
  PERFORM pg_temp.want('OD-01 outsider', pg_temp.try(ana2, format('SELECT app.evaluate_hazards_for(%L, %s)', uuidv7(), corr)), 'hazard_not_found');
  PERFORM pg_temp.want('OD-01 agency admin', pg_temp.try(adm, format('SELECT app.evaluate_hazards_for(%L, %s)', hz, corr)), 'hazard_not_found');
  PERFORM pg_temp.want('OD-01 responder', pg_temp.try(res, format('SELECT app.evaluate_hazards_for(%L, %s)', hz, corr)), 'ok 1');
  SELECT id INTO alert FROM compound_alerts WHERE incident_id = inc;
  IF alert IS NULL OR (SELECT condition FROM road_segments WHERE id = seg) <> 'HAZARD_CLOSED'
     OR (SELECT count(*) FROM platform.incident_events WHERE incident_id = inc AND type IN ('alert.raised', 'roads.closed')) <> 2 THEN
    RAISE EXCEPTION 'OD-01: the responder''s flood raised no alert, closure or events';
  END IF;
  PERFORM pg_temp.want('OD-02 analyst ends', pg_temp.try(ana, format('UPDATE compound_alerts SET status = ''RESOLVED'' WHERE id = %L', alert)), 'ok 0');
  PERFORM pg_temp.want('OD-02 analyst deletes', pg_temp.try(ana, format('DELETE FROM compound_alerts WHERE id = %L', alert)), 'ok 0');
  PERFORM pg_temp.want('OD-02 analyst reopens', pg_temp.try(ana, format('UPDATE road_segments SET condition = ''CLEAR'' WHERE id = %s', seg)), 'ok 0');
  PERFORM pg_temp.want('OD-01 asset analyst', pg_temp.try(ana, format('SELECT app.evaluate_hazards_near_asset(%L, %s)', line, corr)), 'ok 1');
  PERFORM pg_temp.want('OD-01 asset responder', pg_temp.try(res, format('SELECT app.evaluate_hazards_near_asset(%L, %s)', line, corr)), 'asset_not_found');

  INSERT INTO media_files (storage_key, mime_type, sha256, uploaded_by_user) VALUES ('k', 'image/jpeg', repeat('a', 64), res) RETURNING id INTO med;
  INSERT INTO platform.upload_intents (purpose, incident_id, owner_user_id, quarantine_key, declared_size, declared_mime, status, result_id)
    VALUES ('HAZARD_PHOTO', inc, res, 'quarantine/' || uuidv7(), 1, 'image/jpeg', 'ACCEPTED', med);
  x := format('INSERT INTO platform.hazard_media VALUES (%L, %L)', hz, med);
  PERFORM pg_temp.want('OD-12 unreadable before', pg_temp.try(cmd2, format('SELECT FROM media_files WHERE id = %L', med)), 'ok 0');
  PERFORM pg_temp.want('OD-12 someone else', pg_temp.try(ana, x), '42501');
  PERFORM pg_temp.want('OD-12 reporter', pg_temp.try(res, x), 'ok 1');
  PERFORM pg_temp.want('OD-12 colleague reads', pg_temp.try(cmd2, format('SELECT FROM media_files WHERE id = %L', med)), 'ok 1');

  -- OD-30: a responder blocks a road a route uses.
  INSERT INTO road_segments (incident_id, source, target, geom, length_m, base_travel_s, cost, reverse_cost) VALUES
    (inc, n1, n2, ST_SetSRID(ST_MakeLine(ST_MakePoint(10.1, 10.1), ST_MakePoint(10.2, 10.1)), 4326), 20, 2, 2, 2) RETURNING id INTO seg2;
  INSERT INTO routes (incident_id, requested_by, vehicle_type, origin, destination, geom, length_m, est_travel_s)
    SELECT inc, ana, 'AMBULANCE', g, g, ST_MakeLine(g, ST_SetSRID(ST_MakePoint(10.2, 10.1), 4326)), 1, 1
      FROM (SELECT ST_SetSRID(ST_MakePoint(10.1, 10.1), 4326) AS g) p RETURNING id INTO rte;
  INSERT INTO route_segments (route_id, seq, segment_id) VALUES (rte, 1, seg2);
  PERFORM pg_temp.want('OD-30 observe', pg_temp.try(res, format(
    'INSERT INTO road_condition_observations (segment_id, condition, reported_by) VALUES (%s, ''BLOCKED'', %L)', seg2, res)), 'ok 1');
  SELECT id INTO obs FROM road_condition_observations WHERE segment_id = seg2;
  PERFORM pg_temp.want('OD-30 not theirs', pg_temp.try(ana, format('SELECT app.apply_road_observation(%s, %s)', obs, corr)), 'road_not_found');
  PERFORM pg_temp.want('OD-30 internal', pg_temp.try(res, format('SELECT platform.road_effects(%s, %s, NULL)', obs, corr)), '42501');
  PERFORM pg_temp.want('OD-30 reporter', pg_temp.try(res, format('SELECT app.apply_road_observation(%s, %s)', obs, corr)), 'ok 1');
  IF (SELECT cost FROM road_segments WHERE id = seg2) <> -1 OR (SELECT status FROM routes WHERE id = rte) <> 'INVALIDATED' THEN
    RAISE EXCEPTION 'OD-30: the blocked road did not change routing';
  END IF;

  -- OD-03 and OD-36: the authoring agency drafts, its approver decides.
  INSERT INTO reports (incident_id, report_type, title, generated_by) VALUES (inc, 'SITUATION_REPORT', 'draft', ana) RETURNING id INTO rep;
  PERFORM pg_temp.want('OD-03 title', pg_temp.try(ana, format('UPDATE reports SET title = ''other'' WHERE id = %L', rep)), '42501');
  PERFORM pg_temp.want('OD-03 approve', pg_temp.try(ana, format('UPDATE reports SET status = ''APPROVED'', approved_by = %L, approved_at = now() WHERE id = %L', ana, rep)), '42501');
  PERFORM pg_temp.want('OD-03 other agency', pg_temp.try(ana2, format('UPDATE reports SET commentary = ''x'' WHERE id = %L', rep)), 'ok 0');
  PERFORM pg_temp.want('OD-36 other approver', pg_temp.try(cmd2, format('UPDATE reports SET commentary = ''x'' WHERE id = %L', rep)), 'ok 0');
  PERFORM pg_temp.want('OD-03 submit', pg_temp.try(ana, format('UPDATE reports SET commentary = ''x'', status = ''PENDING_APPROVAL'' WHERE id = %L', rep)), 'ok 1');
  PERFORM pg_temp.want('OD-03 after submit', pg_temp.try(ana, format('UPDATE reports SET commentary = ''y'' WHERE id = %L', rep)), 'ok 0');
  x := format('INSERT INTO report_shares (report_id, agency_id, shared_by) VALUES (%L, %L, %L)', rep, ag2, cmd);
  PERFORM pg_temp.want('OD-36 unpublished', pg_temp.try(cmd, x), '42501');
  PERFORM pg_temp.want('OD-36 approver', pg_temp.try(cmd, format('UPDATE reports SET status = ''APPROVED'', approved_by = %L, approved_at = now() WHERE id = %L', cmd, rep)), 'ok 1');
  PERFORM pg_temp.want('OD-36 publish', pg_temp.try(cmd, format('UPDATE reports SET status = ''PUBLISHED'' WHERE id = %L', rep)), 'ok 1');
  PERFORM pg_temp.want('OD-36 published', pg_temp.try(cmd, x), 'ok 1');

  -- OD-06: the permission follows the job.
  x := 'INSERT INTO processing_jobs (incident_id, job_type, requested_by) VALUES (%L, %L, %L)';
  PERFORM pg_temp.want('OD-06 report by commander', pg_temp.try(cmd, format(x, inc, 'REPORT', cmd)), 'ok 1');
  PERFORM pg_temp.want('OD-06 analysis by commander', pg_temp.try(cmd, format(x, inc, 'ANALYZE', cmd)), '42501');
  PERFORM pg_temp.want('OD-06 analysis by analyst', pg_temp.try(ana, format(x, inc, 'ANALYZE', ana)), 'ok 1');
  PERFORM pg_temp.want('OD-06 report by responder', pg_temp.try(res, format(x, inc, 'REPORT', res)), '42501');

  -- OD-07 and OD-25.
  INSERT INTO capture_sessions (incident_id, source_type, phase) VALUES (inc, 'DRONE', 'POST_EVENT') RETURNING id INTO cap;
  INSERT INTO images (session_id, storage_key, sha256, width_px, height_px) VALUES (cap, 'i', repeat('b', 64), 10, 10) RETURNING id INTO img;
  PERFORM pg_temp.want('OD-25 position', pg_temp.try(ana, format('UPDATE images SET camera_position = ST_SetSRID(ST_MakePoint(10.5, 10.5, 80), 4326), gps_accuracy_m = 5 WHERE id = %L', img)), 'ok 1');
  PERFORM pg_temp.want('OD-25 other column', pg_temp.try(ana, format('UPDATE images SET sha256 = repeat(''c'', 64) WHERE id = %L', img)), '42501');
  PERFORM pg_temp.want('OD-25 responder', pg_temp.try(res, format('UPDATE images SET excluded = true, excluded_reason = ''x'' WHERE id = %L', img)), 'ok 0');
  INSERT INTO raster_products (session_id, product_type, storage_key, bounds) SELECT cap, 'ORTHOMOSAIC', 'o',
    ST_MakeEnvelope(10, 10, 11, 11, 4326) RETURNING id INTO ras;
  INSERT INTO ai_models (name, version, task, architecture) VALUES ('od', '1', 'PERSON_DETECTION', 'x') RETURNING id INTO model;
  SELECT id INTO job FROM processing_jobs WHERE incident_id = inc AND job_type = 'ANALYZE';
  INSERT INTO inference_runs (job_id, model_id, post_raster_id) VALUES (job, model, ras) RETURNING id INTO run;
  INSERT INTO person_detections (incident_id, inference_run_id, image_id, bbox_x, bbox_y, bbox_w, bbox_h, confidence, visibility, location, location_error_m, detected_at)
    VALUES (inc, run, img, 0, 0, 1, 1, 0.9, 'FULL', ST_SetSRID(ST_MakePoint(10.5, 10.5), 4326), 2, now()) RETURNING id INTO det;
  x := 'UPDATE person_detections SET review_status = ''CONFIRMED'', reviewed_by = %L, reviewed_at = now() WHERE id = %s';
  PERFORM pg_temp.want('OD-07 responder', pg_temp.try(res, format(x, res, det)), 'ok 0');
  PERFORM pg_temp.want('OD-07 in another name', pg_temp.try(cmd, format(x, ana, det)), '42501');
  PERFORM pg_temp.want('OD-07 evidence', pg_temp.try(cmd, format('UPDATE person_detections SET confidence = 1, review_status = ''CONFIRMED'', reviewed_by = %L, reviewed_at = now() WHERE id = %s', cmd, det)), '42501');
  PERFORM pg_temp.want('OD-07 reviewer', pg_temp.try(cmd, format(x, cmd, det)), 'ok 1');

  -- OD-26 and OD-33.
  INSERT INTO buildings (incident_id, footprint, source) VALUES (inc, ST_MakeEnvelope(10.5, 10.5, 10.501, 10.501, 4326), 'OSM') RETURNING id INTO bld;
  INSERT INTO buildings (incident_id, footprint, source) VALUES (other, ST_MakeEnvelope(20.5, 20.5, 20.501, 20.501, 4326), 'OSM') RETURNING id INTO bld2;
  x := 'INSERT INTO building_assessments (building_id, assessed_by, method, damage_grade, is_current) VALUES (%L, %L, ''FIELD_INSPECTION'', ''MAJOR'', %L)';
  PERFORM pg_temp.want('OD-26 current', pg_temp.try(res, format(x, bld, res, true)), '42501');
  PERFORM pg_temp.want('OD-26 in another name', pg_temp.try(res, format(x, bld, ana, false)), '42501');
  PERFORM pg_temp.want('OD-26 elsewhere', pg_temp.try(res, format(x, bld2, res, false)), '42501');
  PERFORM pg_temp.want('OD-26 propose', pg_temp.try(res, format(x, bld, res, false)), 'ok 1');
  x := 'INSERT INTO assistance_cases (incident_id, code, source, reported_by, location, building_id) VALUES (%L, ''OD-C'', ''RESPONDER_REPORT'', %L, ' || zone || ', %L)';
  PERFORM pg_temp.want('OD-33 other incident', pg_temp.try(cmd, format(x, inc, cmd, bld2)), '23514');
  PERFORM pg_temp.want('OD-33 same incident', pg_temp.try(cmd, format(x, inc, cmd, bld)), 'ok 1');

  -- OD-04, OD-31, OD-05 and OD-09.
  INSERT INTO citizens (phone) VALUES ('+201000009901') RETURNING id INTO cit;
  INSERT INTO platform.citizen_sessions (citizen_id, token_hash) VALUES (cit, repeat('9', 64)) RETURNING id INTO ses;
  INSERT INTO citizen_requests (citizen_id, request_type, location, location_accuracy_m) VALUES
    (cit, 'FIRE', ST_SetSRID(ST_MakePoint(50, 50), 4326), 5) RETURNING id INTO req;
  INSERT INTO citizen_requests (citizen_id, request_type, location, location_accuracy_m) VALUES
    (cit, 'HAZARD', ST_SetSRID(ST_MakePoint(10.9, 10.9), 4326), 5) RETURNING id INTO req2;
  INSERT INTO citizen_requests (citizen_id, request_type, location, location_accuracy_m) VALUES
    (cit, 'OTHER', ST_SetSRID(ST_MakePoint(50, 51), 4326), 5) RETURNING id INTO req3;
  x := format('SELECT FROM citizen_requests WHERE id = %L', req);
  PERFORM pg_temp.want('OD-04 commander', pg_temp.try(cmd, x), 'ok 0');
  PERFORM pg_temp.want('OD-04 admin', pg_temp.try(plat, x), 'ok 1');
  x := 'SELECT platform.triage_unmatched_request(%L, %L, %L, %s)';
  PERFORM pg_temp.want('OD-04 commander triage', pg_temp.try(cmd, format(x, req, inc, NULL, corr)), 'citizen_request_missing');
  PERFORM pg_temp.want('OD-04 closed', pg_temp.try(plat, format(x, req, done, NULL, corr)), 'incident_closed');
  PERFORM pg_temp.want('OD-04 attach', pg_temp.try(plat, format(x, req, inc, NULL, corr)), 'ok 1');
  PERFORM pg_temp.want('OD-04 twice', pg_temp.try(plat, format(x, req, inc, NULL, corr)), 'citizen_request_decided');
  PERFORM pg_temp.want('OD-04 reject', pg_temp.try(plat, format(x, req3, NULL, 'no emergency', corr)), 'ok 1');

  x := 'SELECT app.convert_citizen_request(%L, %L, %s, %L, %L, NULL, %L, %L)';
  PERFORM pg_temp.want('OD-31 responder', pg_temp.try(res, format(x, req2, 'HAZARD', corr, 'FIRE', 3, NULL, NULL)), 'citizen_request_missing');
  PERFORM pg_temp.want('OD-31 hazard', pg_temp.try(cmd, format(x, req2, 'HAZARD', corr, 'FIRE', 3, NULL, NULL)), 'ok 1');
  PERFORM pg_temp.want('OD-31 twice', pg_temp.try(cmd, format(x, req2, 'HAZARD', corr, 'FIRE', 3, NULL, NULL)), 'citizen_request_decided');
  PERFORM pg_temp.want('OD-31 closed road', pg_temp.try(cmd, format(x, req, 'ROAD_OBSERVATION', corr, NULL, NULL, seg, 'DEBRIS')), 'road_hazard_closed');
  PERFORM pg_temp.want('OD-31 road', pg_temp.try(cmd, format(x, req, 'ROAD_OBSERVATION', corr, NULL, NULL, seg2, 'DEBRIS')), 'ok 1');
  IF NOT EXISTS (SELECT FROM hazards h JOIN citizen_requests r ON r.id = h.citizen_request_id
                  WHERE r.id = req2 AND h.origin = 'CITIZEN_REPORTED' AND h.reported_by IS NULL
                    AND r.status = 'CONVERTED' AND r.verified_by = cmd) THEN
    RAISE EXCEPTION 'OD-31: the hazard does not name its citizen request and verifier';
  END IF;

  PERFORM pg_temp.want('OD-05 agency admin', pg_temp.try(adm, format('SELECT platform.set_citizen_blocked(%L, true, ''abuse'')', cit)), 'citizen_missing');
  PERFORM pg_temp.want('OD-05 agency admin history', pg_temp.try(adm, format('SELECT platform.citizen_history(%L, NULL, NULL, 10)', cit)), 'citizen_missing');
  PERFORM pg_temp.want('OD-05 history', pg_temp.try(plat, format('SELECT platform.citizen_history(%L, NULL, NULL, 2)', cit)), 'ok 2');
  PERFORM pg_temp.want('OD-05 block', pg_temp.try(plat, format('SELECT platform.set_citizen_blocked(%L, true, ''abuse'')', cit)), 'ok 1');
  PERFORM pg_temp.want('OD-05 again', pg_temp.try(plat, format('SELECT platform.set_citizen_blocked(%L, true, ''abuse'')', cit)), 'citizen_block_unchanged');
  IF EXISTS (SELECT FROM platform.citizen_sessions WHERE id = ses AND revoked_at IS NULL)
     OR NOT EXISTS (SELECT FROM audit_log WHERE action = 'CITIZEN_BLOCKED' AND entity_id = cit::text
                       AND actor_user_id = plat AND after ->> 'reason' = 'abuse') THEN
    RAISE EXCEPTION 'OD-05: the block left a session open or no audit row';
  END IF;
  IF platform.register_citizen('+201000009901') IS NOT NULL THEN RAISE EXCEPTION 'OD-09: a blocked citizen registered'; END IF;
  IF platform.register_citizen('+201000009902') IS DISTINCT FROM platform.register_citizen('+201000009902') THEN
    RAISE EXCEPTION 'OD-09: the same number has two accounts';
  END IF;
  IF has_function_privilege('rescuevision_citizen', 'platform.register_citizen(text)', 'EXECUTE') THEN
    RAISE EXCEPTION 'OD-09: an account could be opened without a code';
  END IF;

  -- OD-10 and OD-11.
  x := format('INSERT INTO teams (agency_id, name, team_type) VALUES (%L, ''OD team'', ''RESCUE_SQUAD'')', ag);
  PERFORM pg_temp.want('OD-10 other agency', pg_temp.try(cmd2, x), '42501');
  PERFORM pg_temp.want('OD-10 platform admin', pg_temp.try(plat, x), 'ok 1');
  PERFORM pg_temp.want('OD-11 lead', pg_temp.try(cmd, format('SELECT app.withdraw_from_incident(%L)', inc)), 'incident_lead_cannot_withdraw');
  PERFORM pg_temp.want('OD-11 analyst', pg_temp.try(ana2, format('SELECT app.withdraw_from_incident(%L)', inc)), 'incident_not_found');
  PERFORM pg_temp.want('OD-11 support', pg_temp.try(cmd2, format('SELECT app.withdraw_from_incident(%L)', inc)), 'ok 1');
  PERFORM pg_temp.want('OD-11 gone', pg_temp.try(cmd2, format('SELECT FROM incidents WHERE id = %L', inc)), 'ok 0');

  -- OD-37: the operator's own assets, once, newest state wins.
  INSERT INTO platform.utility_operators (key_id, name) VALUES ('grid', 'Grid');
  UPDATE infrastructure_assets SET power_state = 'UNKNOWN', state_updated_at = now() - interval '1 hour' WHERE id = line;
  x := 'SELECT platform.apply_utility_power_states(%L, repeat(%L, 64), ' || corr || ', %L)';
  PERFORM pg_temp.want('OD-37 unknown key', pg_temp.try(plat, format(x, 'nobody', '1', '[]')), 'utility_signature_invalid');
  corr := format('[{"asset_id": "%s", "power_state": "DE_ENERGIZED", "observed_at": "%s"}]', line, now());
  PERFORM pg_temp.want('OD-37 not owned', pg_temp.try(plat, format(x, 'grid', '1', corr)), 'utility_asset_not_owned');
  INSERT INTO platform.utility_operator_assets VALUES ('grid', line);
  PERFORM pg_temp.want('OD-37 owned', pg_temp.try(plat, format(x, 'grid', '1', corr)), 'ok 1');
  PERFORM pg_temp.want('OD-37 replay', pg_temp.try(plat, format(x, 'grid', '1', corr)), 'utility_signature_invalid');
  PERFORM pg_temp.want('OD-37 older', pg_temp.try(plat, format(x, 'grid', '2',
    format('[{"asset_id": "%s", "power_state": "ENERGIZED", "observed_at": "%s"}]', line, now() - interval '2 hours'))), 'ok 1');
  IF (SELECT power_state FROM infrastructure_assets WHERE id = line) <> 'DE_ENERGIZED' THEN
    RAISE EXCEPTION 'OD-37: an older reading replaced a newer one';
  END IF;
  UPDATE platform.utility_operators SET is_active = false;
  PERFORM pg_temp.want('OD-37 inactive', pg_temp.try(plat, format(x, 'grid', '3', corr)), 'utility_signature_invalid');
  PERFORM pg_temp.want('OD-37 tables', pg_temp.try(plat, 'SELECT FROM platform.utility_operators'), '42501');
  RAISE NOTICE 'Approved decisions hold both ways: OD-01 to 07, 09 to 12, 25, 26, 30, 31, 33, 36, 37';
END $$;
ROLLBACK;

BEGIN;
DO $$
DECLARE
  ag uuid; inc uuid; cmd uuid; resp uuid; m uuid; gaps bigint; imported bigint; activated timestamptz;
BEGIN
  EXECUTE 'RESET ROLE';
  -- Activation checks every incident. Resolve any demo gaps before introducing
  -- the one missing grant under test. This transaction rolls all grants back.
  PERFORM platform.import_incident_roster(jsonb_agg(to_jsonb(g)))
    FROM platform.preview_incident_scope_gaps() g;
  IF EXISTS (SELECT FROM platform.preview_incident_scope_gaps()) THEN
    RAISE EXCEPTION 'Rollout: seeded roster gaps remain after import';
  END IF;
  INSERT INTO agencies (name, agency_type) VALUES ('Rollout Agency', 'EMS') RETURNING id INTO ag;
  INSERT INTO users (agency_id, role_code, full_name, email, password_hash, status)
  VALUES (ag, 'COMMANDER', 'Rollout Cmd', 'cmd@rollout.test', 'x', 'ACTIVE') RETURNING id INTO cmd;
  INSERT INTO users (agency_id, role_code, full_name, email, password_hash, status)
  VALUES (ag, 'FIELD_RESPONDER', 'Rollout Resp', 'resp@rollout.test', 'x', 'ACTIVE') RETURNING id INTO resp;
  INSERT INTO incidents (code, name, disaster_type, severity, lead_agency_id, area)
  VALUES ('ROLLOUT-1', 'Rollout Incident', 'FLOOD', 3, ag, ST_Multi(ST_MakeEnvelope(31.20, 30.00, 31.22, 30.02, 4326)))
  RETURNING id INTO inc;
  INSERT INTO incident_agencies (incident_id, agency_id, participation, status, joined_at)
  VALUES (inc, ag, 'LEAD', 'ACTIVE', now()) ON CONFLICT (incident_id, agency_id) DO UPDATE SET status = 'ACTIVE';
  INSERT INTO missions (incident_id, agency_id, code, title, mission_type, status)
  VALUES (inc, ag, 'ROLLOUT-M1', 'Active mission', 'SEARCH_RESCUE', 'IN_PROGRESS') RETURNING id INTO m;
  INSERT INTO mission_assignments (mission_id, user_id, assigned_by, response)
  VALUES (m, resp, cmd, 'ACCEPTED');

  SELECT count(*) INTO gaps FROM platform.preview_incident_scope_gaps() WHERE incident_id = inc AND user_id = resp;
  IF gaps <> 1 THEN
    RAISE EXCEPTION 'Rollout: preview_incident_scope_gaps missed active responder without grant';
  END IF;
  BEGIN
    PERFORM platform.activate_incident_scope('owner');
    RAISE EXCEPTION 'Rollout: activate_incident_scope succeeded while active responder lacked a grant';
  EXCEPTION WHEN raise_exception THEN
    IF position('active_mission_without_grant' IN SQLERRM) = 0 THEN RAISE; END IF;
  END;

  SELECT platform.import_incident_roster(
    jsonb_build_array(jsonb_build_object('incident_id', inc, 'user_id', resp)), cmd
  ) INTO imported;
  IF imported <> 1 THEN
    RAISE EXCEPTION 'Rollout: import_incident_roster inserted % rows, expected 1', imported;
  END IF;
  SELECT count(*) INTO gaps FROM platform.preview_incident_scope_gaps() WHERE incident_id = inc;
  IF gaps <> 0 THEN
    RAISE EXCEPTION 'Rollout: preview_incident_scope_gaps still reported % gaps after import', gaps;
  END IF;
  SELECT platform.activate_incident_scope('owner') INTO activated;
  IF activated IS NULL OR NOT app.scope_enforced() THEN
    RAISE EXCEPTION 'Rollout: activate_incident_scope did not enable scope enforcement';
  END IF;
  RAISE NOTICE 'Incident scope rollout helpers verified both ways';
END $$;
ROLLBACK;

BEGIN;
DO $$
DECLARE
  ag uuid; inc uuid; resp uuid; cit uuid; req uuid; mf uuid;
  res jsonb; audit_before bigint; audit_after bigint;
BEGIN
  EXECUTE 'RESET ROLE';
  INSERT INTO agencies (name, agency_type) VALUES ('Retention Agency', 'EMS') RETURNING id INTO ag;
  INSERT INTO users (agency_id, role_code, full_name, email, password_hash, status)
  VALUES (ag, 'FIELD_RESPONDER', 'Ret Resp', 'resp@ret.test', 'x', 'ACTIVE') RETURNING id INTO resp;
  INSERT INTO incidents (code, name, disaster_type, severity, lead_agency_id, area, status, started_at, closed_at)
  VALUES ('RET-1', 'Retention Closed', 'FLOOD', 2, ag,
          ST_Multi(ST_MakeEnvelope(31.20, 30.00, 31.22, 30.02, 4326)),
          'CLOSED', now() - interval '10 days', now() - interval '1 day')
  RETURNING id INTO inc;
  INSERT INTO responder_positions (user_id, incident_id, recorded_at, geom, accuracy_m)
  VALUES (resp, inc, now() - interval '2 days', ST_SetSRID(ST_MakePoint(31.21, 30.01), 4326), 5);
  INSERT INTO citizens (phone) VALUES ('+201000009988') RETURNING id INTO cit;
  INSERT INTO citizen_requests (citizen_id, incident_id, request_type, location)
  VALUES (cit, inc, 'TRAPPED', ST_SetSRID(ST_MakePoint(31.21, 30.01), 4326)) RETURNING id INTO req;
  INSERT INTO media_files (storage_key, mime_type, sha256, uploaded_by_citizen)
  VALUES ('incidents/' || inc::text || '/media/ret-photo.jpg', 'image/jpeg', repeat('d', 64), cit)
  RETURNING id INTO mf;
  INSERT INTO citizen_request_media (request_id, media_id) VALUES (req, mf);
  INSERT INTO platform.citizen_otp_challenges (id, phone, code_hmac, requester_ip, expires_at)
  VALUES (uuidv7(), '+201000009988', decode(repeat('e', 64), 'hex'), '127.0.0.1'::inet, now() + interval '5 minutes');

  SELECT count(*) INTO audit_before FROM audit_log;

  -- Before boundaries: nothing deleted.
  EXECUTE 'SET LOCAL ROLE rescuevision_worker';
  SELECT platform.purge_expired_data(now() + interval '5 days') INTO res;
  IF (res->>'positions')::bigint <> 0 OR (res->>'citizen_requests')::bigint <> 0 OR (res->>'otp_challenges')::bigint <> 0 THEN
    RAISE EXCEPTION 'OD-35: deleted data before retention period elapsed: %', res;
  END IF;

  -- At +8 days: OTP deleted, positions and citizen requests kept.
  SELECT platform.purge_expired_data(now() + interval '8 days') INTO res;
  IF (res->>'otp_challenges')::bigint < 1 OR (res->>'positions')::bigint <> 0 THEN
    RAISE EXCEPTION 'OD-35: unexpected 8-day purge result: %', res;
  END IF;

  -- At +35 days: positions deleted, citizen requests kept.
  SELECT platform.purge_expired_data(now() + interval '35 days') INTO res;
  IF (res->>'positions')::bigint < 1 OR (res->>'citizen_requests')::bigint <> 0 THEN
    RAISE EXCEPTION 'OD-35: unexpected 35-day purge result: %', res;
  END IF;

  -- At +95 days: citizen requests deleted and media queued in platform.deleted_objects.
  SELECT platform.purge_expired_data(now() + interval '95 days') INTO res;
  IF (res->>'citizen_requests')::bigint < 1 OR (res->>'media_queued')::bigint < 1 THEN
    RAISE EXCEPTION 'OD-35: unexpected 95-day purge result: %', res;
  END IF;
  EXECUTE 'RESET ROLE';
  IF NOT EXISTS (SELECT 1 FROM platform.deleted_objects WHERE key = 'incidents/' || inc::text || '/media/ret-photo.jpg' AND reason = 'retention_od35') THEN
    RAISE EXCEPTION 'OD-35: expired citizen media was not queued in platform.deleted_objects';
  END IF;
  SELECT count(*) INTO audit_after FROM audit_log;
  IF audit_after < audit_before THEN
    RAISE EXCEPTION 'OD-35: audit_log rows were deleted';
  END IF;
  RAISE NOTICE 'OD-35 retention verified by moving the clock';
END $$;
ROLLBACK;
