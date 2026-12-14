-- migrate:up
-- The global queue spans incidents. RLS limits an API query to its caller,
-- so only the trigger counts outstanding jobs. It reveals no row data.
SET LOCAL lock_timeout = '2s';
SET LOCAL statement_timeout = '30s';
CREATE FUNCTION platform.guard_job_capacity() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = platform, public, pg_temp AS $$
BEGIN
  IF NEW.status = 'QUEUED' THEN
    PERFORM pg_catalog.pg_advisory_xact_lock(1247457911, 41);
    IF EXISTS (SELECT FROM public.processing_jobs WHERE status='QUEUED' OFFSET 4 LIMIT 1) THEN
      RAISE EXCEPTION USING ERRCODE='RV503', MESSAGE='heavy queue full';
    END IF;
  END IF;
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION platform.guard_job_capacity() FROM PUBLIC;
CREATE TRIGGER job_capacity BEFORE INSERT ON public.processing_jobs
FOR EACH ROW EXECUTE FUNCTION platform.guard_job_capacity();

-- migrate:down
-- Forward only.
