-- migrate:up
-- Validates the constraints 20261214000500 added NOT VALID, once 20261214000501
-- has backfilled the existing rows. VALIDATE takes only a
-- SHARE UPDATE EXCLUSIVE lock, so reads and writes continue while it scans (D1).
SET LOCAL lock_timeout = '2s';
SET LOCAL statement_timeout = '5min';

ALTER TABLE public.mission_assignments VALIDATE CONSTRAINT mission_assignments_response_note;
ALTER TABLE public.mission_assignments VALIDATE CONSTRAINT mission_assignments_responded;
ALTER TABLE public.sos_alerts VALIDATE CONSTRAINT sos_alerts_location_error;
ALTER TABLE public.sos_alerts VALIDATE CONSTRAINT sos_alerts_resolution_note;
ALTER TABLE public.hazards VALIDATE CONSTRAINT hazards_location_error;
ALTER TABLE public.citizen_requests VALIDATE CONSTRAINT citizen_requests_rejection_reason;
ALTER TABLE public.citizens VALIDATE CONSTRAINT citizens_blocked_complete;
ALTER TABLE public.citizens VALIDATE CONSTRAINT citizens_blocked_by_fkey;

-- migrate:down
-- Forward-only (rule D1): a mistake is fixed by a new migration, never by rolling back.
