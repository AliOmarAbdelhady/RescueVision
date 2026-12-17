-- migrate:up transaction:false
CREATE INDEX CONCURRENTLY person_detections_reviewer_idx ON public.person_detections (reviewed_by);

-- migrate:down
-- Forward only.
