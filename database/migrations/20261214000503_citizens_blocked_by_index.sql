-- migrate:up transaction:false
-- The index behind citizens.blocked_by (D4), built without blocking writes. One
-- statement only (dbmate sends the file as one query); the lock and statement
-- timeouts come from the connection, and checks.sql fails on an invalid index
-- left by a build that did not finish.
CREATE INDEX CONCURRENTLY citizens_blocked_by_idx ON public.citizens (blocked_by);

-- migrate:down
-- Forward-only (rule D1): a mistake is fixed by a new migration, never by rolling back.
