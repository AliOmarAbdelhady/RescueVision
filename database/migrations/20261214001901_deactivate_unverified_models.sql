-- migrate:up
-- A previous registry has no evidence identifying the exact weights.
SET LOCAL lock_timeout = '2s';
SET LOCAL statement_timeout = '30s';
UPDATE public.ai_models SET is_active = false WHERE is_active AND weights_sha256 IS NULL;

-- migrate:down
-- Forward only.
