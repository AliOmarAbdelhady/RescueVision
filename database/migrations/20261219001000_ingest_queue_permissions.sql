-- migrate:up
SET LOCAL lock_timeout = '2s';
SET LOCAL statement_timeout = '30s';

-- The worker schedules bulk steps using the existing outbox_worker policy.
GRANT INSERT (kind, payload) ON platform.outbox TO rescuevision_worker;

-- Only the uploader can request cleanup, and only for files of the active
-- incident that are not backing a completed output. Keep the queue private.
GRANT INSERT (key, reason, s3_upload_id) ON platform.deleted_objects TO rescuevision_app;
CREATE POLICY ingest_cancel_cleanup ON platform.deleted_objects
  FOR INSERT TO rescuevision_app WITH CHECK (
    reason = 'batch_cancelled' AND EXISTS (
      SELECT 1 FROM platform.ingest_files f
      JOIN platform.ingest_batches b ON b.id = f.batch_id
      WHERE f.quarantine_key = deleted_objects.key
        AND f.s3_upload_id IS NOT DISTINCT FROM deleted_objects.s3_upload_id
        AND b.owner_user_id = app.current_user_id()
        AND b.incident_id = ANY (app.active_incident_ids())
        AND NOT EXISTS (
          SELECT 1 FROM platform.ingest_artifacts a
          WHERE a.batch_id = b.id AND a.storage_key = f.quarantine_key
        )
    )
  );

-- migrate:down
-- Forward only.
