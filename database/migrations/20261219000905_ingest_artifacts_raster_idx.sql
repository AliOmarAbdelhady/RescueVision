-- migrate:up transaction:false
CREATE INDEX CONCURRENTLY ingest_artifacts_raster_idx
  ON platform.ingest_artifacts (raster_product_id)
  WHERE raster_product_id IS NOT NULL;

-- migrate:down
-- Forward only.
