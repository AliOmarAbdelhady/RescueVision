-- migrate:up
SET LOCAL lock_timeout = '2s';
SET LOCAL statement_timeout = '30s';

ALTER TABLE public.citizen_requests
  DROP CONSTRAINT citizen_requests_duplicate_of_id_fkey,
  ADD CONSTRAINT citizen_requests_duplicate_of_id_fkey
    FOREIGN KEY (duplicate_of_id) REFERENCES public.citizen_requests (id)
    ON DELETE RESTRICT;

-- migrate:down
-- Forward-only (rule D1): a mistake is fixed by a new migration, never by rolling back.
