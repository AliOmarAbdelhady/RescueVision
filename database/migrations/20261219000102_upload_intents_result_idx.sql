-- migrate:up transaction:false
-- A stored file is tied back to the incident its upload was for.
CREATE INDEX CONCURRENTLY intents_result_idx
  ON platform.upload_intents (result_id) WHERE result_id IS NOT NULL;

-- migrate:down
-- Forward only.
