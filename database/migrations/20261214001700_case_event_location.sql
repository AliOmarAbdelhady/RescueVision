-- migrate:up
-- MIG-24. Preserve the point reported by a responder separately from free text.
SET LOCAL lock_timeout = '2s';
SET LOCAL statement_timeout = '30s';
ALTER TABLE public.case_events ADD COLUMN location geometry(Point,4326);

-- migrate:down
-- Forward only.
