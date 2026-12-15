-- migrate:up
-- MIG-21: supply the reason consumed by the MIG-15 history triggers.
-- The API cannot issue arbitrary set_config statements (OD-08). This function
-- accepts only the note value, for one transaction and one fixed setting.
SET LOCAL lock_timeout = '2s';
SET LOCAL statement_timeout = '30s';

CREATE FUNCTION platform.set_change_note(p_note text) RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = platform, public, pg_temp AS $$
BEGIN
  IF app.current_user_id() IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'change note requires an active caller';
  END IF;
  IF length(p_note) > 2000 THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'change note exceeds history limit';
  END IF;
  PERFORM pg_catalog.set_config('app.change_note', coalesce(p_note, ''), true);
END $$;

REVOKE EXECUTE ON FUNCTION platform.set_change_note(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.set_change_note(text) TO rescuevision_app;

-- migrate:down
-- Forward only. Correct with a new migration.
