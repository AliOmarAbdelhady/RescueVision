-- migrate:up
-- MIG-07 private quarantine, durable validation and deletion queue.
SET LOCAL lock_timeout = '2s';
SET LOCAL statement_timeout = '30s';

CREATE TABLE platform.upload_intents (
  id uuid PRIMARY KEY DEFAULT uuidv7(),
  purpose text NOT NULL CHECK (purpose IN ('CAPTURE_IMAGE','CASE_PHOTO','SOS_PHOTO',
    'HAZARD_PHOTO','REQUEST_PHOTO','RASTER_PRODUCT','BASE_MAP_IMPORT')),
  incident_id uuid REFERENCES public.incidents(id),
  session_id uuid REFERENCES public.capture_sessions(id),
  owner_user_id uuid REFERENCES public.users(id),
  owner_citizen_id uuid REFERENCES public.citizens(id),
  quarantine_key text NOT NULL UNIQUE CHECK (quarantine_key ~ '^quarantine/[0-9a-f-]{36}$'),
  declared_mime text NOT NULL CHECK (length(declared_mime) BETWEEN 1 AND 100),
  declared_size bigint NOT NULL CHECK (declared_size BETWEEN 1 AND 2147483648),
  s3_upload_id text,
  metadata jsonb NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(metadata)='object'
    AND octet_length(metadata::text)<=8192),
  status text NOT NULL DEFAULT 'PENDING' CHECK (status IN
    ('PENDING','UPLOADED','VERIFYING','ACCEPTED','REJECTED','EXPIRED')),
  reject_code text,
  result_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL DEFAULT now()+interval '10 minutes',
  CHECK (num_nonnulls(owner_user_id,owner_citizen_id)=1),
  CHECK ((owner_citizen_id IS NOT NULL)=(purpose='REQUEST_PHOTO')),
  CHECK ((incident_id IS NOT NULL)=(owner_user_id IS NOT NULL)),
  CHECK ((session_id IS NOT NULL)=(purpose='CAPTURE_IMAGE')),
  CHECK (expires_at>created_at AND expires_at<=created_at+interval '10 minutes'),
  CHECK ((status='REJECTED')=(reject_code IS NOT NULL)),
  CHECK ((status='ACCEPTED')=(result_id IS NOT NULL))
);
CREATE INDEX intents_incident_idx ON platform.upload_intents(incident_id);
CREATE INDEX intents_session_idx ON platform.upload_intents(session_id);
CREATE INDEX intents_user_idx ON platform.upload_intents(owner_user_id);
CREATE INDEX intents_citizen_idx ON platform.upload_intents(owner_citizen_id);
CREATE INDEX intents_work_idx ON platform.upload_intents(status,expires_at);
CREATE TABLE platform.deleted_objects (
  key text PRIMARY KEY,
  reason text NOT NULL,
  s3_upload_id text,
  requested_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz
);
CREATE INDEX deleted_objects_pending_idx ON platform.deleted_objects(requested_at)
  WHERE deleted_at IS NULL;
ALTER TABLE platform.upload_intents ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.deleted_objects ENABLE ROW LEVEL SECURITY;
GRANT SELECT,INSERT ON platform.upload_intents TO rescuevision_app,rescuevision_citizen;
GRANT UPDATE(status,s3_upload_id) ON platform.upload_intents TO rescuevision_app,rescuevision_citizen;
GRANT SELECT,UPDATE ON platform.upload_intents TO rescuevision_worker;
GRANT SELECT,INSERT,UPDATE ON platform.deleted_objects TO rescuevision_worker;
CREATE POLICY uploads_staff_read ON platform.upload_intents FOR SELECT TO rescuevision_app
  USING (owner_user_id=(SELECT app.current_user_id()));
CREATE POLICY uploads_staff_create ON platform.upload_intents FOR INSERT TO rescuevision_app
  WITH CHECK (owner_user_id=(SELECT app.current_user_id()) AND status='PENDING'
    AND incident_id=ANY((SELECT app.visible_incident_ids())::uuid[]));
CREATE POLICY uploads_staff_complete ON platform.upload_intents FOR UPDATE TO rescuevision_app
  USING (owner_user_id=(SELECT app.current_user_id()) AND status='PENDING' AND expires_at>now())
  WITH CHECK (owner_user_id=(SELECT app.current_user_id()) AND status IN ('PENDING','UPLOADED'));
CREATE POLICY uploads_citizen_read ON platform.upload_intents FOR SELECT TO rescuevision_citizen
  USING (owner_citizen_id=(SELECT app.current_citizen_id()));
CREATE POLICY uploads_citizen_create ON platform.upload_intents FOR INSERT TO rescuevision_citizen
  WITH CHECK (owner_citizen_id=(SELECT app.current_citizen_id()) AND status='PENDING');
CREATE POLICY uploads_citizen_complete ON platform.upload_intents FOR UPDATE TO rescuevision_citizen
  USING (owner_citizen_id=(SELECT app.current_citizen_id()) AND status='PENDING' AND expires_at>now())
  WITH CHECK (owner_citizen_id=(SELECT app.current_citizen_id()) AND status IN ('PENDING','UPLOADED'));
CREATE POLICY uploads_worker ON platform.upload_intents FOR ALL TO rescuevision_worker
  USING (true) WITH CHECK (true);
CREATE POLICY deletes_worker ON platform.deleted_objects FOR ALL TO rescuevision_worker
  USING (true) WITH CHECK (true);

-- migrate:down
-- Forward only.
