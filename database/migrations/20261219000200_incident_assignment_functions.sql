-- migrate:up
-- Individual incident access, part 2 of 4 (docs/ingest-plan/02-incident-access.md, step 05).
-- Who may see what is computed once, from a user id, in private functions. The
-- app.* helpers (part 3) call them only with the signed-in user, so no caller
-- can ask about somebody else. The worker gets narrow checks of its own.
--
-- Errors: SQLSTATE RV403, RV404, RV409 or RV422, with the problem code as the message.
SET LOCAL lock_timeout = '2s';
SET LOCAL statement_timeout = '30s';

------------------------------------------------------------------------------
-- The switch. One row. The owner turns it on once, after the roster review
-- (docs/DEPLOY.md). It never goes back: rolling back to agency-wide visibility
-- is not a recovery path (07, "Cutover and proof").
------------------------------------------------------------------------------
CREATE TABLE platform.incident_scope (
  singleton    boolean     PRIMARY KEY DEFAULT true CHECK (singleton),
  enforced_at  timestamptz,
  activated_by text
);
INSERT INTO platform.incident_scope DEFAULT VALUES;
ALTER TABLE platform.incident_scope ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON platform.incident_scope FROM PUBLIC;

CREATE FUNCTION platform.keep_incident_scope() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  RAISE EXCEPTION USING ERRCODE = '55000',
    MESSAGE = 'individual incident access cannot be switched off; correct the grants instead';
END $$;
REVOKE EXECUTE ON FUNCTION platform.keep_incident_scope() FROM PUBLIC;
CREATE TRIGGER keep_enforced BEFORE UPDATE ON platform.incident_scope
  FOR EACH ROW WHEN (OLD.enforced_at IS NOT NULL) EXECUTE FUNCTION platform.keep_incident_scope();
CREATE TRIGGER keep_row BEFORE DELETE ON platform.incident_scope
  FOR EACH ROW EXECUTE FUNCTION platform.keep_incident_scope();

CREATE FUNCTION app.scope_enforced() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = platform, public, pg_temp AS $$
  -- A missing row is treated as enforced: fail closed.
  SELECT coalesce((SELECT enforced_at IS NOT NULL FROM platform.incident_scope), true);
$$;
REVOKE EXECUTE ON FUNCTION app.scope_enforced() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.scope_enforced() TO rescuevision_app, rescuevision_worker;

------------------------------------------------------------------------------
-- The predicates of 07, for one user. Private to the owner.
------------------------------------------------------------------------------
-- V with enforcement on: platform admins, then commanders and agency admins of
-- an actively joined incident, then analysts and responders with a live grant.
CREATE FUNCTION platform.scoped_incidents(p_user uuid) RETURNS uuid[]
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = platform, public, pg_temp AS $$
  SELECT coalesce((
    SELECT CASE WHEN u.role_code = 'PLATFORM_ADMIN'
      THEN (SELECT array_agg(i.id) FROM incidents i)
      ELSE (SELECT array_agg(ia.incident_id)
              FROM incident_agencies ia
              JOIN agencies a ON a.id = ia.agency_id AND a.is_active
             WHERE ia.agency_id = u.agency_id AND ia.status = 'ACTIVE'
               AND EXISTS (SELECT FROM role_permissions rp
                            WHERE rp.role_code = u.role_code AND rp.permission_code = 'incident.view')
               AND (u.role_code IN ('COMMANDER', 'AGENCY_ADMIN')
                    OR (u.role_code IN ('ANALYST', 'FIELD_RESPONDER') AND EXISTS (
                         SELECT FROM platform.incident_assignments g
                          WHERE g.incident_id = ia.incident_id AND g.agency_id = u.agency_id
                            AND g.user_id = u.id AND g.role_code = u.role_code
                            AND g.state = 'ACTIVE' AND g.accepted_at <= statement_timestamp()
                            AND g.closed_at IS NULL
                            AND (g.expires_at IS NULL OR g.expires_at > statement_timestamp())))))
      END
      FROM users u WHERE u.id = p_user AND u.status = 'ACTIVE' AND u.deleted_at IS NULL),
    '{}'::uuid[]);
$$;

-- The rule before activation: the agency joined it, or it is a historical
-- reference (app.visible_incident_ids() of 15_security.sql, unchanged).
CREATE FUNCTION platform.agency_incidents(p_user uuid) RETURNS uuid[]
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = platform, public, pg_temp AS $$
  SELECT coalesce((
    SELECT CASE WHEN u.role_code = 'PLATFORM_ADMIN'
      THEN (SELECT array_agg(i.id) FROM incidents i)
      ELSE (SELECT array_agg(DISTINCT x) FROM (
              SELECT ia.incident_id AS x FROM incident_agencies ia
               WHERE ia.agency_id = u.agency_id AND ia.status = 'ACTIVE'
              UNION
              SELECT i.id FROM incidents i WHERE i.is_historical) s)
      END
      FROM users u WHERE u.id = p_user AND u.status = 'ACTIVE' AND u.deleted_at IS NULL),
    '{}'::uuid[]);
$$;

CREATE FUNCTION platform.visible_incidents(p_user uuid) RETURNS uuid[]
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = platform, public, pg_temp AS $$
  SELECT CASE WHEN app.scope_enforced() THEN platform.scoped_incidents(p_user)
              ELSE platform.agency_incidents(p_user) END;
$$;

-- Missions a person works on: assigned directly or through a current team,
-- neither released nor declined.
CREATE FUNCTION platform.missions_of(p_user uuid) RETURNS uuid[]
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = platform, public, pg_temp AS $$
  SELECT coalesce(array_agg(DISTINCT ma.mission_id), '{}'::uuid[])
    FROM mission_assignments ma
    JOIN missions m ON m.id = ma.mission_id
    LEFT JOIN team_members tm ON tm.team_id = ma.team_id AND tm.left_at IS NULL
   WHERE ma.released_at IS NULL AND ma.response <> 'DECLINED'
     AND p_user IN (ma.user_id, tm.user_id)
     AND m.incident_id = ANY (platform.visible_incidents(p_user));
$$;

REVOKE EXECUTE ON FUNCTION platform.scoped_incidents(uuid), platform.agency_incidents(uuid),
  platform.visible_incidents(uuid), platform.missions_of(uuid) FROM PUBLIC;

------------------------------------------------------------------------------
-- Closing grants, and stopping what the person still had running.
------------------------------------------------------------------------------
-- Losing access cancels the person's queued and running work in the incident.
-- Clearing the lease fences off a worker that is still computing: every result
-- is committed only under a live lease. Unfinished uploads are refused.
CREATE FUNCTION platform.stop_user_work(p_user uuid, p_incident uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = platform, public, pg_temp AS $$
BEGIN
  IF NOT app.scope_enforced() THEN RETURN; END IF;
  UPDATE processing_jobs
     SET status = 'FAILED', error_code = 'authority_revoked', finished_at = now(),
         lease_token = NULL, lease_expires_at = NULL
   WHERE requested_by = p_user AND incident_id = p_incident AND status IN ('QUEUED', 'RUNNING');
  UPDATE platform.upload_intents SET status = 'REJECTED', reject_code = 'authority_revoked'
   WHERE owner_user_id = p_user AND incident_id = p_incident AND status IN ('UPLOADED', 'VERIFYING');
  UPDATE platform.upload_intents SET status = 'EXPIRED'
   WHERE owner_user_id = p_user AND incident_id = p_incident AND status = 'PENDING';
END $$;

CREATE FUNCTION platform.assignment_closed() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = platform, public, pg_temp AS $$
BEGIN
  PERFORM platform.stop_user_work(NEW.user_id, NEW.incident_id);
  RETURN NULL;
END $$;
CREATE TRIGGER stop_work AFTER UPDATE ON platform.incident_assignments
  FOR EACH ROW WHEN (OLD.state = 'ACTIVE' AND NEW.state <> 'ACTIVE')
  EXECUTE FUNCTION platform.assignment_closed();

-- The roster changed: tell the managers of that agency, and nobody else. Runs
-- for every transition, also an expiry, a withdrawal or a suspension.
CREATE FUNCTION platform.assignment_changed() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = platform, public, pg_temp AS $$
DECLARE
  v_correlation text := current_setting('app.correlation_id', true);
  v_managers jsonb;
BEGIN
  SELECT jsonb_agg(m.id) INTO v_managers FROM (
    SELECT u.id FROM users u WHERE u.agency_id = NEW.agency_id AND u.status = 'ACTIVE'
       AND u.deleted_at IS NULL AND u.role_code IN ('COMMANDER', 'AGENCY_ADMIN')
     ORDER BY u.id LIMIT 200) m;
  IF v_managers IS NOT NULL THEN
    PERFORM platform.append_event_system(
      NEW.incident_id, 'incident.assignment.changed', 1,
      jsonb_build_array(jsonb_build_object('users', v_managers)),
      jsonb_build_object('assignment_id', NEW.id, 'version', NEW.version, 'state', NEW.state),
      CASE WHEN v_correlation ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
           THEN v_correlation::uuid ELSE uuidv7() END,
      app.current_user_id(), NULL);
  END IF;
  RETURN NULL;
END $$;
REVOKE EXECUTE ON FUNCTION platform.assignment_changed() FROM PUBLIC;
CREATE TRIGGER y_changed AFTER INSERT OR UPDATE ON platform.incident_assignments
  FOR EACH ROW EXECUTE FUNCTION platform.assignment_changed();

-- An agency that leaves loses every grant and offer of its people. Joining
-- again starts with an empty roster.
CREATE FUNCTION platform.close_agency_grants() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = platform, public, pg_temp AS $$
BEGIN
  UPDATE platform.incident_assignments
     SET state = 'REVOKED', closed_at = now(), closed_by = app.current_user_id(),
         reason = 'participation_ended', version = version + 1
   WHERE incident_id = NEW.incident_id AND agency_id = NEW.agency_id AND state IN ('PENDING', 'ACTIVE');
  RETURN NULL;
END $$;
CREATE TRIGGER z_close_grants AFTER UPDATE OF status ON public.incident_agencies
  FOR EACH ROW WHEN (OLD.status = 'ACTIVE' AND NEW.status <> 'ACTIVE')
  EXECUTE FUNCTION platform.close_agency_grants();

-- A suspended, deleted, moved or re-roled person keeps no grant.
CREATE FUNCTION platform.close_user_grants() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = platform, public, pg_temp AS $$
BEGIN
  UPDATE platform.incident_assignments
     SET state = 'REVOKED', closed_at = now(), closed_by = app.current_user_id(),
         reason = 'account_changed', version = version + 1
   WHERE user_id = NEW.id AND state IN ('PENDING', 'ACTIVE');
  RETURN NULL;
END $$;
CREATE TRIGGER z_close_grants AFTER UPDATE OF status, role_code, agency_id, deleted_at ON public.users
  FOR EACH ROW WHEN ((OLD.status = 'ACTIVE' AND NEW.status <> 'ACTIVE')
    OR OLD.role_code IS DISTINCT FROM NEW.role_code
    OR OLD.agency_id IS DISTINCT FROM NEW.agency_id
    OR (OLD.deleted_at IS NULL AND NEW.deleted_at IS NOT NULL))
  EXECUTE FUNCTION platform.close_user_grants();

REVOKE EXECUTE ON FUNCTION platform.stop_user_work(uuid, uuid), platform.assignment_closed(),
  platform.close_agency_grants(), platform.close_user_grants() FROM PUBLIC;

-- Past-due offers and grants. They already give no access (the predicate reads
-- the clock); this records the end and frees the open row. The worker calls it.
CREATE FUNCTION platform.expire_incident_assignments() RETURNS bigint
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = platform, public, pg_temp AS $$
  WITH due AS (
    SELECT id FROM platform.incident_assignments
     WHERE state IN ('PENDING', 'ACTIVE') AND expires_at <= now()
     ORDER BY expires_at LIMIT 100 FOR UPDATE SKIP LOCKED
  ), closed AS (
    UPDATE platform.incident_assignments g
       SET state = 'EXPIRED', closed_at = now(), version = g.version + 1
      FROM due WHERE g.id = due.id RETURNING 1)
  SELECT count(*) FROM closed;
$$;
REVOKE EXECUTE ON FUNCTION platform.expire_incident_assignments() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.expire_incident_assignments() TO rescuevision_worker;

------------------------------------------------------------------------------
-- Commands of the signed-in user.
------------------------------------------------------------------------------
-- Manager(i, own agency) of 07. Holds before activation too, so rosters can be
-- prepared; a closed or historical incident keeps its roster (reading only).
CREATE FUNCTION app.manages_incident_roster(p_incident uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = platform, public, pg_temp AS $$
  SELECT EXISTS (
    SELECT FROM users u
      JOIN agencies a ON a.id = u.agency_id AND a.is_active
      JOIN incident_agencies ia ON ia.agency_id = u.agency_id AND ia.incident_id = p_incident
                               AND ia.status = 'ACTIVE'
     WHERE u.id = app.current_user_id() AND u.role_code IN ('COMMANDER', 'AGENCY_ADMIN')
       AND app.has_permission('incident.assign') AND app.has_permission('incident.view'));
$$;
REVOKE EXECUTE ON FUNCTION app.manages_incident_roster(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.manages_incident_roster(uuid) TO rescuevision_app;

CREATE POLICY incident_assignments_manager ON platform.incident_assignments
  FOR SELECT TO rescuevision_app
  USING (agency_id = (SELECT app.current_agency_id()) AND app.manages_incident_roster(incident_id));
-- A person sees their own live grant. A pending offer shows only through
-- platform.my_invitations(), which does not name the incident.
CREATE POLICY incident_assignments_own ON platform.incident_assignments
  FOR SELECT TO rescuevision_app
  USING (user_id = (SELECT app.current_user_id()) AND state = 'ACTIVE'
         AND (expires_at IS NULL OR expires_at > statement_timestamp()));

-- Locks the participation, then the person, so a withdrawal, a suspension or a
-- role change either commits first and is seen here, or waits and then closes
-- the new grant through its trigger.
CREATE FUNCTION platform.lock_assignable(p_incident uuid, p_user uuid) RETURNS public.users
LANGUAGE plpgsql VOLATILE SET search_path = platform, public, pg_temp AS $$
DECLARE
  u public.users%ROWTYPE;
BEGIN
  IF app.manages_incident_roster(p_incident) IS NOT TRUE THEN
    RAISE EXCEPTION USING ERRCODE = 'RV404', MESSAGE = 'incident_not_found';
  END IF;
  PERFORM FROM incident_agencies WHERE incident_id = p_incident
     AND agency_id = app.current_agency_id() AND status = 'ACTIVE' FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'RV404', MESSAGE = 'incident_not_found';
  END IF;
  SELECT * INTO u FROM users x WHERE x.id = p_user AND x.agency_id = app.current_agency_id()
     AND x.status = 'ACTIVE' AND x.deleted_at IS NULL
     AND x.role_code IN ('ANALYST', 'FIELD_RESPONDER') AND x.id <> app.current_user_id()
     FOR SHARE;
  IF NOT FOUND THEN
    -- Not told apart: another agency's person, a wrong role, or nobody.
    RAISE EXCEPTION USING ERRCODE = 'RV409', MESSAGE = 'staff_not_assignable';
  END IF;
  RETURN u;
END $$;
REVOKE EXECUTE ON FUNCTION platform.lock_assignable(uuid, uuid) FROM PUBLIC;

CREATE FUNCTION platform.assign_to_incident(
  p_incident uuid, p_user uuid, p_offer boolean, p_expires timestamptz
) RETURNS uuid
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = platform, public, pg_temp AS $$
DECLARE
  u public.users%ROWTYPE;
  v_id uuid;
BEGIN
  u := platform.lock_assignable(p_incident, p_user);
  IF p_expires IS NOT NULL AND p_expires <= now() THEN
    RAISE EXCEPTION USING ERRCODE = 'RV422', MESSAGE = 'assignment_expiry_past';
  END IF;
  -- A row whose time has run out no longer blocks a new grant.
  UPDATE platform.incident_assignments SET state = 'EXPIRED', closed_at = now(), version = version + 1
   WHERE incident_id = p_incident AND user_id = p_user
     AND state IN ('PENDING', 'ACTIVE') AND expires_at <= now();
  INSERT INTO platform.incident_assignments
    (incident_id, agency_id, user_id, role_code, issued_by, state, accepted_at, expires_at)
  VALUES (p_incident, u.agency_id, u.id, u.role_code, app.current_user_id(),
          CASE WHEN p_offer THEN 'PENDING' ELSE 'ACTIVE' END,
          CASE WHEN p_offer THEN NULL ELSE now() END,
          CASE WHEN p_offer THEN coalesce(p_expires, now() + interval '24 hours') ELSE p_expires END)
  ON CONFLICT (incident_id, user_id) WHERE state IN ('PENDING', 'ACTIVE') DO NOTHING
  RETURNING id INTO v_id;
  IF v_id IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = 'RV409', MESSAGE = 'assignment_exists';
  END IF;
  -- An account notice: it names neither the incident nor the person who sent it.
  INSERT INTO notifications (user_id, incident_id, kind, title, body, severity, next_delivery_at)
  VALUES (u.id, NULL, 'INVITATION', 'notifications.invitation.title', 'notifications.invitation.body', 3, now());
  RETURN v_id;
END $$;

CREATE FUNCTION platform.revoke_incident_assignment(
  p_incident uuid, p_assignment uuid, p_version bigint, p_reason text
) RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = platform, public, pg_temp AS $$
DECLARE
  g platform.incident_assignments%ROWTYPE;
BEGIN
  IF app.manages_incident_roster(p_incident) IS NOT TRUE THEN
    RAISE EXCEPTION USING ERRCODE = 'RV404', MESSAGE = 'incident_not_found';
  END IF;
  SELECT * INTO g FROM platform.incident_assignments
   WHERE id = p_assignment AND incident_id = p_incident AND agency_id = app.current_agency_id()
   FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'RV404', MESSAGE = 'assignment_not_found';
  END IF;
  IF g.version IS DISTINCT FROM p_version THEN
    RAISE EXCEPTION USING ERRCODE = 'RV409', MESSAGE = 'assignment_changed';
  END IF;
  IF g.state NOT IN ('PENDING', 'ACTIVE') THEN
    RAISE EXCEPTION USING ERRCODE = 'RV409', MESSAGE = 'assignment_closed';
  END IF;
  UPDATE platform.incident_assignments
     SET state = 'REVOKED', closed_at = now(), closed_by = app.current_user_id(),
         reason = p_reason, version = version + 1
   WHERE id = g.id;
END $$;

-- The recipient's answer. The issuer must still be able to give this access
-- and the recipient must still be the person it was offered to.
CREATE FUNCTION platform.answer_incident_assignment(
  p_assignment uuid, p_version bigint, p_accept boolean
) RETURNS uuid
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = platform, public, pg_temp AS $$
DECLARE
  g platform.incident_assignments%ROWTYPE;
BEGIN
  SELECT * INTO g FROM platform.incident_assignments
   WHERE id = p_assignment AND user_id = app.current_user_id();
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'RV404', MESSAGE = 'invitation_not_found';
  END IF;
  -- The lock order of a grant: participation, person, grant.
  PERFORM FROM incident_agencies WHERE incident_id = g.incident_id AND agency_id = g.agency_id FOR SHARE;
  PERFORM FROM users WHERE id = g.user_id FOR SHARE;
  SELECT * INTO g FROM platform.incident_assignments WHERE id = p_assignment FOR UPDATE;
  IF g.state <> 'PENDING' OR g.expires_at <= now() OR g.version IS DISTINCT FROM p_version THEN
    RAISE EXCEPTION USING ERRCODE = 'RV409', MESSAGE = 'invitation_not_open';
  END IF;
  IF p_accept AND NOT (
       EXISTS (SELECT FROM users u JOIN agencies a ON a.id = u.agency_id AND a.is_active
                WHERE u.id = g.user_id AND u.status = 'ACTIVE' AND u.deleted_at IS NULL
                  AND u.role_code = g.role_code AND u.agency_id = g.agency_id)
       AND EXISTS (SELECT FROM incident_agencies ia WHERE ia.incident_id = g.incident_id
                      AND ia.agency_id = g.agency_id AND ia.status = 'ACTIVE')
       AND EXISTS (SELECT FROM users m JOIN role_permissions rp ON rp.role_code = m.role_code
                      AND rp.permission_code = 'incident.assign'
                    WHERE m.id = g.issued_by AND m.status = 'ACTIVE' AND m.deleted_at IS NULL
                      AND m.agency_id = g.agency_id AND m.role_code IN ('COMMANDER', 'AGENCY_ADMIN'))) THEN
    RAISE EXCEPTION USING ERRCODE = 'RV409', MESSAGE = 'invitation_not_open';
  END IF;
  UPDATE platform.incident_assignments
     SET state = CASE WHEN p_accept THEN 'ACTIVE' ELSE 'DECLINED' END,
         accepted_at = CASE WHEN p_accept THEN now() END,
         closed_at = CASE WHEN p_accept THEN NULL ELSE now() END,
         closed_by = CASE WHEN p_accept THEN NULL ELSE g.user_id END,
         -- An offer's deadline is for answering it; accepted access has none.
         expires_at = CASE WHEN p_accept THEN NULL ELSE expires_at END,
         version = version + 1
   WHERE id = g.id;
  RETURN g.incident_id;
END $$;

-- The account inbox: offers to this person, and invitations to their agency
-- when they command it. No incident name, area or staff (UC-01, 02).
CREATE FUNCTION platform.my_invitations()
RETURNS TABLE (id uuid, kind text, invited_at timestamptz, expires_at timestamptz, version bigint)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = platform, public, pg_temp AS $$
  SELECT g.id, 'STAFF', g.invited_at, g.expires_at, g.version
    FROM platform.incident_assignments g
   WHERE g.user_id = app.current_user_id() AND g.state = 'PENDING' AND g.expires_at > now()
  UNION ALL
  SELECT ia.invitation_id, 'AGENCY', ia.invited_at, NULL, ia.version
    FROM incident_agencies ia JOIN incidents i ON i.id = ia.incident_id
   WHERE ia.agency_id = app.current_agency_id() AND ia.status = 'INVITED'
     AND app.current_role_code() = 'COMMANDER' AND app.has_permission('incident.invite')
     AND i.status <> 'CLOSED' AND NOT i.is_historical;
$$;

-- A commander answers for the agency, by the opaque id or by the incident id of
-- the older route. Returns the incident and the receipt of the own agency.
CREATE FUNCTION platform.answer_agency_invitation(
  p_invitation uuid, p_incident uuid, p_version bigint, p_accept boolean
) RETURNS public.incident_agencies
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = platform, public, pg_temp AS $$
DECLARE
  ia public.incident_agencies%ROWTYPE;
  i public.incidents%ROWTYPE;
BEGIN
  IF num_nonnulls(p_invitation, p_incident) <> 1 OR app.current_role_code() IS DISTINCT FROM 'COMMANDER'
     OR NOT app.has_permission('incident.invite') THEN
    RAISE EXCEPTION USING ERRCODE = 'RV404', MESSAGE = 'invitation_not_found';
  END IF;
  SELECT * INTO ia FROM incident_agencies x
   WHERE x.agency_id = app.current_agency_id()
     AND (x.invitation_id = p_invitation OR x.incident_id = p_incident) FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'RV404', MESSAGE = 'invitation_not_found';
  END IF;
  SELECT * INTO i FROM incidents x WHERE x.id = ia.incident_id;
  IF i.is_historical THEN
    RAISE EXCEPTION USING ERRCODE = 'RV403', MESSAGE = 'incident_read_only';
  ELSIF i.status = 'CLOSED' THEN
    RAISE EXCEPTION USING ERRCODE = 'RV409', MESSAGE = 'incident_closed';
  ELSIF ia.status <> 'INVITED' OR ia.version IS DISTINCT FROM coalesce(p_version, ia.version) THEN
    RAISE EXCEPTION USING ERRCODE = 'RV409', MESSAGE = 'invitation_not_open';
  END IF;
  UPDATE incident_agencies x
     SET status = CASE WHEN p_accept THEN 'ACTIVE' ELSE 'WITHDRAWN' END::participation_status,
         joined_at = CASE WHEN p_accept THEN now() END
   WHERE x.incident_id = ia.incident_id AND x.agency_id = ia.agency_id
  RETURNING * INTO ia;
  RETURN ia;
END $$;

-- People a mission assignment would reach who have no access to its incident.
CREATE FUNCTION platform.staff_without_access(p_incident uuid, p_team uuid, p_user uuid) RETURNS uuid[]
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = platform, public, pg_temp AS $$
  SELECT CASE WHEN app.scope_enforced() AND app.manages_incident_roster(p_incident) THEN
    coalesce((SELECT array_agg(u.id ORDER BY u.id) FROM users u
      WHERE u.agency_id = app.current_agency_id() AND u.status = 'ACTIVE' AND u.deleted_at IS NULL
        AND u.role_code IN ('ANALYST', 'FIELD_RESPONDER')
        AND (u.id = p_user OR EXISTS (SELECT FROM team_members t
               WHERE t.team_id = p_team AND t.user_id = u.id AND t.left_at IS NULL))
        AND NOT p_incident = ANY (platform.scoped_incidents(u.id))), '{}'::uuid[])
    ELSE '{}'::uuid[] END;
$$;

-- The database wall for the same rule: no mission reaches a person without access.
CREATE FUNCTION platform.require_assignee_access() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = platform, public, pg_temp AS $$
BEGIN
  IF app.current_user_id() IS NOT NULL AND cardinality(platform.staff_without_access(
       (SELECT m.incident_id FROM missions m WHERE m.id = NEW.mission_id), NEW.team_id, NEW.user_id)) > 0 THEN
    RAISE EXCEPTION USING ERRCODE = 'RV409', MESSAGE = 'assignee_access_missing';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER c_require_access BEFORE INSERT ON public.mission_assignments
  FOR EACH ROW EXECUTE FUNCTION platform.require_assignee_access();

REVOKE EXECUTE ON FUNCTION platform.assign_to_incident(uuid, uuid, boolean, timestamptz),
  platform.revoke_incident_assignment(uuid, uuid, bigint, text),
  platform.answer_incident_assignment(uuid, bigint, boolean), platform.my_invitations(),
  platform.answer_agency_invitation(uuid, uuid, bigint, boolean),
  platform.staff_without_access(uuid, uuid, uuid), platform.require_assignee_access() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.assign_to_incident(uuid, uuid, boolean, timestamptz),
  platform.revoke_incident_assignment(uuid, uuid, bigint, text),
  platform.answer_incident_assignment(uuid, bigint, boolean), platform.my_invitations(),
  platform.answer_agency_invitation(uuid, uuid, bigint, boolean),
  platform.staff_without_access(uuid, uuid, uuid) TO rescuevision_app;

------------------------------------------------------------------------------
-- The worker acts for the person who asked. It may ask two yes-or-no questions.
------------------------------------------------------------------------------
-- May this job still run? Its requester can still see a live incident.
CREATE FUNCTION platform.job_authorized(p_job uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = platform, public, pg_temp AS $$
  SELECT coalesce((SELECT NOT app.scope_enforced() OR j.requested_by IS NULL
       OR j.incident_id = ANY (platform.scoped_incidents(j.requested_by))
     FROM processing_jobs j WHERE j.id = p_job), false);
$$;
-- May this person still be told about this incident and mission?
CREATE FUNCTION platform.may_notify(p_user uuid, p_incident uuid, p_mission uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = platform, public, pg_temp AS $$
  SELECT NOT app.scope_enforced() OR p_incident IS NULL
    OR (p_incident = ANY (platform.scoped_incidents(p_user))
        AND (p_mission IS NULL OR p_mission = ANY (platform.missions_of(p_user))
             OR EXISTS (SELECT FROM users u WHERE u.id = p_user AND u.role_code IN ('COMMANDER', 'ANALYST'))));
$$;
REVOKE EXECUTE ON FUNCTION platform.job_authorized(uuid),
  platform.may_notify(uuid, uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.job_authorized(uuid),
  platform.may_notify(uuid, uuid, uuid) TO rescuevision_worker;

-- migrate:down
-- Forward only.
