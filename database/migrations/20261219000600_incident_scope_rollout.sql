-- migrate:up
-- Incident scope rollout helpers (docs/ingest-plan/07-database.md, step 05).
-- Owner-only functions: preview roster gaps, import initial grants, and
-- activate individual incident scope once every active responder has a grant.
-- Never called automatically; the owner decides when to switch scope on.
SET LOCAL lock_timeout = '2s';
SET LOCAL statement_timeout = '30s';

CREATE FUNCTION platform.preview_incident_scope_gaps()
RETURNS TABLE (
  incident_id     uuid,
  user_id         uuid,
  role_code       text,
  active_missions bigint
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = platform, public, pg_temp AS $$
  WITH assigned_users AS (
    SELECT m.incident_id, ma.user_id, m.id AS mission_id
      FROM public.missions m
      JOIN public.incidents i ON i.id = m.incident_id
      JOIN public.mission_assignments ma ON ma.mission_id = m.id
     WHERE i.status <> 'CLOSED' AND NOT i.is_historical
       AND m.status NOT IN ('COMPLETED', 'CANCELLED')
       AND ma.released_at IS NULL AND ma.response <> 'DECLINED'
       AND ma.user_id IS NOT NULL
    UNION
    SELECT m.incident_id, tm.user_id, m.id AS mission_id
      FROM public.missions m
      JOIN public.incidents i ON i.id = m.incident_id
      JOIN public.mission_assignments ma ON ma.mission_id = m.id
      JOIN public.team_members tm ON tm.team_id = ma.team_id AND tm.left_at IS NULL
     WHERE i.status <> 'CLOSED' AND NOT i.is_historical
       AND m.status NOT IN ('COMPLETED', 'CANCELLED')
       AND ma.released_at IS NULL AND ma.response <> 'DECLINED'
  )
  SELECT a.incident_id, u.id AS user_id, u.role_code, count(DISTINCT a.mission_id) AS active_missions
    FROM assigned_users a
    JOIN public.users u ON u.id = a.user_id
   WHERE u.status = 'ACTIVE' AND u.deleted_at IS NULL
     AND u.role_code IN ('ANALYST', 'FIELD_RESPONDER')
     AND NOT EXISTS (
       SELECT 1 FROM platform.incident_assignments g
        WHERE g.incident_id = a.incident_id
          AND g.user_id = u.id
          AND g.role_code = u.role_code
          AND g.state = 'ACTIVE'
          AND (g.expires_at IS NULL OR g.expires_at > now())
     )
   GROUP BY a.incident_id, u.id, u.role_code
   ORDER BY a.incident_id, u.id;
$$;

CREATE FUNCTION platform.import_incident_roster(p_rows jsonb, p_actor uuid DEFAULT NULL)
RETURNS bigint
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = platform, public, pg_temp AS $$
DECLARE
  v_count bigint := 0;
BEGIN
  WITH incoming AS (
    SELECT DISTINCT ON (x.incident_id, x.user_id)
           x.incident_id, x.user_id, x.expires_at
      FROM jsonb_to_recordset(coalesce(p_rows, '[]'::jsonb))
           AS x (incident_id uuid, user_id uuid, expires_at timestamptz)
     ORDER BY x.incident_id, x.user_id, x.expires_at DESC NULLS FIRST
  ), inserted AS (
    INSERT INTO platform.incident_assignments (
      incident_id, agency_id, user_id, role_code, issued_by, state, accepted_at, expires_at
    )
    SELECT inc.incident_id, u.agency_id, u.id, u.role_code, p_actor, 'ACTIVE', now(), inc.expires_at
      FROM incoming inc
      JOIN public.users u ON u.id = inc.user_id
      JOIN public.incident_agencies ia
        ON ia.incident_id = inc.incident_id AND ia.agency_id = u.agency_id AND ia.status = 'ACTIVE'
      JOIN public.incidents i ON i.id = inc.incident_id
     WHERE u.status = 'ACTIVE' AND u.deleted_at IS NULL
       AND u.role_code IN ('ANALYST', 'FIELD_RESPONDER')
       AND i.status <> 'CLOSED' AND NOT i.is_historical
       AND (inc.expires_at IS NULL OR inc.expires_at > now())
       AND NOT EXISTS (
         SELECT 1 FROM platform.incident_assignments g
          WHERE g.incident_id = inc.incident_id
            AND g.user_id = u.id
            AND g.state IN ('PENDING', 'ACTIVE')
       )
    RETURNING 1
  )
  SELECT count(*) INTO v_count FROM inserted;
  RETURN v_count;
END $$;

CREATE FUNCTION platform.activate_incident_scope(p_activated_by text DEFAULT current_user)
RETURNS timestamptz
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = platform, public, pg_temp AS $$
DECLARE
  v_gaps bigint;
  v_when timestamptz;
BEGIN
  SELECT count(*) INTO v_gaps FROM platform.preview_incident_scope_gaps();
  IF v_gaps > 0 THEN
    RAISE EXCEPTION 'active_mission_without_grant: % active responder(s) lack incident access', v_gaps;
  END IF;
  UPDATE platform.incident_scope
     SET enforced_at  = coalesce(enforced_at, now()),
         activated_by = coalesce(activated_by, coalesce(nullif(btrim(p_activated_by), ''), current_user))
   WHERE singleton
  RETURNING enforced_at INTO v_when;
  RETURN v_when;
END $$;

REVOKE EXECUTE ON FUNCTION
  platform.preview_incident_scope_gaps(),
  platform.import_incident_roster(jsonb, uuid),
  platform.activate_incident_scope(text)
  FROM PUBLIC;

-- migrate:down
-- Forward only.
