-- migrate:up
-- MIG-22. Invitations need their own kind because they precede membership.
SET LOCAL lock_timeout = '2s';
SET LOCAL statement_timeout = '30s';
ALTER TYPE public.notification_kind ADD VALUE 'INVITATION' AFTER 'CASE_UPDATE';
-- OD-36. Recipients may acknowledge. Delivery state belongs to the worker.
REVOKE UPDATE ON public.notifications FROM rescuevision_app;
GRANT UPDATE (read_at) ON public.notifications TO rescuevision_app;

-- migrate:down
-- Forward only.
