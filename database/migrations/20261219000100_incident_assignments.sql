-- migrate:up
-- Individual incident access, part 1 of 4 (docs/ingest-plan/07-database.md, step 03).
-- The grant ledger. Nothing reads it for authorization until the owner runs
-- platform.activate_incident_scope() (part 3), so this expands only (D1).
SET LOCAL lock_timeout = '2s';
SET LOCAL statement_timeout = '30s';

-- A fresh build gets this permission from seed/01_reference_data.sql, which runs
-- after the migrations. A database that already has its roles gets it here.
INSERT INTO public.permissions (code, description)
SELECT 'incident.assign', 'Assign agency staff to an incident'
 WHERE EXISTS (SELECT FROM public.roles)
ON CONFLICT (code) DO NOTHING;
INSERT INTO public.role_permissions (role_code, permission_code)
SELECT r.code, 'incident.assign' FROM public.roles r
 WHERE r.code IN ('PLATFORM_ADMIN', 'AGENCY_ADMIN', 'COMMANDER')
ON CONFLICT DO NOTHING;

CREATE TABLE platform.incident_assignments (
  id          uuid        PRIMARY KEY DEFAULT uuidv7(),
  incident_id uuid        NOT NULL,
  agency_id   uuid        NOT NULL,
  user_id     uuid        NOT NULL REFERENCES public.users (id) ON DELETE CASCADE,
  -- The role the person held when access was given. Another role needs a new grant.
  role_code   text        NOT NULL REFERENCES public.roles (code),
  issued_by   uuid        REFERENCES public.users (id) ON DELETE SET NULL,
  state       text        NOT NULL,
  invited_at  timestamptz NOT NULL DEFAULT now(),
  accepted_at timestamptz,
  expires_at  timestamptz,
  -- When and why the row closed, whichever way it closed.
  closed_at   timestamptz,
  closed_by   uuid        REFERENCES public.users (id) ON DELETE SET NULL,
  reason      text,
  version     bigint      NOT NULL DEFAULT 1,
  CONSTRAINT incident_assignments_participant
    FOREIGN KEY (incident_id, agency_id)
    REFERENCES public.incident_agencies (incident_id, agency_id) ON DELETE CASCADE,
  CONSTRAINT incident_assignments_role CHECK (role_code IN ('ANALYST', 'FIELD_RESPONDER')),
  CONSTRAINT incident_assignments_state
    CHECK (state IN ('PENDING', 'ACTIVE', 'DECLINED', 'REVOKED', 'EXPIRED')),
  CONSTRAINT incident_assignments_active CHECK (state <> 'ACTIVE' OR accepted_at IS NOT NULL),
  CONSTRAINT incident_assignments_pending CHECK (state <> 'PENDING' OR accepted_at IS NULL),
  CONSTRAINT incident_assignments_closed
    CHECK ((state IN ('DECLINED', 'REVOKED', 'EXPIRED')) = (closed_at IS NOT NULL)),
  CONSTRAINT incident_assignments_expiry CHECK (expires_at IS NULL OR expires_at > invited_at),
  -- An offer always ends by itself.
  CONSTRAINT incident_assignments_offer_expires CHECK (state <> 'PENDING' OR expires_at IS NOT NULL),
  CONSTRAINT incident_assignments_reason CHECK (reason IS NULL OR length(reason) BETWEEN 1 AND 500),
  CONSTRAINT incident_assignments_version CHECK (version >= 1)
);
-- One open row per person and incident.
CREATE UNIQUE INDEX incident_assignments_open_uq ON platform.incident_assignments (incident_id, user_id)
  WHERE state IN ('PENDING', 'ACTIVE');
CREATE INDEX incident_assignments_user_idx ON platform.incident_assignments (user_id, state, incident_id);
CREATE INDEX incident_assignments_roster_idx
  ON platform.incident_assignments (incident_id, agency_id, state, id);
CREATE INDEX incident_assignments_expiry_idx ON platform.incident_assignments (expires_at)
  WHERE state IN ('PENDING', 'ACTIVE') AND expires_at IS NOT NULL;
CREATE INDEX incident_assignments_role_idx ON platform.incident_assignments (role_code);
CREATE INDEX incident_assignments_issuer_idx ON platform.incident_assignments (issued_by);
CREATE INDEX incident_assignments_closer_idx ON platform.incident_assignments (closed_by);

ALTER TABLE platform.incident_assignments ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON platform.incident_assignments FROM PUBLIC;
-- Read only. Every change goes through the functions of part 2. The worker, the
-- citizen channel and analytics get nothing.
GRANT SELECT ON platform.incident_assignments TO rescuevision_app;

-- One audit row for each transition, with the actor (D5).
CREATE TRIGGER z_audit AFTER INSERT OR UPDATE OR DELETE ON platform.incident_assignments
  FOR EACH ROW EXECUTE FUNCTION app.audit();

-- An invitation to a whole agency also needs an opaque identifier and a version,
-- so a commander can answer it without naming the incident (06).
ALTER TABLE public.incident_agencies
  ADD COLUMN invitation_id uuid,
  ADD COLUMN version bigint NOT NULL DEFAULT 1;
ALTER TABLE public.incident_agencies ALTER COLUMN invitation_id SET DEFAULT uuidv7();
UPDATE public.incident_agencies SET invitation_id = uuidv7() WHERE invitation_id IS NULL;

CREATE FUNCTION platform.bump_participation() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF NEW.status IS DISTINCT FROM OLD.status THEN
    NEW.version := OLD.version + 1;
  END IF;
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION platform.bump_participation() FROM PUBLIC;
CREATE TRIGGER b_bump_participation BEFORE UPDATE ON public.incident_agencies
  FOR EACH ROW EXECUTE FUNCTION platform.bump_participation();

-- migrate:down
-- Forward only. The table is unused until activation.
