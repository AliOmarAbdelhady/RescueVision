-- migrate:up
-- MIG-20 (roadmap step 3.1): agency and user administration
-- (docs/backend-plan/04-database-migrations.md, "MIG-20").
--
-- 1. OD-36: agencies_own_update let an agency admin change any column of their
--    own agency, its type and its active flag included. A column guard now
--    limits someone without agency.manage to the name, phone, jurisdiction and
--    parent agency.
-- 2. The parent agency links never form a loop (the CHECK only refuses the
--    agency being its own parent).
-- 3. Suspension and reactivation are one statement each: the status change,
--    the end of every session and token, and the lockout reset happen under
--    the user's lock in the same transaction, or not at all.
SET LOCAL lock_timeout = '2s';
SET LOCAL statement_timeout = '30s';

------------------------------------------------------------------------------
-- 1. OD-36: what an agency admin may change on their own agency.
-- "a_" prefix: fires before agencies_updated_at (alphabetical order), like
-- the users guard. A platform admin has agency.manage and is not restricted.
------------------------------------------------------------------------------
CREATE TRIGGER a_guard_columns BEFORE UPDATE ON public.agencies FOR EACH ROW
  EXECUTE FUNCTION app.restrict_update('agency.manage', 'name', 'phone', 'jurisdiction',
                                       'parent_agency_id', 'updated_at');

------------------------------------------------------------------------------
-- 2. No loops in the agency tree. Parent changes are serialised by one lock,
-- so two changes that would close a loop together cannot both pass.
------------------------------------------------------------------------------
CREATE FUNCTION platform.agency_parent_acyclic() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = platform, public, pg_temp AS $$
BEGIN
  IF NEW.parent_agency_id IS NULL THEN
    RETURN NEW;
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('rescuevision.agency_tree', 0));
  IF EXISTS (
    WITH RECURSIVE up (id, depth) AS (
      SELECT a.parent_agency_id, 1 FROM public.agencies AS a WHERE a.id = NEW.parent_agency_id
      UNION ALL
      SELECT a.parent_agency_id, up.depth + 1
      FROM up JOIN public.agencies AS a ON a.id = up.id
      WHERE up.id IS NOT NULL AND up.depth < 1000)
    SELECT 1 FROM up WHERE up.id = NEW.id) THEN
    RAISE EXCEPTION USING ERRCODE = '23514', CONSTRAINT = 'agencies_parent_acyclic',
      MESSAGE = 'the parent agency would make a loop';
  END IF;
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION platform.agency_parent_acyclic() FROM PUBLIC;

CREATE TRIGGER b_parent_acyclic BEFORE INSERT OR UPDATE OF parent_agency_id ON public.agencies
  FOR EACH ROW EXECUTE FUNCTION platform.agency_parent_acyclic();

------------------------------------------------------------------------------
-- 3. Suspension and reactivation.
-- Who may: the platform admin, or a holder of user.manage for a user of their
-- own agency who is not a platform admin (the users_agency_admin policy and
-- platform.revoke_user_sessions use the same rule). Nobody acts on themself.
-- Errors: 22023 unknown user, 42501 not allowed, 55000 wrong state or self.
------------------------------------------------------------------------------
CREATE FUNCTION platform.may_manage_user(p_agency uuid, p_role text) RETURNS boolean
LANGUAGE sql STABLE SET search_path = platform, public, pg_temp AS $$
  -- IS TRUE: with no active caller the comparisons are NULL, which must mean "no".
  SELECT (app.is_platform_admin()
          OR (app.has_permission('user.manage') AND p_agency = app.current_agency_id()
              AND p_role <> 'PLATFORM_ADMIN')) IS TRUE;
$$;
REVOKE EXECUTE ON FUNCTION platform.may_manage_user(uuid, text) FROM PUBLIC;

-- The target, checked and then locked (row, then session lock: the order of
-- platform.lock_user_sessions). Raises unless the caller may manage them.
CREATE FUNCTION platform.lock_managed_user(p_user uuid, p_action text) RETURNS public.users
LANGUAGE plpgsql VOLATILE SET search_path = platform, public, pg_temp AS $$
DECLARE
  u public.users%ROWTYPE;
BEGIN
  SELECT * INTO u FROM public.users AS x WHERE x.id = p_user AND x.deleted_at IS NULL;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = format('%s: unknown user', p_action);
  END IF;
  IF NOT platform.may_manage_user(u.agency_id, u.role_code) THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = format('%s: not allowed', p_action);
  END IF;
  IF p_user = app.current_user_id() THEN
    RAISE EXCEPTION USING ERRCODE = '55000', MESSAGE = format('%s: not on yourself', p_action);
  END IF;
  PERFORM platform.lock_user_sessions(p_user);
  -- Re-read under the lock: the state may have changed while we waited.
  SELECT * INTO u FROM public.users AS x WHERE x.id = p_user;
  RETURN u;
END $$;
REVOKE EXECUTE ON FUNCTION platform.lock_managed_user(uuid, text) FROM PUBLIC;

-- INVITED or ACTIVE -> SUSPENDED. Ends every session and every unused token
-- (an invitation link included) at once; returns how many sessions ended.
CREATE FUNCTION platform.suspend_user(p_user uuid) RETURNS bigint
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = platform, public, pg_temp AS $$
DECLARE
  u public.users%ROWTYPE;
  v_count bigint;
BEGIN
  u := platform.lock_managed_user(p_user, 'suspend_user');
  IF u.status = 'SUSPENDED' THEN
    RAISE EXCEPTION USING ERRCODE = '55000', MESSAGE = 'suspend_user: already suspended';
  END IF;
  -- The users column guard and audit trigger see the caller as the actor.
  UPDATE public.users AS x SET status = 'SUSPENDED' WHERE x.id = p_user;
  UPDATE platform.staff_sessions AS s SET revoked_at = now()
   WHERE s.user_id = p_user AND s.revoked_at IS NULL;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  UPDATE platform.user_action_tokens AS t SET consumed_at = now()
   WHERE t.user_id = p_user AND t.consumed_at IS NULL;
  RETURN v_count;
END $$;

-- SUSPENDED -> ACTIVE when the user has set a password, else back to INVITED
-- (a new invitation is then needed: suspension used up the old one). The
-- lockout is cleared, so a reactivated user can sign in at once.
CREATE FUNCTION platform.reactivate_user(p_user uuid) RETURNS user_status
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = platform, public, pg_temp AS $$
DECLARE
  u public.users%ROWTYPE;
  v_status user_status;
BEGIN
  u := platform.lock_managed_user(p_user, 'reactivate_user');
  IF u.status <> 'SUSPENDED' THEN
    RAISE EXCEPTION USING ERRCODE = '55000', MESSAGE = 'reactivate_user: not suspended';
  END IF;
  v_status := CASE WHEN platform.is_password_hash(u.password_hash) THEN 'ACTIVE' ELSE 'INVITED' END;
  UPDATE public.users AS x SET status = v_status WHERE x.id = p_user;
  UPDATE platform.user_security AS s SET failed_logins = 0, last_failed_at = NULL, locked_until = NULL
   WHERE s.user_id = p_user;
  RETURN v_status;
END $$;

REVOKE EXECUTE ON FUNCTION platform.suspend_user(uuid), platform.reactivate_user(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.suspend_user(uuid), platform.reactivate_user(uuid)
  TO rescuevision_app;

-- migrate:down
-- Forward-only (rule D1): a mistake is fixed by a new migration, never by rolling back.
