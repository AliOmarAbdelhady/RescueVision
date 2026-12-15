-- migrate:up transaction:false
-- MIG-06 and MIG-13. Keep writes available during index creation.
CREATE INDEX CONCURRENTLY case_events_actor_id_idx ON public.case_events (actor_id);

-- migrate:down
-- Forward only.
