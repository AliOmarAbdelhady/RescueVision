-- migrate:up transaction:false
-- Match the geography distance and nearest-neighbour operators used for snapping.
CREATE INDEX CONCURRENTLY road_nodes_geography_idx
  ON public.road_nodes USING gist ((geom::geography));

-- migrate:down
-- Forward only.
