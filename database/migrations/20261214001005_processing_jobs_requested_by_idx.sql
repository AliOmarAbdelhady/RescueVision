-- migrate:up transaction:false
-- MIG-06 and MIG-13. Keep writes available during index creation.
CREATE INDEX CONCURRENTLY processing_jobs_requested_by_idx ON public.processing_jobs (requested_by);

-- migrate:down
-- Forward only.
