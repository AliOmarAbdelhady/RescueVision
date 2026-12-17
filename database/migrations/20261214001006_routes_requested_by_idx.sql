-- migrate:up transaction:false
-- MIG-06 and MIG-13. Keep writes available during index creation.
CREATE INDEX CONCURRENTLY routes_requested_by_idx ON public.routes (requested_by);

-- migrate:down
-- Forward only.
