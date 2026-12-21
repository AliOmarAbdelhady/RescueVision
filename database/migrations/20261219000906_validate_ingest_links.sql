-- migrate:up
SET LOCAL lock_timeout = '2s';
SET LOCAL statement_timeout = '30s';

ALTER TABLE platform.ingest_batches VALIDATE CONSTRAINT ingest_batches_session_id_fkey;
ALTER TABLE platform.ingest_steps VALIDATE CONSTRAINT ingest_steps_current_job_id_fkey;
ALTER TABLE platform.ingest_artifacts VALIDATE CONSTRAINT ingest_artifacts_raster_product_id_fkey;

-- migrate:down
-- Forward only.
