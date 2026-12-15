-- migrate:up transaction:false
-- MIG-06 and MIG-13. Keep writes available during index creation.
CREATE INDEX CONCURRENTLY processing_jobs_retried_from_job_id_idx ON public.processing_jobs (retried_from_job_id);

-- migrate:down
-- Forward only.
