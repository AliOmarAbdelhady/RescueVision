-- migrate:up transaction:false
-- The caller's inbox RLS hides notifications addressed to other responders.
-- Enforce one warning per recipient even when another agency evaluates the rule.
CREATE UNIQUE INDEX CONCURRENTLY notifications_alert_recipient_idx
  ON public.notifications (alert_id,user_id)
  WHERE alert_id IS NOT NULL AND kind='HAZARD_ALERT';

-- migrate:down
-- Forward only.
