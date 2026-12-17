-- migrate:up transaction:false
-- MIG-06 and MIG-13. Keep writes available during index creation.
CREATE INDEX CONCURRENTLY road_condition_observations_reported_by_idx ON public.road_condition_observations (reported_by);

-- migrate:down
-- Forward only.
