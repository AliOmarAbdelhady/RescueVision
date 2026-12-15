-- migrate:up
SET LOCAL lock_timeout = '2s';
SET LOCAL statement_timeout = '5min';
ALTER TABLE public.inference_runs VALIDATE CONSTRAINT inference_distinct_rasters;

-- migrate:down
-- Forward only.
