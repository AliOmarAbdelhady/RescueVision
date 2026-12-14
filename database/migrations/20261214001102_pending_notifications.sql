-- migrate:up transaction:false
CREATE INDEX CONCURRENTLY notifications_delivery_idx ON public.notifications (next_delivery_at,id)
  WHERE delivered_at IS NULL AND next_delivery_at IS NOT NULL;

-- migrate:down
-- Forward only.
