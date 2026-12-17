-- migrate:up transaction:false
-- MIG-06 and MIG-13. Keep writes available during index creation.
CREATE INDEX CONCURRENTLY reports_generated_by_idx ON public.reports (generated_by);

-- migrate:down
-- Forward only.
