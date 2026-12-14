-- migrate:up
-- Keep the provider retry state separate from the recipient's read receipt.
SET LOCAL lock_timeout = '2s';
SET LOCAL statement_timeout = '30s';
ALTER TABLE public.notifications
  ADD COLUMN delivery_attempts bigint NOT NULL DEFAULT 0,
  ADD COLUMN next_delivery_at timestamptz,
  ADD COLUMN delivery_error text;

-- migrate:down
-- Forward only.
