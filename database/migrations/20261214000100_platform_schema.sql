-- migrate:up
-- Roadmap step 1.3: the schema for the backend's machinery tables (event log,
-- outbox, idempotency keys, sessions, upload intents...). `public` keeps the
-- 56 tables of the report's design; `platform` holds what the backend adds.
SET LOCAL lock_timeout = '2s';
SET LOCAL statement_timeout = '30s';

CREATE SCHEMA platform;
COMMENT ON SCHEMA platform IS
  'Backend machinery (events, outbox, idempotency, sessions, uploads). Each table grants per role and has RLS.';

-- Nobody but the owner may create objects here; only the roles that need the
-- tables may look inside. The read-only BI role gets nothing (D2).
REVOKE ALL ON SCHEMA platform FROM PUBLIC;
GRANT USAGE ON SCHEMA platform
  TO rescuevision_app, rescuevision_worker, rescuevision_citizen;

-- PostgreSQL lets PUBLIC execute every new function by default, and a
-- per-schema default cannot take that away (the global default still applies).
-- So, for every function the owner creates from now on, in any schema: nobody
-- may execute it until a migration grants it to a named role (least privilege,
-- as OD-08 did for the existing app.* helpers). Existing functions and their
-- grants are unchanged; CREATE OR REPLACE keeps a function's grants.
ALTER DEFAULT PRIVILEGES REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;

-- migrate:down
-- Forward-only (rule D1): a mistake is fixed by a new migration, never by rolling back.
