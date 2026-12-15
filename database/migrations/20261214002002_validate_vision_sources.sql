-- migrate:up
SET LOCAL lock_timeout = '2s';
SET LOCAL statement_timeout = '5min';
ALTER TABLE public.inference_runs VALIDATE CONSTRAINT inference_image_session_fk;
ALTER TABLE public.inference_runs VALIDATE CONSTRAINT inference_exact_source;

-- migrate:down
-- Forward only.
