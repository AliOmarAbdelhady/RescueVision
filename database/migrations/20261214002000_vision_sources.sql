-- migrate:up
-- MIG-10. A vision run can refer to a capture session instead of a mosaic.
SET LOCAL lock_timeout = '2s';
SET LOCAL statement_timeout = '30s';
ALTER TABLE public.inference_runs
  ADD COLUMN image_session_id uuid,
  ADD CONSTRAINT inference_image_session_fk FOREIGN KEY (image_session_id)
    REFERENCES public.capture_sessions(id) NOT VALID,
  ADD CONSTRAINT inference_exact_source CHECK (
    (post_raster_id IS NOT NULL AND image_session_id IS NULL)
    OR (post_raster_id IS NULL AND image_session_id IS NOT NULL AND pre_raster_id IS NULL)
  ) NOT VALID;
CREATE FUNCTION public.check_image_run_task() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog,public,pg_temp AS $$
BEGIN
  IF NEW.image_session_id IS NOT NULL AND NOT EXISTS (
    SELECT FROM public.ai_models m
    JOIN public.processing_jobs j ON j.id=NEW.job_id
    JOIN public.capture_sessions s ON s.id=NEW.image_session_id
    WHERE m.id=NEW.model_id AND m.task IN ('PERSON_DETECTION','IMAGE_EMBEDDING')
      AND s.incident_id=j.incident_id AND s.id=j.session_id
  ) THEN
    RAISE EXCEPTION USING ERRCODE='23514', MESSAGE='invalid image run scope';
  END IF;
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.check_image_run_task() FROM PUBLIC;
CREATE TRIGGER check_image_run BEFORE INSERT OR UPDATE OF image_session_id,model_id,job_id
  ON public.inference_runs FOR EACH ROW EXECUTE FUNCTION public.check_image_run_task();

-- migrate:down
-- Forward only.
