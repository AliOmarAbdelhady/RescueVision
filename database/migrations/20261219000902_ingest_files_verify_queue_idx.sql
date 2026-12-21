-- migrate:up transaction:false
CREATE INDEX CONCURRENTLY ingest_files_verify_queue_idx
  ON platform.ingest_files (verify_after, updated_at, id)
  WHERE state = 'UPLOADED';

-- migrate:down
-- Forward only.
