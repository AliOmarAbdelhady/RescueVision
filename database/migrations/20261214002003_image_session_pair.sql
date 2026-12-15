-- migrate:up
-- The original IS DISTINCT FROM check rejected a legitimate pair of nulls
-- for an image-only run. Preserve the disjoint-raster rule on raster inputs.
SET LOCAL lock_timeout = '2s';
SET LOCAL statement_timeout = '30s';
ALTER TABLE public.inference_runs
  ADD CONSTRAINT inference_distinct_rasters CHECK (
    image_session_id IS NOT NULL OR pre_raster_id IS DISTINCT FROM post_raster_id
  ) NOT VALID;

-- migrate:down
-- Forward only.
