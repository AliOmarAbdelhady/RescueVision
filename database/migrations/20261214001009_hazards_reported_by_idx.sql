-- migrate:up transaction:false
-- MIG-06 and MIG-13. Keep writes available during index creation.
CREATE INDEX CONCURRENTLY hazards_reported_by_idx ON public.hazards (reported_by);

-- migrate:down
-- Forward only.
