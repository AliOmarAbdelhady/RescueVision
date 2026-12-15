-- migrate:up
SET LOCAL lock_timeout = '2s';
SET LOCAL statement_timeout = '120s';
ALTER TABLE public.person_detections VALIDATE CONSTRAINT detection_review_actor;
ALTER TABLE public.person_detections VALIDATE CONSTRAINT detection_review_fields;

-- migrate:down
-- Forward only.
