-- migrate:up
-- MIG-06. A lease token prevents a stalled worker finishing a reclaimed job.
SET LOCAL lock_timeout = '2s';
SET LOCAL statement_timeout = '30s';
ALTER TABLE public.processing_jobs
  ADD COLUMN payload jsonb NOT NULL DEFAULT '{}',
  ADD COLUMN attempts bigint NOT NULL DEFAULT 0,
  ADD COLUMN max_attempts bigint NOT NULL DEFAULT 3,
  ADD COLUMN heartbeat_at timestamptz,
  ADD COLUMN lease_expires_at timestamptz,
  ADD COLUMN lease_token uuid,
  ADD COLUMN error_code text,
  ADD COLUMN correlation_id uuid,
  ADD COLUMN retried_from_job_id uuid,
  ADD CONSTRAINT job_retry_source FOREIGN KEY (retried_from_job_id)
    REFERENCES public.processing_jobs(id) NOT VALID,
  ADD CONSTRAINT job_attempt_bounds CHECK (
    attempts BETWEEN 0 AND max_attempts AND max_attempts BETWEEN 1 AND 10
  ) NOT VALID,
  ADD CONSTRAINT job_error_required CHECK (
    status <> 'FAILED' OR (error_code IS NOT NULL AND length(error_code) BETWEEN 1 AND 100)
  ) NOT VALID,
  ADD CONSTRAINT job_payload_object CHECK (
    jsonb_typeof(payload)='object' AND octet_length(payload::text)<=65536
  ) NOT VALID;

-- migrate:down
-- Forward only.
