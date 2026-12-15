-- migrate:up
SET LOCAL lock_timeout = '2s';
SET LOCAL statement_timeout = '5min';
ALTER TABLE public.ai_models VALIDATE CONSTRAINT active_model_has_evidence;

-- migrate:down
-- Forward only.
