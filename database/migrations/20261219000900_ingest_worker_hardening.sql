-- migrate:up
-- Hardening for bulk ingest worker execution, verification backoff, grouping,
-- idempotent step->job and artifact links, and raster_products integration.
SET LOCAL lock_timeout = '2s';
SET LOCAL statement_timeout = '30s';

ALTER TABLE platform.ingest_batches
  ADD COLUMN session_id uuid,
  ADD CONSTRAINT ingest_batches_session_id_fkey FOREIGN KEY (session_id)
    REFERENCES public.capture_sessions (id) ON DELETE SET NULL NOT VALID,
  ADD COLUMN groups jsonb NOT NULL DEFAULT '[]';

ALTER TABLE platform.ingest_files
  ADD COLUMN verify_attempts bigint NOT NULL DEFAULT 0 CHECK (verify_attempts >= 0),
  ADD COLUMN verify_after timestamptz NOT NULL DEFAULT now();

ALTER TABLE platform.ingest_steps
  ADD COLUMN current_job_id uuid,
  ADD CONSTRAINT ingest_steps_current_job_id_fkey FOREIGN KEY (current_job_id)
    REFERENCES public.processing_jobs (id) ON DELETE SET NULL NOT VALID;

CREATE TABLE platform.ingest_step_jobs (
  step_id    uuid        NOT NULL REFERENCES platform.ingest_steps (id) ON DELETE CASCADE,
  attempt    bigint      NOT NULL CHECK (attempt >= 1),
  job_id     uuid        NOT NULL UNIQUE REFERENCES public.processing_jobs (id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (step_id, attempt)
);

ALTER TABLE platform.ingest_step_jobs ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE ON platform.ingest_step_jobs
  TO rescuevision_app, rescuevision_worker;

CREATE POLICY ingest_step_jobs_worker ON platform.ingest_step_jobs
  FOR ALL TO rescuevision_worker USING (true) WITH CHECK (true);

CREATE POLICY ingest_step_jobs_read ON platform.ingest_step_jobs
  FOR SELECT TO rescuevision_app
  USING (EXISTS (
    SELECT 1 FROM platform.ingest_steps s
     WHERE s.id = ingest_step_jobs.step_id
       AND s.incident_id = ANY (app.visible_incident_ids())
  ));

ALTER TABLE platform.ingest_artifacts
  ADD COLUMN raster_product_id uuid,
  ADD CONSTRAINT ingest_artifacts_raster_product_id_fkey FOREIGN KEY (raster_product_id)
    REFERENCES public.raster_products (id) ON DELETE SET NULL NOT VALID;

-- migrate:down
-- Forward only.
