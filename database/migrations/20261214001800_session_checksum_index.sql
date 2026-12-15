-- migrate:up transaction:false
-- MIG-17. Build the replacement before releasing the more restrictive key.
CREATE UNIQUE INDEX CONCURRENTLY images_session_checksum
  ON public.images (session_id, sha256);

-- migrate:down
-- Forward only.
