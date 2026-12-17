-- migrate:up
-- MIG-01 (roadmap step 1.4): the per-incident event log behind SSE and the
-- mobile catch-up (docs/backend-plan/05-events-and-live-updates.md, C2).
-- Events are appended only through the functions below, in the same
-- transaction as the change they describe; no application role writes the
-- tables directly, and nothing ever updates an event (append-only).
SET LOCAL lock_timeout = '2s';
SET LOCAL statement_timeout = '30s';

CREATE TABLE platform.incident_event_counters (
  incident_id      uuid   PRIMARY KEY REFERENCES public.incidents (id) ON DELETE CASCADE,
  last_seq         bigint NOT NULL DEFAULT 0,
  -- Moves forward when retention deletes old events; a client whose cursor is
  -- below it gets resync.required.
  min_retained_seq bigint NOT NULL DEFAULT 0,
  CONSTRAINT incident_event_counters_seq_range
    CHECK (last_seq >= 0 AND min_retained_seq >= 0 AND min_retained_seq <= last_seq + 1)
);

-- Who may receive an event inside an incident (05, "Audience"): a non-empty
-- array of entries, each exactly one of {"all": true}, {"agency": "<uuid>"},
-- {"users": ["<uuid>", ...]} or {"permission": "<code>"}.
CREATE FUNCTION platform.is_valid_audience(p jsonb) RETURNS boolean
LANGUAGE plpgsql IMMUTABLE PARALLEL SAFE SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  uuid_re constant text := '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
  x jsonb;
  k text;
  id jsonb;
BEGIN
  -- Checked step by step (PL/pgSQL keeps the order), so a value of the wrong
  -- shape is refused rather than raising an error further on.
  IF p IS NULL OR jsonb_typeof(p) <> 'array' OR jsonb_array_length(p) NOT BETWEEN 1 AND 16 THEN
    RETURN false;
  END IF;
  FOR x IN SELECT value FROM jsonb_array_elements(p) LOOP
    IF jsonb_typeof(x) <> 'object' OR (SELECT count(*) FROM jsonb_object_keys(x)) <> 1 THEN
      RETURN false;
    END IF;
    k := (SELECT key FROM jsonb_object_keys(x) AS t(key));
    IF k = 'all' THEN
      IF x -> 'all' <> 'true'::jsonb THEN RETURN false; END IF;
    ELSIF k = 'agency' THEN
      IF jsonb_typeof(x -> 'agency') <> 'string' OR (x ->> 'agency') !~ uuid_re THEN RETURN false; END IF;
    ELSIF k = 'permission' THEN
      IF jsonb_typeof(x -> 'permission') <> 'string'
         OR (x ->> 'permission') !~ '^[a-z_]{1,32}\.[a-z_]{1,32}$' THEN
        RETURN false;
      END IF;
    ELSIF k = 'users' THEN
      IF jsonb_typeof(x -> 'users') <> 'array' OR jsonb_array_length(x -> 'users') NOT BETWEEN 1 AND 200 THEN
        RETURN false;
      END IF;
      FOR id IN SELECT value FROM jsonb_array_elements(x -> 'users') LOOP
        IF jsonb_typeof(id) <> 'string' OR (id #>> '{}') !~ uuid_re THEN RETURN false; END IF;
      END LOOP;
    ELSE
      RETURN false;
    END IF;
  END LOOP;
  RETURN true;
END $$;

CREATE TABLE platform.incident_events (
  incident_id    uuid        NOT NULL
                 REFERENCES platform.incident_event_counters (incident_id) ON DELETE CASCADE,
  seq            bigint      NOT NULL,
  type           text        NOT NULL,
  schema_version bigint      NOT NULL,
  occurred_at    timestamptz NOT NULL DEFAULT now(),
  correlation_id uuid        NOT NULL,
  actor_id       uuid        REFERENCES public.users (id) ON DELETE SET NULL,
  audience       jsonb       NOT NULL,
  payload        jsonb       NOT NULL,
  expires_at     timestamptz,
  PRIMARY KEY (incident_id, seq),
  CONSTRAINT incident_events_seq_positive CHECK (seq > 0),
  CONSTRAINT incident_events_type_format
    CHECK (type ~ '^[a-z][a-z_]{0,31}(\.[a-z][a-z_]{0,31}){1,2}$'),
  CONSTRAINT incident_events_schema_version CHECK (schema_version BETWEEN 1 AND 100),
  CONSTRAINT incident_events_audience CHECK (platform.is_valid_audience(audience)),
  -- Payloads carry IDs and a few display fields, never documents (05, C2).
  CONSTRAINT incident_events_payload
    CHECK (jsonb_typeof(payload) = 'object' AND octet_length(payload::text) <= 16384),
  CONSTRAINT incident_events_expiry CHECK (expires_at IS NULL OR expires_at > occurred_at)
);
CREATE INDEX incident_events_actor_idx ON platform.incident_events (actor_id);
CREATE INDEX incident_events_expiry_idx ON platform.incident_events (expires_at)
  WHERE expires_at IS NOT NULL;

-- The one implementation. Takes the next cursor by upserting the counter row,
-- which stays locked until commit, so cursors are gap-free in commit order: a
-- second transaction waits and then takes the next number (or the same one if
-- the first rolled back). Callers append as their last statement to keep the
-- lock short. The NOTIFY carries only the incident ID and is sent at commit.
-- Executable by no application role: only the wrappers below and other owner
-- functions call it.
CREATE FUNCTION platform.append_event_system(
  p_incident       uuid,
  p_type           text,
  p_schema_version bigint,
  p_audience       jsonb,
  p_payload        jsonb,
  p_correlation    uuid,
  p_actor          uuid,
  p_expires_at     timestamptz
) RETURNS bigint
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = platform, public, pg_temp AS $$
DECLARE
  v_seq bigint;
BEGIN
  IF p_incident IS NULL OR p_correlation IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = '22004', MESSAGE = 'append_event: incident and correlation are required';
  END IF;
  INSERT INTO platform.incident_event_counters AS c (incident_id, last_seq)
  VALUES (p_incident, 1)
  ON CONFLICT (incident_id) DO UPDATE SET last_seq = c.last_seq + 1
  RETURNING c.last_seq INTO v_seq;

  INSERT INTO platform.incident_events
    (incident_id, seq, type, schema_version, correlation_id, actor_id, audience, payload, expires_at)
  VALUES
    (p_incident, v_seq, p_type, p_schema_version, p_correlation, p_actor, p_audience, p_payload, p_expires_at);

  PERFORM pg_notify('incident_events', p_incident::text);
  RETURN v_seq;
END $$;
REVOKE EXECUTE ON FUNCTION platform.append_event_system(uuid, text, bigint, jsonb, jsonb, uuid, uuid, timestamptz)
  FROM PUBLIC;

-- The API, for the signed-in user: only for a live incident the user's agency
-- has actively joined (or any incident for the platform admin). Seeing a
-- historical incident is not enough to write to it. The actor is always that
-- user (never a parameter).
CREATE FUNCTION platform.append_event(
  p_incident       uuid,
  p_type           text,
  p_schema_version bigint,
  p_audience       jsonb,
  p_payload        jsonb,
  p_correlation    uuid,
  p_expires_at     timestamptz DEFAULT NULL
) RETURNS bigint
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = platform, public, pg_temp AS $$
DECLARE
  v_user uuid := app.current_user_id();
BEGIN
  IF v_user IS NULL
     OR (app.is_platform_admin()
         OR EXISTS (SELECT 1 FROM public.incident_agencies ia
                    JOIN public.incidents i ON i.id = ia.incident_id
                    WHERE ia.incident_id = p_incident AND ia.agency_id = app.current_agency_id()
                      AND ia.status = 'ACTIVE' AND NOT i.is_historical)) IS NOT TRUE THEN
    RAISE EXCEPTION USING ERRCODE = '42501',
      MESSAGE = 'append_event: the current user does not take part in this incident';
  END IF;
  RETURN platform.append_event_system(p_incident, p_type, p_schema_version, p_audience,
                                      p_payload, p_correlation, v_user, p_expires_at);
END $$;
REVOKE EXECUTE ON FUNCTION platform.append_event(uuid, text, bigint, jsonb, jsonb, uuid, timestamptz)
  FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.append_event(uuid, text, bigint, jsonb, jsonb, uuid, timestamptz)
  TO rescuevision_app;

-- The worker acts for the platform, not a user (jobs, retention, relay): no
-- actor. The incident must exist (the foreign key on the counter checks it).
CREATE FUNCTION platform.append_event_worker(
  p_incident       uuid,
  p_type           text,
  p_schema_version bigint,
  p_audience       jsonb,
  p_payload        jsonb,
  p_correlation    uuid,
  p_expires_at     timestamptz DEFAULT NULL
) RETURNS bigint
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = platform, public, pg_temp AS $$
  SELECT platform.append_event_system(p_incident, p_type, p_schema_version, p_audience,
                                      p_payload, p_correlation, NULL, p_expires_at);
$$;
REVOKE EXECUTE ON FUNCTION platform.append_event_worker(uuid, text, bigint, jsonb, jsonb, uuid, timestamptz)
  FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.append_event_worker(uuid, text, bigint, jsonb, jsonb, uuid, timestamptz)
  TO rescuevision_worker;

-- A citizen's request reaches staff as an event (05: citizen_request.received,
-- for case.verify holders). The owner appends it: the citizen role cannot see
-- the incident and must not call append_event. Only IDs and the request type
-- go into the payload. Only a live incident gets the event: never a closed or
-- historical one.
CREATE FUNCTION platform.citizen_request_received() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = platform, public, pg_temp AS $$
DECLARE
  v_correlation text := current_setting('app.correlation_id', true);
BEGIN
  IF EXISTS (SELECT 1 FROM public.incidents i
             WHERE i.id = NEW.incident_id AND i.status <> 'CLOSED' AND NOT i.is_historical) THEN
    PERFORM platform.append_event_system(
      NEW.incident_id, 'citizen_request.received', 1, '[{"permission": "case.verify"}]',
      jsonb_build_object('citizen_request_id', NEW.id, 'request_type', NEW.request_type),
      CASE WHEN v_correlation ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
           THEN v_correlation::uuid ELSE uuidv7() END,
      NULL, NULL);
  END IF;
  RETURN NULL;
END $$;
CREATE TRIGGER z_citizen_request_received AFTER INSERT ON public.citizen_requests
  FOR EACH ROW EXECUTE FUNCTION platform.citizen_request_received();

-- OD-40: a citizen does not choose the incident. On the citizen channel the
-- incident always comes from the location (citizen_requests_match_incident
-- runs next, a_ sorting first), so a citizen cannot file a request, or raise
-- an event, in a closed, historical or unrelated incident.
CREATE FUNCTION platform.citizen_request_incident_from_location() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF nullif(current_setting('app.citizen_id', true), '') IS NOT NULL THEN
    NEW.incident_id := NULL;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER a_citizen_request_incident_from_location BEFORE INSERT ON public.citizen_requests
  FOR EACH ROW EXECUTE FUNCTION platform.citizen_request_incident_from_location();

-- Whether the signed-in user is in an event's audience. Anything that is not
-- a valid audience matches nobody (is_valid_audience runs first, so the
-- entries below always have the expected types). The read policy below
-- uses it, so the database and the SSE endpoint apply the same rule (05): an
-- event addressed to one agency, some users or a permission never reaches
-- anyone else. The platform admin receives every event. No active user: none.
CREATE FUNCTION platform.can_receive_event(p_audience jsonb) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  -- CASE, not AND: SQL does not promise to evaluate AND left to right, and the
  -- casts below are only safe once the audience is known to be valid.
  SELECT CASE
    WHEN app.current_user_id() IS NULL OR platform.is_valid_audience(p_audience) IS NOT TRUE THEN false
    ELSE coalesce(app.is_platform_admin()
                  OR EXISTS (
                    SELECT 1 FROM jsonb_array_elements(p_audience) AS a(e)
                    WHERE e = '{"all": true}'::jsonb
                       OR (e ? 'agency' AND (e ->> 'agency')::uuid = app.current_agency_id())
                       OR (e ? 'users' AND (e -> 'users') ? app.current_user_id()::text)
                       OR (e ? 'permission' AND app.has_permission(e ->> 'permission'))), false)
  END;
$$;
GRANT EXECUTE ON FUNCTION platform.can_receive_event(jsonb) TO rescuevision_app;
-- The read policy calls can_receive_event with the reader's rights, so the
-- reader needs the (pure) shape check too.
GRANT EXECUTE ON FUNCTION platform.is_valid_audience(jsonb) TO rescuevision_app;

-- Reading: the API reads the events of incidents its user may see that are
-- addressed to that user; the worker reads all. Nobody but the owner writes.
ALTER TABLE platform.incident_event_counters ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.incident_events ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON platform.incident_event_counters, platform.incident_events
  TO rescuevision_app, rescuevision_worker;

CREATE POLICY incident_event_counters_visible ON platform.incident_event_counters
  FOR SELECT TO rescuevision_app
  USING (incident_id = ANY ((SELECT app.visible_incident_ids())::uuid[]));
CREATE POLICY incident_event_counters_worker ON platform.incident_event_counters
  FOR SELECT TO rescuevision_worker USING (true);
CREATE POLICY incident_events_visible ON platform.incident_events
  FOR SELECT TO rescuevision_app
  USING (incident_id = ANY ((SELECT app.visible_incident_ids())::uuid[])
         AND platform.can_receive_event(audience));
CREATE POLICY incident_events_worker ON platform.incident_events
  FOR SELECT TO rescuevision_worker USING (true);

-- migrate:down
-- Forward-only (rule D1): a mistake is fixed by a new migration, never by rolling back.
