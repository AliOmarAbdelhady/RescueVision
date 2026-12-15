-- migrate:up
-- MIG-10. The two replacement checks must already be valid. Older sites
-- can have different constraint names, especially after a PostgreSQL upgrade.
SET LOCAL lock_timeout = '2s';
SET LOCAL statement_timeout = '30s';

LOCK TABLE public.inference_runs IN ACCESS EXCLUSIVE MODE;
DO $$
DECLARE
  runs constant regclass := 'public.inference_runs'::regclass;
  required_raster name;
  distinct_pair name;
BEGIN
  IF (SELECT count(*) FROM pg_catalog.pg_constraint
      WHERE conrelid=runs AND convalidated AND conenforced
        AND conname IN ('inference_exact_source','inference_distinct_rasters',
                        'inference_image_session_fk')) <> 3 THEN
    RAISE EXCEPTION 'MIG-10: validate source constraints before accepting image inputs';
  END IF;
  SELECT c.conname INTO STRICT required_raster
  FROM pg_catalog.pg_constraint c JOIN pg_catalog.pg_attribute a
    ON a.attrelid=c.conrelid AND c.conkey=ARRAY[a.attnum]
  WHERE c.conrelid=runs AND c.contype='n' AND a.attname='post_raster_id'
    AND c.convalidated AND NOT a.attisdropped;
  SELECT conname INTO STRICT distinct_pair FROM pg_catalog.pg_constraint
  WHERE conrelid=runs AND contype='c' AND convalidated
    AND pg_catalog.pg_get_expr(conbin,conrelid) =
        '(pre_raster_id IS DISTINCT FROM post_raster_id)';
  EXECUTE format(
    'ALTER TABLE public.inference_runs DROP CONSTRAINT %I RESTRICT, DROP CONSTRAINT %I RESTRICT',
    required_raster,distinct_pair
  );
END $$;

-- migrate:down
-- Forward only.
