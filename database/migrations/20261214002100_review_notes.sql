-- migrate:up
-- MIG-09. A correction must have a human-readable basis.
SET LOCAL lock_timeout = '2s';
SET LOCAL statement_timeout = '30s';
ALTER TABLE public.building_assessments ADD COLUMN review_note text,
  ADD CONSTRAINT assessment_correction_note CHECK (
    review_status <> 'CORRECTED' OR
    (review_note IS NOT NULL AND length(btrim(review_note)) BETWEEN 3 AND 500)
  ) NOT VALID;
ALTER TABLE public.reports ADD COLUMN commentary text, ADD COLUMN review_note text;

-- migrate:down
-- Forward only.
