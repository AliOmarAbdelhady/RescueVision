-- migrate:up
-- MIG-10. A registered model is not necessarily ready for inference.
SET LOCAL lock_timeout = '2s';
SET LOCAL statement_timeout = '30s';
ALTER TABLE public.ai_models ADD COLUMN weights_sha256 text;
ALTER TABLE public.inference_runs ADD COLUMN model_digest text, ADD COLUMN error_code text;
ALTER TABLE public.ai_models ADD CONSTRAINT active_model_has_evidence CHECK (
  NOT is_active OR (
    weights_uri IS NOT NULL AND length(btrim(weights_uri)) > 0
    AND weights_sha256 IS NOT NULL AND weights_sha256 ~ '^[a-f0-9]{64}$'
    AND metrics IS NOT NULL AND jsonb_typeof(metrics) = 'object' AND metrics <> '{}'::jsonb
  )
) NOT VALID;

-- migrate:down
-- Forward only.
