-- migrate:up
-- MIG-18, OD-37: signed power-state updates from a utility operator. The API
-- checks the HMAC with the operator's secret file; no secret is stored here.
-- Operators and the assets they own are provisioned by the deploy runbook.
SET LOCAL lock_timeout = '2s';
SET LOCAL statement_timeout = '30s';

CREATE TABLE platform.utility_operators (
  key_id     text PRIMARY KEY CHECK (key_id ~ '^[a-z0-9][a-z0-9_-]{0,63}$'),
  name       text NOT NULL CHECK (length(name) BETWEEN 1 AND 120),
  is_active  boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE platform.utility_operator_assets (
  key_id   text NOT NULL REFERENCES platform.utility_operators (key_id) ON DELETE CASCADE,
  asset_id uuid NOT NULL REFERENCES public.infrastructure_assets (id) ON DELETE CASCADE,
  PRIMARY KEY (key_id, asset_id)
);
CREATE INDEX utility_operator_assets_asset_idx ON platform.utility_operator_assets (asset_id);
-- The signature covers the time it was made, so it names one request.
CREATE TABLE platform.utility_feed_replays (
  key_id    text NOT NULL REFERENCES platform.utility_operators (key_id) ON DELETE CASCADE,
  signature text NOT NULL CHECK (signature ~ '^[0-9a-f]{64}$'),
  seen_at   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (key_id, signature)
);
CREATE INDEX utility_feed_replays_seen_idx ON platform.utility_feed_replays (seen_at);
ALTER TABLE platform.utility_operators       ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.utility_operator_assets ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.utility_feed_replays    ENABLE ROW LEVEL SECURITY;
GRANT SELECT, DELETE ON platform.utility_feed_replays TO rescuevision_worker;
CREATE POLICY replays_expired_read ON platform.utility_feed_replays FOR SELECT TO rescuevision_worker
  USING (seen_at < now() - interval '10 minutes');
CREATE POLICY replays_expired_delete ON platform.utility_feed_replays FOR DELETE TO rescuevision_worker
  USING (seen_at < now() - interval '10 minutes');

-- The whole call or nothing. An unknown power state stays unknown, and the
-- engine counts it as live (NFR-SF-02).
CREATE FUNCTION platform.apply_utility_power_states(
  p_key_id text, p_signature text, p_correlation uuid, p_updates jsonb
) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = platform, public, pg_temp AS $$
DECLARE
  v_changed  uuid[];
  v_incident uuid;
  v_asset    uuid;
  v_raised   uuid[] := '{}';
BEGIN
  PERFORM FROM utility_operators o WHERE o.key_id = p_key_id AND o.is_active FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'RV401', MESSAGE = 'utility_signature_invalid';
  END IF;
  INSERT INTO utility_feed_replays (key_id, signature) VALUES (p_key_id, p_signature) ON CONFLICT DO NOTHING;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'RV401', MESSAGE = 'utility_signature_invalid';
  END IF;
  IF EXISTS (SELECT FROM jsonb_to_recordset(p_updates) AS x (asset_id uuid)
              WHERE NOT EXISTS (SELECT FROM utility_operator_assets a
                                 WHERE a.key_id = p_key_id AND a.asset_id = x.asset_id)) THEN
    RAISE EXCEPTION USING ERRCODE = 'RV403', MESSAGE = 'utility_asset_not_owned';
  END IF;
  WITH latest AS (
    SELECT DISTINCT ON (x.asset_id) x.* FROM jsonb_to_recordset(p_updates)
        AS x (asset_id uuid, power_state power_state, observed_at timestamptz)
     ORDER BY x.asset_id, x.observed_at DESC
  ), changed AS (
    UPDATE infrastructure_assets a SET power_state = l.power_state, state_updated_at = l.observed_at
      FROM latest l
     WHERE a.id = l.asset_id AND (a.state_updated_at IS NULL OR a.state_updated_at < l.observed_at)
    RETURNING a.id
  )
  SELECT coalesce(array_agg(id), '{}') INTO v_changed FROM changed;

  FOR v_incident IN
    SELECT DISTINCT a.incident_id FROM infrastructure_assets a JOIN incidents i ON i.id = a.incident_id
     WHERE a.id = ANY (v_changed) AND i.status <> 'CLOSED' AND NOT i.is_historical ORDER BY 1
  LOOP
    FOR v_asset IN SELECT a.id FROM infrastructure_assets a
                    WHERE a.id = ANY (v_changed) AND a.incident_id = v_incident ORDER BY a.id LOOP
      PERFORM platform.append_event_system(v_incident, 'asset.updated', 1, '[{"all": true}]',
        jsonb_build_object('asset_id', v_asset), p_correlation, NULL, NULL);
    END LOOP;
    v_raised := v_raised || platform.run_hazard_engine(v_incident, p_correlation, NULL);
  END LOOP;
  RETURN jsonb_build_object('accepted', cardinality(v_changed), 'alert_ids', to_jsonb(v_raised));
END $$;
REVOKE EXECUTE ON FUNCTION platform.apply_utility_power_states(text, text, uuid, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.apply_utility_power_states(text, text, uuid, jsonb) TO rescuevision_app;

-- migrate:down
-- Forward only.
