-- migrate:up
-- Stop an upgrade with undocumented corrections for operator reconciliation.
SET LOCAL lock_timeout = '2s';
SET LOCAL statement_timeout = '5min';
ALTER TABLE public.building_assessments VALIDATE CONSTRAINT assessment_correction_note;

-- migrate:down
-- Forward only.
