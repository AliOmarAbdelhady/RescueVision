-- migrate:up transaction:false
CREATE INDEX CONCURRENTLY person_detections_run_review_idx ON public.person_detections (inference_run_id,review_status);

-- migrate:down
-- Forward only.
