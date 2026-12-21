-- migrate:up transaction:false
CREATE INDEX CONCURRENTLY ingest_batches_session_idx
  ON platform.ingest_batches (session_id)
  WHERE session_id IS NOT NULL;

-- migrate:down
-- Forward only.
