-- migrate:up transaction:false
CREATE UNIQUE INDEX CONCURRENTLY ingest_steps_current_job_uq
  ON platform.ingest_steps (current_job_id)
  WHERE current_job_id IS NOT NULL;

-- migrate:down
-- Forward only.
