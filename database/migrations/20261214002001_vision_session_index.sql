-- migrate:up transaction:false
CREATE INDEX CONCURRENTLY inference_runs_image_session_idx
  ON public.inference_runs(image_session_id);

-- migrate:down
-- Forward only.
