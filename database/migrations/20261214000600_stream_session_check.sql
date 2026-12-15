-- migrate:up
-- MIG-19 (roadmap step 2.7): a live-update stream checks, while it stays open,
-- that the session it was opened with is still valid
-- (docs/backend-plan/05-events-and-live-updates.md, "SSE stream").
-- platform.resolve_session cannot be used for that: it slides the web idle
-- window, so a console left open with a stream would never time out
-- (NFR-SC-04). This function only reads, and only the caller's own session.
SET LOCAL lock_timeout = '2s';
SET LOCAL statement_timeout = '30s';

-- True when the session belongs to the signed-in user (app.current_user_id())
-- and is not revoked, not past its access, idle or absolute expiry, and the
-- user is still active. Another user's session, or no identity: false.
CREATE FUNCTION platform.session_is_live(p_session uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = platform, public, pg_temp AS $$
  SELECT EXISTS (
    SELECT 1 FROM platform.staff_sessions AS s
    WHERE s.id = p_session
      AND s.user_id = app.current_user_id()
      AND s.revoked_at IS NULL
      AND s.access_expires_at > now() AND s.expires_at > now()
      AND (s.client_kind = 'MOBILE' OR s.idle_expires_at > now())
      AND platform.is_active_user(s.user_id) IS TRUE);
$$;
REVOKE EXECUTE ON FUNCTION platform.session_is_live(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.session_is_live(uuid) TO rescuevision_app;

-- migrate:down
-- Forward-only (rule D1): a mistake is fixed by a new migration, never by rolling back.
