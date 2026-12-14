-- migrate:up
-- MIG-15 and MIG-16 (roadmap step 1.4), with OD-34 and the citizen self-update
-- guard (OD-38). New CHECK and FOREIGN KEY constraints on existing tables are
-- added NOT VALID here and validated by 20261214000501 in its own transaction.
SET LOCAL lock_timeout = '2s';
SET LOCAL statement_timeout = '30s';

------------------------------------------------------------------------------
-- MIG-15: history rows record who acted and why (FR-AC-09, FR-PT-10).
-- The service sets the note with set_config('app.change_note', ..., true)
-- before the update; the worker, with no user, records a null actor and puts
-- its job ID in the note.
------------------------------------------------------------------------------
CREATE FUNCTION platform.change_note() RETURNS text
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT left(nullif(btrim(current_setting('app.change_note', true)), ''), 2000);
$$;

-- Same attributes as 15_security.sql gave them (CREATE OR REPLACE resets them).
CREATE OR REPLACE FUNCTION public.log_mission_status() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF TG_OP = 'INSERT' OR NEW.status IS DISTINCT FROM OLD.status THEN
    INSERT INTO mission_status_history (mission_id, from_status, to_status, changed_by, note)
    VALUES (NEW.id, CASE WHEN TG_OP = 'UPDATE' THEN OLD.status END, NEW.status,
            app.current_user_id(), platform.change_note());
  END IF;
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION public.log_case_changes() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_actor uuid := app.current_user_id();
  v_note  text := platform.change_note();
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO case_events (case_id, event_type, to_status, actor_id, note)
    VALUES (NEW.id, 'STATUS', NEW.status, v_actor, v_note);
  ELSE
    IF NEW.status IS DISTINCT FROM OLD.status THEN
      INSERT INTO case_events (case_id, event_type, from_status, to_status, actor_id, note)
      VALUES (NEW.id, 'STATUS', OLD.status, NEW.status, v_actor, v_note);
    END IF;
    IF NEW.triage IS DISTINCT FROM OLD.triage THEN
      INSERT INTO case_events (case_id, event_type, triage, actor_id, note)
      VALUES (NEW.id, 'TRIAGE', NEW.triage, v_actor, v_note);
    END IF;
  END IF;
  RETURN NEW;
END $$;

------------------------------------------------------------------------------
-- MIG-16: columns the screens and use cases need.
------------------------------------------------------------------------------
-- UC-11: an assignee accepts or declines with the time and a reason.
ALTER TABLE public.mission_assignments
  ADD COLUMN responded_at timestamptz,
  ADD COLUMN response_note text;
ALTER TABLE public.mission_assignments
  ADD CONSTRAINT mission_assignments_response_note
    CHECK (response_note IS NULL OR length(response_note) <= 1000) NOT VALID;
-- Backfill: an answer given before this column existed is dated by its assignment.
UPDATE public.mission_assignments SET responded_at = assigned_at
 WHERE response <> 'PENDING' AND responded_at IS NULL;
ALTER TABLE public.mission_assignments
  ADD CONSTRAINT mission_assignments_responded
    CHECK ((response = 'PENDING') = (responded_at IS NULL)) NOT VALID;

-- The server dates an answer, never the caller: stamped when the answer
-- changes, kept otherwise, cleared when it goes back to PENDING. Writers that
-- set only the answer (the demo seed, the API) satisfy the check by themselves.
CREATE FUNCTION platform.stamp_assignment_response() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF NEW.response = 'PENDING' THEN
    NEW.responded_at := NULL;
  ELSIF TG_OP = 'INSERT' OR NEW.response IS DISTINCT FROM OLD.response THEN
    NEW.responded_at := now();
  ELSE
    NEW.responded_at := OLD.responded_at;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER b_stamp_response BEFORE INSERT OR UPDATE ON public.mission_assignments
  FOR EACH ROW EXECUTE FUNCTION platform.stamp_assignment_response();

-- OD-34: an assignee without mission.assign may also give a reason. The guard
-- fires first (a_ before b_), so an assignee who sends a time is refused.
DROP TRIGGER a_guard_columns ON public.mission_assignments;
CREATE TRIGGER a_guard_columns BEFORE UPDATE ON public.mission_assignments FOR EACH ROW
  EXECUTE FUNCTION app.restrict_update('mission.assign', 'response', 'response_note');

-- SOS: location accuracy and how it was resolved (FR-FC-03).
ALTER TABLE public.sos_alerts
  ADD COLUMN location_error_m numeric(7, 2),
  ADD COLUMN resolution_note text;
ALTER TABLE public.sos_alerts
  ADD CONSTRAINT sos_alerts_location_error CHECK (location_error_m IS NULL OR location_error_m >= 0) NOT VALID;
ALTER TABLE public.sos_alerts
  ADD CONSTRAINT sos_alerts_resolution_note
    CHECK (resolution_note IS NULL OR length(resolution_note) <= 2000) NOT VALID;

-- Hazards: location accuracy of a report.
ALTER TABLE public.hazards ADD COLUMN location_error_m numeric(7, 2);
ALTER TABLE public.hazards
  ADD CONSTRAINT hazards_location_error CHECK (location_error_m IS NULL OR location_error_m >= 0) NOT VALID;

-- UC-10: a rejected citizen request says why.
ALTER TABLE public.citizen_requests ADD COLUMN rejection_reason text;
ALTER TABLE public.citizen_requests
  ADD CONSTRAINT citizen_requests_rejection_reason
    CHECK ((status <> 'REJECTED' OR rejection_reason IS NOT NULL)
           AND (rejection_reason IS NULL OR length(rejection_reason) <= 1000)) NOT VALID;

-- UC-17: who blocked a citizen, when and why.
ALTER TABLE public.citizens
  ADD COLUMN blocked_reason text,
  ADD COLUMN blocked_at timestamptz,
  ADD COLUMN blocked_by uuid;
ALTER TABLE public.citizens
  ADD CONSTRAINT citizens_blocked_complete
    CHECK (is_blocked = (blocked_at IS NOT NULL)
           AND (NOT is_blocked OR blocked_reason IS NOT NULL)
           AND (blocked_reason IS NULL OR length(blocked_reason) <= 1000)) NOT VALID;
ALTER TABLE public.citizens
  ADD CONSTRAINT citizens_blocked_by_fkey
    FOREIGN KEY (blocked_by) REFERENCES public.users (id) ON DELETE SET NULL NOT VALID;

------------------------------------------------------------------------------
-- OD-38: the citizen channel's update policy (citizens_self_update) checks
-- only that the new row is not blocked, so a blocked citizen could unblock
-- themself, and any citizen could change their verified phone number. Acting
-- as a citizen, only the name and language may change.
------------------------------------------------------------------------------
CREATE FUNCTION platform.guard_citizen_self_update() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF nullif(current_setting('app.citizen_id', true), '') IS NOT NULL
     AND (to_jsonb(NEW) - ARRAY['full_name', 'preferred_language'])
         IS DISTINCT FROM (to_jsonb(OLD) - ARRAY['full_name', 'preferred_language']) THEN
    RAISE EXCEPTION USING ERRCODE = '42501',
      MESSAGE = 'A citizen may change only their name and language';
  END IF;
  RETURN NEW;
END $$;
-- Trigger functions are checked for EXECUTE when the trigger is created, not
-- when it fires, so this needs no grant.
CREATE TRIGGER a_guard_citizen_self BEFORE UPDATE ON public.citizens FOR EACH ROW
  EXECUTE FUNCTION platform.guard_citizen_self_update();

-- migrate:down
-- Forward-only (rule D1): a mistake is fixed by a new migration, never by rolling back.
