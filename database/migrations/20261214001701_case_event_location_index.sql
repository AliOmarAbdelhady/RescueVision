-- migrate:up transaction:false
-- Index points independently so existing case updates remain available.
CREATE INDEX CONCURRENTLY case_events_location_gix
  ON public.case_events USING gist (location);

-- migrate:down
-- Forward only.
