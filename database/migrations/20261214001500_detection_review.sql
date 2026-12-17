-- migrate:up
-- MIG-08. A human review is separate from the immutable inference data.
SET LOCAL lock_timeout = '2s';
SET LOCAL statement_timeout = '30s';

ALTER TABLE public.person_detections
  ADD COLUMN review_status public.review_status NOT NULL DEFAULT 'PENDING',
  ADD COLUMN reviewed_by uuid,
  ADD COLUMN reviewed_at timestamptz,
  ADD COLUMN review_note text;
ALTER TABLE public.person_detections
  ADD CONSTRAINT detection_review_actor FOREIGN KEY(reviewed_by) REFERENCES public.users(id) NOT VALID;
ALTER TABLE public.person_detections
  ADD CONSTRAINT detection_review_fields CHECK (
    (review_status='PENDING' AND reviewed_by IS NULL AND reviewed_at IS NULL AND review_note IS NULL)
    OR (review_status IN ('CONFIRMED','REJECTED') AND reviewed_by IS NOT NULL AND reviewed_at IS NOT NULL
      AND (review_note IS NULL OR length(review_note) BETWEEN 1 AND 500))
  ) NOT VALID;

-- migrate:down
-- Forward only.
