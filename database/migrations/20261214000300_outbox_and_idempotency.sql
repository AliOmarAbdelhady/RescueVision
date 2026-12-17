-- migrate:up
-- MIG-02 and MIG-03 (roadmap step 1.4).
SET LOCAL lock_timeout = '2s';
SET LOCAL statement_timeout = '30s';

------------------------------------------------------------------------------
-- MIG-02 Outbox: side effects (jobs, push, SMS, e-mail) recorded in the same
-- transaction as the business change, sent by the worker after commit (B11).
-- Payloads hold IDs only: never personal data, codes or secrets.
------------------------------------------------------------------------------
CREATE TABLE platform.outbox (
  id             uuid        PRIMARY KEY DEFAULT uuidv7(),
  kind           text        NOT NULL,
  payload        jsonb       NOT NULL,
  correlation_id uuid,
  created_at     timestamptz NOT NULL DEFAULT now(),
  available_at   timestamptz NOT NULL DEFAULT now(),
  dispatched_at  timestamptz,
  attempts       bigint      NOT NULL DEFAULT 0,
  last_error     text,
  CONSTRAINT outbox_kind CHECK (kind IN ('JOB', 'PUSH', 'SMS', 'EMAIL')),
  CONSTRAINT outbox_payload
    CHECK (jsonb_typeof(payload) = 'object' AND octet_length(payload::text) <= 8192),
  CONSTRAINT outbox_attempts CHECK (attempts >= 0),
  CONSTRAINT outbox_last_error CHECK (last_error IS NULL OR length(last_error) <= 2000),
  CONSTRAINT outbox_dispatch_after_creation CHECK (dispatched_at IS NULL OR dispatched_at >= created_at)
);
-- The relay claims the oldest available, undispatched rows.
CREATE INDEX outbox_pending_idx ON platform.outbox (available_at) WHERE dispatched_at IS NULL;

ALTER TABLE platform.outbox ENABLE ROW LEVEL SECURITY;
-- The API only adds rows, only for a signed-in active user, and only fresh
-- ones: dated now (no jumping the queue with an old date) and due within a
-- day. It never reads them back (no RETURNING), so a compromised API
-- connection cannot read queued messages. E-mails that carry a token
-- (invitation, password reset) are sent by the API after commit, never queued
-- here, because a payload holds IDs only.
GRANT INSERT ON platform.outbox TO rescuevision_app;
CREATE POLICY outbox_enqueue ON platform.outbox FOR INSERT TO rescuevision_app
  WITH CHECK ((SELECT app.current_user_id()) IS NOT NULL
              AND dispatched_at IS NULL AND attempts = 0 AND last_error IS NULL
              AND created_at = now()
              AND available_at >= now() AND available_at <= now() + interval '1 day');
-- The worker claims rows with FOR UPDATE SKIP LOCKED, marks them dispatched,
-- records failures and deletes old dispatched rows.
GRANT SELECT, UPDATE, DELETE ON platform.outbox TO rescuevision_worker;
CREATE POLICY outbox_worker ON platform.outbox FOR ALL TO rescuevision_worker
  USING (true) WITH CHECK (true);

------------------------------------------------------------------------------
-- MIG-03 Idempotency keys (B5, M2): the stored answer of a retryable command,
-- written in the same transaction as its effect. Keys live 7 days.
------------------------------------------------------------------------------
CREATE TABLE platform.idempotency_keys (
  id              uuid        PRIMARY KEY DEFAULT uuidv7(),
  actor_kind      text        NOT NULL,
  actor_id        uuid        NOT NULL,
  operation       text        NOT NULL,
  key             text        NOT NULL,
  request_hash    bytea       NOT NULL,
  status          text        NOT NULL DEFAULT 'IN_PROGRESS',
  response_status bigint,
  response_body   jsonb,
  created_at      timestamptz NOT NULL DEFAULT now(),
  expires_at      timestamptz NOT NULL DEFAULT now() + interval '7 days',
  CONSTRAINT idempotency_keys_actor_kind CHECK (actor_kind IN ('USER', 'CITIZEN')),
  CONSTRAINT idempotency_keys_operation CHECK (length(operation) BETWEEN 1 AND 200),
  -- Printable ASCII only, as the Idempotency-Key header allows.
  CONSTRAINT idempotency_keys_key CHECK (key ~ '^[\x21-\x7e]{1,128}$'),
  CONSTRAINT idempotency_keys_request_hash CHECK (octet_length(request_hash) = 32),
  CONSTRAINT idempotency_keys_status CHECK (status IN ('IN_PROGRESS', 'COMPLETED')),
  CONSTRAINT idempotency_keys_response
    CHECK ((status = 'COMPLETED') = (response_status IS NOT NULL)
           AND (response_status IS NULL OR response_status BETWEEN 100 AND 599)
           AND (response_body IS NULL OR octet_length(response_body::text) <= 65536)),
  CONSTRAINT idempotency_keys_expiry CHECK (expires_at > created_at),
  CONSTRAINT idempotency_keys_unique UNIQUE (actor_kind, actor_id, operation, key)
);
CREATE INDEX idempotency_keys_expiry_idx ON platform.idempotency_keys (expires_at);

ALTER TABLE platform.idempotency_keys ENABLE ROW LEVEL SECURITY;
-- Completing a key writes the answer and nothing else: who, what, which
-- request and when it expires are not updatable.
GRANT SELECT, INSERT ON platform.idempotency_keys TO rescuevision_app, rescuevision_citizen;
GRANT UPDATE (status, response_status, response_body) ON platform.idempotency_keys
  TO rescuevision_app, rescuevision_citizen;
GRANT SELECT, DELETE ON platform.idempotency_keys TO rescuevision_worker;

-- The actor is the signed-in one: an active user on the staff login
-- (app.current_user_id() is NULL for anyone else), an unblocked citizen on the
-- citizen login (read through the citizen's own RLS view of citizens). Both
-- checks run with the caller's rights, so neither login learns anything about
-- the other channel's people.
-- A key is created IN_PROGRESS with its standard 7-day life, and its answer is
-- written once: IN_PROGRESS becomes COMPLETED, and a COMPLETED key no longer
-- matches the update policies.
CREATE POLICY idempotency_keys_user_read ON platform.idempotency_keys FOR SELECT TO rescuevision_app
  USING (actor_kind = 'USER' AND actor_id = (SELECT app.current_user_id()));
CREATE POLICY idempotency_keys_user_create ON platform.idempotency_keys FOR INSERT TO rescuevision_app
  WITH CHECK (actor_kind = 'USER' AND actor_id = (SELECT app.current_user_id())
              AND status = 'IN_PROGRESS' AND created_at = now()
              AND expires_at = now() + interval '7 days');
CREATE POLICY idempotency_keys_user_complete ON platform.idempotency_keys FOR UPDATE TO rescuevision_app
  USING (actor_kind = 'USER' AND actor_id = (SELECT app.current_user_id())
         AND status = 'IN_PROGRESS')
  WITH CHECK (actor_kind = 'USER' AND actor_id = (SELECT app.current_user_id())
              AND status = 'COMPLETED');
CREATE POLICY idempotency_keys_citizen_read ON platform.idempotency_keys FOR SELECT TO rescuevision_citizen
  USING (actor_kind = 'CITIZEN' AND actor_id = (SELECT app.current_citizen_id())
         AND EXISTS (SELECT 1 FROM public.citizens c
                     WHERE c.id = (SELECT app.current_citizen_id()) AND NOT c.is_blocked));
CREATE POLICY idempotency_keys_citizen_create ON platform.idempotency_keys FOR INSERT TO rescuevision_citizen
  WITH CHECK (actor_kind = 'CITIZEN' AND actor_id = (SELECT app.current_citizen_id())
         AND EXISTS (SELECT 1 FROM public.citizens c
                     WHERE c.id = (SELECT app.current_citizen_id()) AND NOT c.is_blocked)
              AND status = 'IN_PROGRESS' AND created_at = now()
              AND expires_at = now() + interval '7 days');
CREATE POLICY idempotency_keys_citizen_complete ON platform.idempotency_keys FOR UPDATE TO rescuevision_citizen
  USING (actor_kind = 'CITIZEN' AND actor_id = (SELECT app.current_citizen_id())
         AND EXISTS (SELECT 1 FROM public.citizens c
                     WHERE c.id = (SELECT app.current_citizen_id()) AND NOT c.is_blocked)
         AND status = 'IN_PROGRESS')
  WITH CHECK (actor_kind = 'CITIZEN' AND actor_id = (SELECT app.current_citizen_id())
         AND EXISTS (SELECT 1 FROM public.citizens c
                     WHERE c.id = (SELECT app.current_citizen_id()) AND NOT c.is_blocked)
              AND status = 'COMPLETED');

-- The worker removes expired keys only.
CREATE POLICY idempotency_keys_worker_read ON platform.idempotency_keys FOR SELECT TO rescuevision_worker
  USING (expires_at < now());
CREATE POLICY idempotency_keys_worker_expire ON platform.idempotency_keys FOR DELETE TO rescuevision_worker
  USING (expires_at < now());

-- migrate:down
-- Forward-only (rule D1): a mistake is fixed by a new migration, never by rolling back.
