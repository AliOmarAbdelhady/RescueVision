-- migrate:up
-- OD-35: data retention purge functions (docs/DATABASE.md, D6).
-- Schedule approved on 19 December 2026:
--   - Positions and position events: 24 hours after incident close + 30 days (31 days).
--   - Citizen requests and their media: 90 days after incident close (or 90 days after
--     rejection for unmatched requests). Object keys are queued in platform.deleted_objects.
--   - One-time codes, expired/revoked sessions, and idempotency keys: 7 days.
--   - Audit log: retained (never deleted by this function).
SET LOCAL lock_timeout = '2s';
SET LOCAL statement_timeout = '30s';

CREATE FUNCTION platform.purge_expired_data(p_now timestamptz DEFAULT now())
RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = platform, public, pg_temp AS $$
DECLARE
  v_positions        bigint := 0;
  v_events           bigint := 0;
  v_citizen_requests bigint := 0;
  v_media_queued     bigint := 0;
  v_otp              bigint := 0;
  v_tokens           bigint := 0;
  v_cit_sessions     bigint := 0;
  v_staff_sessions   bigint := 0;
  v_idempotency      bigint := 0;
BEGIN
  -- 1. Responder positions: 31 days (24h + 30d) after incident close.
  WITH due AS (
    SELECT rp.id, rp.recorded_at
      FROM public.responder_positions rp
      LEFT JOIN public.incidents i ON i.id = rp.incident_id
     WHERE (i.id IS NOT NULL AND i.status = 'CLOSED' AND i.closed_at + interval '31 days' <= p_now)
        OR (rp.incident_id IS NULL AND rp.recorded_at + interval '31 days' <= p_now)
     ORDER BY rp.recorded_at LIMIT 100
  ), gone AS (
    DELETE FROM public.responder_positions rp
     USING due
     WHERE rp.id = due.id AND rp.recorded_at = due.recorded_at
    RETURNING 1
  )
  SELECT count(*) INTO v_positions FROM gone;

  -- 2. Expired events and closed-incident position events.
  WITH due AS (
    SELECT e.incident_id, e.seq
      FROM platform.incident_events e
      LEFT JOIN public.incidents i ON i.id = e.incident_id
     WHERE (e.expires_at IS NOT NULL AND e.expires_at <= p_now)
        OR (e.type = 'responder.position' AND i.status = 'CLOSED'
            AND i.closed_at + interval '31 days' <= p_now)
     ORDER BY e.occurred_at LIMIT 100
  ), gone AS (
    DELETE FROM platform.incident_events e
     USING due
     WHERE e.incident_id = due.incident_id AND e.seq = due.seq
    RETURNING 1
  )
  SELECT count(*) INTO v_events FROM gone;

  -- 3. Citizen requests and linked media: 90 days after incident close.
  WITH due_req AS (
    SELECT cr.id
      FROM public.citizen_requests cr
      LEFT JOIN public.incidents i ON i.id = cr.incident_id
     WHERE (i.id IS NOT NULL AND i.status = 'CLOSED' AND i.closed_at + interval '90 days' <= p_now)
        OR (cr.incident_id IS NULL AND cr.status = 'REJECTED'
            AND cr.created_at + interval '90 days' <= p_now)
     ORDER BY cr.created_at LIMIT 100
  ), linked_media AS (
    SELECT DISTINCT mf.id, mf.storage_key
      FROM due_req dr
      JOIN public.citizen_request_media crm ON crm.request_id = dr.id
      JOIN public.media_files mf ON mf.id = crm.media_id
  ), queued AS (
    INSERT INTO platform.deleted_objects (key, reason)
    SELECT lm.storage_key, 'retention_od35' FROM linked_media lm
    ON CONFLICT (key) DO NOTHING
    RETURNING 1
  ), gone_req AS (
    DELETE FROM public.citizen_requests cr
     USING due_req dr
     WHERE cr.id = dr.id
    RETURNING 1
  ), gone_media AS (
    DELETE FROM public.media_files mf
     USING linked_media lm
     WHERE mf.id = lm.id
       AND NOT EXISTS (SELECT 1 FROM public.citizen_request_media crm WHERE crm.media_id = mf.id)
       AND NOT EXISTS (SELECT 1 FROM public.case_events ce WHERE ce.media_id = mf.id)
       AND NOT EXISTS (SELECT 1 FROM public.sos_alerts sa WHERE sa.media_id = mf.id)
       AND NOT EXISTS (SELECT 1 FROM platform.hazard_media hm WHERE hm.media_id = mf.id)
    RETURNING 1
  )
  SELECT (SELECT count(*) FROM gone_req), (SELECT count(*) FROM queued)
    INTO v_citizen_requests, v_media_queued;

  -- 4. One-time codes, expired/revoked sessions, and idempotency keys: 7 days.
  WITH due AS (
    SELECT id FROM platform.citizen_otp_challenges
     WHERE expires_at + interval '7 days' <= p_now
     ORDER BY expires_at LIMIT 100
  ), gone AS (
    DELETE FROM platform.citizen_otp_challenges c USING due WHERE c.id = due.id RETURNING 1
  )
  SELECT count(*) INTO v_otp FROM gone;

  WITH due AS (
    SELECT id FROM platform.user_action_tokens
     WHERE expires_at + interval '7 days' <= p_now
     ORDER BY expires_at LIMIT 100
  ), gone AS (
    DELETE FROM platform.user_action_tokens t USING due WHERE t.id = due.id RETURNING 1
  )
  SELECT count(*) INTO v_tokens FROM gone;

  WITH due AS (
    SELECT id FROM platform.citizen_sessions
     WHERE (revoked_at IS NOT NULL AND revoked_at + interval '7 days' <= p_now)
        OR expires_at + interval '7 days' <= p_now
     ORDER BY expires_at LIMIT 100
  ), gone AS (
    DELETE FROM platform.citizen_sessions s USING due WHERE s.id = due.id RETURNING 1
  )
  SELECT count(*) INTO v_cit_sessions FROM gone;

  WITH due AS (
    SELECT id FROM platform.staff_sessions
     WHERE (revoked_at IS NOT NULL AND revoked_at + interval '7 days' <= p_now)
        OR expires_at + interval '7 days' <= p_now
     ORDER BY expires_at LIMIT 100
  ), gone AS (
    DELETE FROM platform.staff_sessions s USING due WHERE s.id = due.id RETURNING 1
  )
  SELECT count(*) INTO v_staff_sessions FROM gone;

  WITH due AS (
    SELECT id FROM platform.idempotency_keys
     WHERE expires_at <= p_now
     ORDER BY expires_at LIMIT 100
  ), gone AS (
    DELETE FROM platform.idempotency_keys k USING due WHERE k.id = due.id RETURNING 1
  )
  SELECT count(*) INTO v_idempotency FROM gone;

  RETURN jsonb_build_object(
    'positions', v_positions,
    'events', v_events,
    'citizen_requests', v_citizen_requests,
    'media_queued', v_media_queued,
    'otp_challenges', v_otp,
    'action_tokens', v_tokens,
    'citizen_sessions', v_cit_sessions,
    'staff_sessions', v_staff_sessions,
    'idempotency_keys', v_idempotency
  );
END $$;

REVOKE EXECUTE ON FUNCTION platform.purge_expired_data(timestamptz) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.purge_expired_data(timestamptz) TO rescuevision_worker;

-- migrate:down
-- Forward only.
