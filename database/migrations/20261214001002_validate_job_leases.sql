-- migrate:up
SET LOCAL lock_timeout = '2s';
SET LOCAL statement_timeout = '30s';
UPDATE public.processing_jobs SET error_code='legacy_failure'
  WHERE status='FAILED' AND error_code IS NULL;
ALTER TABLE public.processing_jobs VALIDATE CONSTRAINT job_retry_source;
ALTER TABLE public.processing_jobs VALIDATE CONSTRAINT job_attempt_bounds;
ALTER TABLE public.processing_jobs VALIDATE CONSTRAINT job_error_required;
ALTER TABLE public.processing_jobs VALIDATE CONSTRAINT job_payload_object;

-- migrate:down
-- Forward only.
