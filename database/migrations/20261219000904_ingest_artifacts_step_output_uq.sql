-- migrate:up transaction:false
CREATE UNIQUE INDEX CONCURRENTLY ingest_artifacts_step_output_uq
  ON platform.ingest_artifacts (step_id, kind, storage_key);

-- migrate:down
-- Forward only.
