-- migrate:up
-- Backfills the rows that existed before 20261214000500, so that
-- 20261214000502 can validate its constraints on a live database (D1: expand,
-- backfill, then contract). Its own transaction keeps the column-adding locks
-- of 20261214000500 short.
SET LOCAL lock_timeout = '2s';
SET LOCAL statement_timeout = '5min';

-- An answer given before responded_at existed is dated by its assignment
-- (the b_stamp_response trigger supplies assigned_at for these rows).
UPDATE public.mission_assignments SET responded_at = assigned_at
 WHERE response <> 'PENDING' AND responded_at IS NULL;

-- A request rejected, or a citizen blocked, before reasons were recorded.
UPDATE public.citizen_requests SET rejection_reason = 'Rejected before reasons were recorded'
 WHERE status = 'REJECTED' AND rejection_reason IS NULL;
UPDATE public.citizens
   SET blocked_at = coalesce(blocked_at, created_at),
       blocked_reason = coalesce(blocked_reason, 'Blocked before reasons were recorded')
 WHERE is_blocked AND (blocked_at IS NULL OR blocked_reason IS NULL);

-- migrate:down
-- Forward-only (rule D1): a mistake is fixed by a new migration, never by rolling back.
