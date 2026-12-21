-- migrate:up
-- Bulk imagery ingest ledger with RLS (docs/ingest-plan/09-roadmap.md, steps 10 & 14).
-- Tables live in schema platform so public keeps its 56-table count.
SET LOCAL lock_timeout = '2s';
SET LOCAL statement_timeout = '30s';

CREATE TABLE platform.ingest_batches (
  id             uuid        PRIMARY KEY DEFAULT uuidv7(),
  incident_id    uuid        NOT NULL REFERENCES public.incidents (id) ON DELETE CASCADE,
  parent_id      uuid        REFERENCES platform.ingest_batches (id) ON DELETE SET NULL,
  owner_user_id  uuid        NOT NULL REFERENCES public.users (id),
  name           text        NOT NULL CHECK (length(name) BETWEEN 1 AND 120),
  revision       bigint      NOT NULL DEFAULT 1 CHECK (revision >= 1),
  generation     bigint      NOT NULL DEFAULT 1 CHECK (generation >= 1),
  state          text        NOT NULL DEFAULT 'DRAFT'
    CHECK (state IN ('DRAFT','UPLOADING','PREFLIGHT','READY','RUNNING','WAITING','COMPLETED','FAILED','CANCELLED')),
  plan_digest    text        CHECK (plan_digest IS NULL OR plan_digest ~ '^[a-f0-9]{64}$'),
  declared_bytes bigint      NOT NULL DEFAULT 0 CHECK (declared_bytes >= 0),
  uploaded_bytes bigint      NOT NULL DEFAULT 0 CHECK (uploaded_bytes >= 0),
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now(),
  expires_at     timestamptz NOT NULL DEFAULT now() + interval '24 hours'
);
CREATE INDEX ingest_batches_incident_idx ON platform.ingest_batches (incident_id, created_at DESC, id DESC);
CREATE INDEX ingest_batches_owner_idx    ON platform.ingest_batches (owner_user_id);
CREATE INDEX ingest_batches_parent_idx   ON platform.ingest_batches (parent_id) WHERE parent_id IS NOT NULL;

CREATE TABLE platform.ingest_files (
  id                uuid        PRIMARY KEY DEFAULT uuidv7(),
  batch_id          uuid        NOT NULL REFERENCES platform.ingest_batches (id) ON DELETE CASCADE,
  incident_id       uuid        NOT NULL REFERENCES public.incidents (id) ON DELETE CASCADE,
  client_id         text        NOT NULL CHECK (length(client_id) BETWEEN 1 AND 128),
  relative_path     text        NOT NULL CHECK (length(relative_path) BETWEEN 1 AND 512),
  quarantine_key    text        NOT NULL UNIQUE,
  size_bytes        bigint      NOT NULL CHECK (size_bytes >= 1),
  sha256            text        NOT NULL CHECK (sha256 ~ '^[a-f0-9]{64}$'),
  mime_type         text,
  media_kind        text        NOT NULL DEFAULT 'UNKNOWN'
    CHECK (media_kind IN ('PHOTO','VIDEO','GEOTIFF','ARCHIVE','TILE_ARCHIVE','UNKNOWN')),
  product_target    text        CHECK (product_target IS NULL OR product_target IN ('ORTHOMOSAIC','MESH_3D_TILES')),
  state             text        NOT NULL DEFAULT 'DECLARED'
    CHECK (state IN ('DECLARED','UPLOADING','UPLOADED','VERIFIED','SKIPPED','REJECTED')),
  skip_reason       text        CHECK (skip_reason IS NULL OR skip_reason IN (
    'duplicate_file','unsupported_type','corrupt_media','missing_gps',
    'outside_incident_area','size_limit_exceeded','pixel_limit_exceeded',
    'archive_invalid','excluded_by_user')),
  upload_generation bigint      NOT NULL DEFAULT 1 CHECK (upload_generation >= 1),
  s3_upload_id      text,
  metadata          jsonb       NOT NULL DEFAULT '{}',
  lat               double precision CHECK (lat IS NULL OR (lat >= -90 AND lat <= 90)),
  lon               double precision CHECK (lon IS NULL OR (lon >= -180 AND lon <= 180)),
  altitude_m        double precision CHECK (altitude_m IS NULL OR (altitude_m >= -500 AND altitude_m <= 20000)),
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now(),
  UNIQUE (batch_id, client_id)
);
CREATE INDEX ingest_files_batch_idx    ON platform.ingest_files (batch_id, created_at DESC, id DESC);
CREATE INDEX ingest_files_incident_idx ON platform.ingest_files (incident_id);
CREATE INDEX ingest_files_sha256_idx   ON platform.ingest_files (batch_id, sha256);

CREATE TABLE platform.ingest_file_parts (
  file_id           uuid        NOT NULL REFERENCES platform.ingest_files (id) ON DELETE CASCADE,
  upload_generation bigint      NOT NULL CHECK (upload_generation >= 1),
  part_number       bigint      NOT NULL CHECK (part_number BETWEEN 1 AND 256),
  size_bytes        bigint      NOT NULL CHECK (size_bytes >= 1),
  etag              text        NOT NULL CHECK (etag ~ '^"?[a-fA-F0-9]{32}"?$'),
  confirmed_at      timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (file_id, upload_generation, part_number)
);

CREATE TABLE platform.ingest_steps (
  id             uuid        PRIMARY KEY DEFAULT uuidv7(),
  batch_id       uuid        NOT NULL REFERENCES platform.ingest_batches (id) ON DELETE CASCADE,
  incident_id    uuid        NOT NULL REFERENCES public.incidents (id) ON DELETE CASCADE,
  logical_key    text        NOT NULL CHECK (length(logical_key) BETWEEN 1 AND 128),
  stage          text        NOT NULL
    CHECK (stage IN ('VERIFY','PREFLIGHT','ORTHOMOSAIC','MESH_3D_TILES','PERSON_DETECTION','BUILDING_DAMAGE','HAZARD_DETECTION')),
  state          text        NOT NULL DEFAULT 'PENDING'
    CHECK (state IN ('PENDING','RUNNING','SUCCEEDED','FAILED','CANCELLED','WAITING_MODEL','WAITING_CAPABILITY','WAITING_INPUT')),
  attempt        bigint      NOT NULL DEFAULT 1 CHECK (attempt >= 1),
  units_done     bigint      NOT NULL DEFAULT 0 CHECK (units_done >= 0),
  units_total    bigint      NOT NULL DEFAULT 0 CHECK (units_total >= 0),
  blocker_codes  text[]      NOT NULL DEFAULT '{}',
  reason_code    text,
  depends_on     uuid[]      NOT NULL DEFAULT '{}',
  input_file_ids uuid[]      NOT NULL DEFAULT '{}',
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now(),
  UNIQUE (batch_id, logical_key)
);
CREATE INDEX ingest_steps_batch_idx    ON platform.ingest_steps (batch_id, created_at DESC, id DESC);
CREATE INDEX ingest_steps_incident_idx ON platform.ingest_steps (incident_id);

CREATE TABLE platform.ingest_artifacts (
  id             uuid        PRIMARY KEY DEFAULT uuidv7(),
  batch_id       uuid        NOT NULL REFERENCES platform.ingest_batches (id) ON DELETE CASCADE,
  incident_id    uuid        NOT NULL REFERENCES public.incidents (id) ON DELETE CASCADE,
  step_id        uuid        NOT NULL REFERENCES platform.ingest_steps (id) ON DELETE CASCADE,
  kind           text        NOT NULL
    CHECK (kind IN ('ORTHOMOSAIC','MESH_3D_TILES','PREVIEW','DETECTIONS','BUILDINGS')),
  layer_revision bigint      NOT NULL DEFAULT 1 CHECK (layer_revision >= 1),
  storage_key    text        NOT NULL,
  sha256         text        NOT NULL CHECK (sha256 ~ '^[a-f0-9]{64}$'),
  size_bytes     bigint      NOT NULL CHECK (size_bytes >= 1),
  created_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ingest_artifacts_batch_idx    ON platform.ingest_artifacts (batch_id, created_at DESC, id DESC);
CREATE INDEX ingest_artifacts_incident_idx ON platform.ingest_artifacts (incident_id);
CREATE INDEX ingest_artifacts_step_idx     ON platform.ingest_artifacts (step_id);

CREATE TABLE platform.ingest_proposals (
  id            uuid        PRIMARY KEY DEFAULT uuidv7(),
  batch_id      uuid        NOT NULL REFERENCES platform.ingest_batches (id) ON DELETE CASCADE,
  incident_id   uuid        NOT NULL REFERENCES public.incidents (id) ON DELETE CASCADE,
  step_id       uuid        NOT NULL REFERENCES platform.ingest_steps (id) ON DELETE CASCADE,
  proposal_kind text        NOT NULL CHECK (length(proposal_kind) BETWEEN 1 AND 64),
  payload       jsonb       NOT NULL DEFAULT '{}',
  review_state  text        NOT NULL DEFAULT 'PENDING'
    CHECK (review_state IN ('PENDING','CONFIRMED','CORRECTED','REJECTED')),
  correction    jsonb,
  review_reason text,
  reviewed_by   uuid        REFERENCES public.users (id),
  reviewed_at   timestamptz,
  version       bigint      NOT NULL DEFAULT 1 CHECK (version >= 1),
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ingest_proposals_batch_idx       ON platform.ingest_proposals (batch_id, created_at DESC, id DESC);
CREATE INDEX ingest_proposals_incident_idx    ON platform.ingest_proposals (incident_id);
CREATE INDEX ingest_proposals_step_idx        ON platform.ingest_proposals (step_id);
CREATE INDEX ingest_proposals_reviewed_by_idx ON platform.ingest_proposals (reviewed_by) WHERE reviewed_by IS NOT NULL;

-- Enable RLS on all six tables (D2).
ALTER TABLE platform.ingest_batches   ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.ingest_files     ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.ingest_file_parts ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.ingest_steps     ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.ingest_artifacts ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.ingest_proposals ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE ON
  platform.ingest_batches,
  platform.ingest_files,
  platform.ingest_file_parts,
  platform.ingest_steps,
  platform.ingest_artifacts,
  platform.ingest_proposals
  TO rescuevision_app, rescuevision_worker;

-- Worker policies.
CREATE POLICY ingest_batches_worker   ON platform.ingest_batches   FOR ALL TO rescuevision_worker USING (true) WITH CHECK (true);
CREATE POLICY ingest_files_worker     ON platform.ingest_files     FOR ALL TO rescuevision_worker USING (true) WITH CHECK (true);
CREATE POLICY ingest_parts_worker     ON platform.ingest_file_parts FOR ALL TO rescuevision_worker USING (true) WITH CHECK (true);
CREATE POLICY ingest_steps_worker     ON platform.ingest_steps     FOR ALL TO rescuevision_worker USING (true) WITH CHECK (true);
CREATE POLICY ingest_artifacts_worker ON platform.ingest_artifacts FOR ALL TO rescuevision_worker USING (true) WITH CHECK (true);
CREATE POLICY ingest_proposals_worker ON platform.ingest_proposals FOR ALL TO rescuevision_worker USING (true) WITH CHECK (true);

-- App read policies: visible incident members only.
CREATE POLICY ingest_batches_read ON platform.ingest_batches FOR SELECT TO rescuevision_app
  USING (incident_id = ANY (app.visible_incident_ids()));
CREATE POLICY ingest_files_read ON platform.ingest_files FOR SELECT TO rescuevision_app
  USING (incident_id = ANY (app.visible_incident_ids()));
CREATE POLICY ingest_parts_read ON platform.ingest_file_parts FOR SELECT TO rescuevision_app
  USING (EXISTS (
    SELECT 1 FROM platform.ingest_files f
     WHERE f.id = ingest_file_parts.file_id AND f.incident_id = ANY (app.visible_incident_ids())
  ));
CREATE POLICY ingest_steps_read ON platform.ingest_steps FOR SELECT TO rescuevision_app
  USING (incident_id = ANY (app.visible_incident_ids()));
CREATE POLICY ingest_artifacts_read ON platform.ingest_artifacts FOR SELECT TO rescuevision_app
  USING (incident_id = ANY (app.visible_incident_ids()));
CREATE POLICY ingest_proposals_read ON platform.ingest_proposals FOR SELECT TO rescuevision_app
  USING (incident_id = ANY (app.visible_incident_ids()));

-- App write policies: active participating incident + required permission.
CREATE POLICY ingest_batches_insert ON platform.ingest_batches FOR INSERT TO rescuevision_app
  WITH CHECK (
    incident_id = ANY (app.active_incident_ids())
    AND owner_user_id = app.current_user_id()
    AND app.has_permission('imagery.upload')
  );
CREATE POLICY ingest_batches_update ON platform.ingest_batches FOR UPDATE TO rescuevision_app
  USING (
    incident_id = ANY (app.active_incident_ids())
    AND (owner_user_id = app.current_user_id() OR app.has_permission('analysis.run'))
  )
  WITH CHECK (incident_id = ANY (app.active_incident_ids()));

CREATE POLICY ingest_files_write ON platform.ingest_files FOR INSERT TO rescuevision_app
  WITH CHECK (
    incident_id = ANY (app.active_incident_ids())
    AND app.has_permission('imagery.upload')
    AND EXISTS (
      SELECT 1 FROM platform.ingest_batches b
       WHERE b.id = ingest_files.batch_id AND b.incident_id = ingest_files.incident_id
         AND b.owner_user_id = app.current_user_id()
    )
  );
CREATE POLICY ingest_files_update ON platform.ingest_files FOR UPDATE TO rescuevision_app
  USING (
    incident_id = ANY (app.active_incident_ids())
    AND app.has_permission('imagery.upload')
  )
  WITH CHECK (incident_id = ANY (app.active_incident_ids()));

CREATE POLICY ingest_parts_write ON platform.ingest_file_parts FOR INSERT TO rescuevision_app
  WITH CHECK (
    app.has_permission('imagery.upload')
    AND EXISTS (
      SELECT 1 FROM platform.ingest_files f
       WHERE f.id = ingest_file_parts.file_id AND f.incident_id = ANY (app.active_incident_ids())
    )
  );

CREATE POLICY ingest_steps_write ON platform.ingest_steps FOR INSERT TO rescuevision_app
  WITH CHECK (
    incident_id = ANY (app.active_incident_ids())
    AND (app.has_permission('imagery.upload') OR app.has_permission('analysis.run'))
  );
CREATE POLICY ingest_steps_update ON platform.ingest_steps FOR UPDATE TO rescuevision_app
  USING (
    incident_id = ANY (app.active_incident_ids())
    AND (app.has_permission('imagery.upload') OR app.has_permission('analysis.run'))
  )
  WITH CHECK (incident_id = ANY (app.active_incident_ids()));

CREATE POLICY ingest_artifacts_write ON platform.ingest_artifacts FOR INSERT TO rescuevision_app
  WITH CHECK (
    incident_id = ANY (app.active_incident_ids())
    AND (app.has_permission('imagery.upload') OR app.has_permission('analysis.run'))
  );

CREATE POLICY ingest_proposals_review ON platform.ingest_proposals FOR UPDATE TO rescuevision_app
  USING (
    incident_id = ANY (app.active_incident_ids())
    AND app.has_permission('assessment.review')
  )
  WITH CHECK (incident_id = ANY (app.active_incident_ids()));

-- migrate:down
-- Forward only.
