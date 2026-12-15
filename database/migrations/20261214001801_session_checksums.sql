-- migrate:up
-- MIG-17, OD-29. Keep each session independent of other incidents.
SET LOCAL lock_timeout = '2s';
SET LOCAL statement_timeout = '30s';
ALTER TABLE public.images
  ADD COLUMN excluded boolean NOT NULL DEFAULT false,
  ADD COLUMN excluded_reason text,
  ADD CONSTRAINT images_session_checksum UNIQUE USING INDEX images_session_checksum;

-- Match by constrained columns, since the original key has an installation-
-- generated name. The ALTER above already holds the table lock. A missing or
-- ambiguous old key aborts the entire change, including the index attachment.
DO $$
DECLARE previous_key name;
BEGIN
  SELECT c.conname INTO STRICT previous_key
  FROM pg_catalog.pg_constraint c JOIN pg_catalog.pg_attribute a
    ON a.attrelid=c.conrelid AND c.conkey=ARRAY[a.attnum]
  WHERE c.conrelid='public.images'::regclass AND c.contype='u'
    AND c.convalidated AND a.attname='sha256' AND NOT a.attisdropped;
  EXECUTE format('ALTER TABLE public.images DROP CONSTRAINT %I RESTRICT',previous_key);
END $$;

-- migrate:down
-- Forward only.
