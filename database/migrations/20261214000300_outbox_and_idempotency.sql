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
-- The API only adds rows, and only fresh ones; it never reads them back (no
-- RETURNING), so a compromised API connection cannot read queued messages.
GRANT INSERT ON platform.outbox TO rescuevision_app;
CREATE POLICY outbox_enqueue ON platform.outbox FOR INSERT TO rescuevision_app
  WITH CHECK (dispatched_at IS NULL AND attempts = 0 AND last_error IS NULL
              AND available_at >= created_at);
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
  expires_at      timestamptz NOT NULL,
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
GRANT SELECT, INSERT, UPDATE ON platform.idempotency_keys TO rescuevision_app, rescuevision_citizen;
GRANT SELECT, DELETE ON platform.idempotency_keys TO rescuevision_worker;

-- A user sees and writes only their own keys; a citizen likewise.
CREATE POLICY idempotency_keys_user ON platform.idempotency_keys FOR ALL TO rescuevision_app
  USING (actor_kind = 'USER' AND actor_id = (SELECT app.current_user_id()))
  WITH CHECK (actor_kind = 'USER' AND actor_id = (SELECT app.current_user_id()));
CREATE POLICY idempotency_keys_citizen ON platform.idempotency_keys FOR ALL TO rescuevision_citizen
  USING (actor_kind = 'CITIZEN' AND actor_id = (SELECT app.current_citizen_id()))
  WITH CHECK (actor_kind = 'CITIZEN' AND actor_id = (SELECT app.current_citizen_id()));
-- The worker removes expired keys only.
CREATE POLICY idempotency_keys_worker_read ON platform.idempotency_keys FOR SELECT TO rescuevision_worker
  USING (expires_at < now());
CREATE POLICY idempotency_keys_worker_expire ON platform.idempotency_keys FOR DELETE TO rescuevision_worker
  USING (expires_at < now());

-- migrate:down
-- Forward-only (rule D1): a mistake is fixed by a new migration, never by rolling back.
