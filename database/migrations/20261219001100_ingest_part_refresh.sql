-- migrate:up
SET LOCAL lock_timeout = '2s';
SET LOCAL statement_timeout = '30s';

-- A resumed upload may confirm the same part again with a different ETag.
-- UPDATE also applies its USING expression as WITH CHECK.
CREATE POLICY ingest_parts_refresh ON platform.ingest_file_parts
  FOR UPDATE TO rescuevision_app USING (
    app.has_permission('imagery.upload') AND EXISTS (
      SELECT 1 FROM platform.ingest_files f
      JOIN platform.ingest_batches b ON b.id = f.batch_id
      WHERE f.id = ingest_file_parts.file_id
        AND f.upload_generation = ingest_file_parts.upload_generation
        AND b.owner_user_id = app.current_user_id()
        AND b.incident_id = ANY (app.active_incident_ids())
    )
  );

-- migrate:down
-- Forward only.
