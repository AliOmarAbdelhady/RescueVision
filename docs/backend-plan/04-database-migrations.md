# Database migrations for the backend

The schema files `database/schema/00-15` are the frozen baseline. Everything below is a new forward-only `dbmate` migration in `database/migrations/` (D1), with `lock_timeout` and `statement_timeout` set, a regression check added to `database/tests/checks.sql`, and Squawk passing. RLS for every new table is written in the migration and reviewed by the owner before merge (OD-13), because it extends the security model.

## How migrations run

`database/build.sh` applies the schema files, then every migration through `database/tools/apply_migrations.sh` (one transaction per migration, like dbmate), then the seeds. The consequences:

- **Seeds run after migrations.** A migration that adds a constraint must not depend on seed data, and a seed that would break a new constraint is fixed in the same PR (MIG-10).
- **`transaction:false`.** A migration whose header says `-- migrate:up transaction:false` (needed for `CREATE INDEX CONCURRENTLY`) runs without a transaction. dbmate sends the file as one query, which PostgreSQL wraps in an implicit transaction when it holds several statements, so such a file holds exactly one statement and takes its timeouts from the connection. Since step 1.3, `build.sh` applies migrations through `database/tools/apply_migrations.sh`, which behaves the same way, records each in `dbmate.schema_migrations`, and like dbmate refuses two files with one version.
- **Integer columns are `bigint`.** Squawk's `prefer-bigint-over-int` and `prefer-bigint-over-smallint` rules apply to every new migration, so the `int` and `smallint` columns sketched below become `bigint` when they are built.
- **A down block is required.** dbmate refuses a file without `-- migrate:down`; ours holds only a forward-only comment.
- **Constraints on existing tables** are added `NOT VALID` in one migration, existing rows are backfilled in the next, and a third validates them (separate transactions, so no scan or update holds the stronger lock; a test upgrades a database that already holds such rows); indexes on existing tables are built `CONCURRENTLY` in their own `transaction:false` file. `checks.sql` fails if any index is invalid or any constraint is left `NOT VALID`.
- **New functions are not executable by default.** Migration `20261214000100` (step 1.3) revokes the default `EXECUTE` to `PUBLIC` for functions the owner creates, so each migration grants its functions to named roles.
- **`CREATE OR REPLACE FUNCTION` resets attributes.** It resets `SECURITY DEFINER` and `SET search_path` to whatever the new statement says (omitted means `INVOKER` and no search path); existing grants are kept. Every replaced function restates its attributes in full, and a check in `checks.sql` asserts each function's `prosecdef`, `proconfig` and grants after the migration.

dbmate's table lives in schema `dbmate` (`DBMATE_MIGRATIONS_TABLE=dbmate.schema_migrations`). dbmate creates the schema itself when it is missing (`CREATE SCHEMA IF NOT EXISTS`, in its PostgreSQL driver), so the migration role needs `CREATE` on the database.

## Where new tables live

`checks.sql` counts exactly 56 tables in the `public` schema. New **platform** tables (event log, outbox, idempotency, sessions, one-time codes, upload intents, view presets, deleted objects) go into a new schema `platform`, which keeps the count and makes the split clear: `public` holds the incident data from the report's design, `platform` holds the machinery the backend needs. Procrastinate gets its own schema `procrastinate`. A new **business** table in `public` (only `hazard_media`, MIG-14) also updates the count in `checks.sql`, with the owner's approval.

Grants for `platform`: `rescuevision_app` and `rescuevision_worker` get only what each table needs; `rescuevision_citizen` gets only the citizen tables; `rescuevision_readonly` gets nothing. Writes that must happen before the identity is known (sign-in, session lookup, citizen registration) and writes the caller's own RLS rights do not cover go through narrow `SECURITY DEFINER` functions with `SET search_path = platform, public, pg_temp`, each checking the caller first.

## The six known defects

| Defect ([DATABASE.md](../DATABASE.md#known-defects-to-fix-first)) | Fixed by |
|---|---|
| 1. Responder flood report cannot run the hazard engine | OD-01 (owner, `15_security.sql`) |
| 2. Overlapping road closures can leave a road closed | MIG-11 |
| 3. Models marked active without weights or evaluation | MIG-10 |
| 4. `person_detections` has no review state | MIG-08 + OD-07 |
| 5. Missing presets, outbox and event log, idempotency keys, job leases | MIG-01, MIG-02, MIG-03, MIG-06, MIG-12 |
| 6. 23 actor foreign keys without an index | MIG-13 |

## Migrations

| ID | What | Roadmap step |
|---|---|---|
| MIG-01 | Event log and per-incident cursor | 1.4 |
| MIG-02 | Outbox | 1.4 |
| MIG-03 | Idempotency keys | 1.4 |
| MIG-04 | Staff sign-in security | 1.4 |
| MIG-05 | Citizen sign-in | 6.2 |
| MIG-06 | Job leases, job types and Procrastinate | 4.1 |
| MIG-07 | Upload intents and deleted objects | 4.3 |
| MIG-08 | Person detection review | 6.1 |
| MIG-09 | Review notes | 8.6, 9.2 |
| MIG-10 | Model registry integrity | 8.2 |
| MIG-11 | Hazard engine | 5.1 |
| MIG-12 | View presets | 3.6 |
| MIG-13 | Actor foreign-key indexes | 4.1 |
| MIG-14 | Hazard photos | 5.3 |
| MIG-15 | History triggers record actor and note | 1.4 |
| MIG-16 | Missing columns | 1.4 |
| MIG-17 | Image exclusion and per-session checksum | 8.1 |
| MIG-18 | Utility feed operators and replay guard | 5.3 |
| MIG-19 | Read-only session check for live streams | 2.7 |
| 20261219000100–000300 | Individual incident assignments, functions and scope policies (I1–I3) | Ingest 03–05 |
| 20261219000400–000500 | Approved owner decisions (OD-01..07, 09..12, 25, 26, 30, 31, 33, 36, 37, 43) and signed utility feed | Approved ODs |
| 20261219000600 | Owner-only incident scope rollout helpers (`preview_incident_scope_gaps`, `import_incident_roster`, `activate_incident_scope`) | Ingest 05 |
| 20261219000700 | OD-35 data retention purge (`platform.purge_expired_data`) | OD-35 |

### MIG-01 Event log and per-incident cursor
Built in step 1.4 (`20261214000200`). As planned, with these details: the audience is checked by `platform.is_valid_audience()` (PL/pgSQL, so a value of the wrong shape is refused rather than raising; a SQL version let `[{"all": false}]` through because of a `NULL`); the API appends through `platform.append_event()` (actor = the signed-in user), the worker through `platform.append_event_worker()` (no actor), and both call the private `platform.append_event_system()`; payloads are at most 16 KiB.
- `platform.incident_event_counters (incident_id uuid PK -> incidents, last_seq bigint NOT NULL DEFAULT 0, min_retained_seq bigint NOT NULL DEFAULT 0)`. `min_retained_seq` moves forward when the retention task deletes old events, so a client whose cursor is older gets `resync.required` ([BACKEND.md](../BACKEND.md#events-and-live-updates)).
- `platform.incident_events (incident_id, seq bigint, type text, schema_version bigint, occurred_at timestamptz, correlation_id uuid, actor_id uuid NULL, audience jsonb, payload jsonb, expires_at timestamptz NULL, PRIMARY KEY (incident_id, seq))`. `audience` says who may receive the event ([BACKEND.md](../BACKEND.md#events-and-live-updates)).
- `platform.append_event(p_incident uuid, p_type text, p_schema_version bigint, p_audience jsonb, p_payload jsonb, p_correlation uuid, p_expires_at timestamptz) RETURNS bigint`, `SECURITY DEFINER SET search_path = platform, public, pg_temp`. It checks the current user's agency actively takes part in the incident and the incident is not historical (seeing a historical incident is not enough to write to it), or the user is the platform admin, takes the next cursor with `INSERT ... ON CONFLICT (incident_id) DO UPDATE SET last_seq = last_seq + 1 RETURNING last_seq`, and inserts the event with `actor_id = app.current_user_id()`. The counter row stays locked until commit, so cursors are gap-free **in commit order**; services call it as the last statement before commit to keep the lock short. No application role inserts into the tables directly.
- `platform.append_event_system(...)`: the same append without the caller check, `SECURITY DEFINER SET search_path = platform, public, pg_temp`, with `REVOKE EXECUTE ... FROM PUBLIC` (PostgreSQL grants new functions to `PUBLIC` by default) and no grant to any application role. Only other owner functions call it: the `AFTER INSERT` trigger on `citizen_requests` that appends `citizen_request.received` (the citizen role cannot see the incident and must not call `append_event`), and the utility feed function (MIG-18).
- RLS: read only for incidents in `app.visible_incident_ids()` **and** events whose audience includes the user (`platform.can_receive_event(audience)`: `all`, the user's agency, the user, or a permission the user holds; the platform admin receives all; an audience of the wrong shape matches nobody). The SSE endpoint relies on this policy, so the two walls cannot disagree. No update or delete for any application role (append-only). RLS is enabled, not forced, on every platform table, as on the baseline tables (`15_security.sql`): the owner runs the `SECURITY DEFINER` functions and the API can never connect as the owner (`core/db.py`); `checks.sql` fails if any table in `public` or `platform` lacks RLS. The retention function (owner) deletes and moves `min_retained_seq`.
- **Checks:** two concurrent transactions get consecutive cursors in commit order; a rolled-back transaction leaves no gap; app role cannot insert, update or delete an event directly; `append_event` for an incident the user cannot see, or a historical one their agency never joined, fails; each audience kind reaches exactly its users; a citizen request insert inside a live incident appends one `citizen_request.received` event (trigger `z_citizen_request_received`), and a closed or historical incident gets none; on the citizen login the incident always comes from the location, never from the request (trigger `a_citizen_request_incident_from_location`, OD-40); `prosecdef` and `search_path` are set.

### MIG-02 Outbox
Built in step 1.4 (`20261214000300`): the API may only insert fresh rows, for a signed-in active user, dated now and due within a day, and never read them back. E-mails that carry a token (invitation, reset) are sent by the API after commit and never queued, because payloads hold IDs only.
- `platform.outbox (id uuid PK, kind text CHECK IN ('JOB','PUSH','SMS','EMAIL'), payload jsonb, created_at, available_at, dispatched_at, attempts bigint, last_error text)`, partial index on undispatched rows.
- Written by the API in the business transaction; read and updated by the worker only. Payloads hold IDs, never personal data, codes or secrets.
- **Checks:** app can insert but not read; no user, a suspended user, a backdated row or one due later than a day is refused; worker can claim with `FOR UPDATE SKIP LOCKED`.

### MIG-03 Idempotency keys
Built in step 1.4 (`20261214000300`); the worker sees and deletes only expired keys.
- `platform.idempotency_keys (id, actor_kind text CHECK IN ('USER','CITIZEN'), actor_id uuid, operation text, key text CHECK (length(key) BETWEEN 1 AND 128), request_hash bytea, status text CHECK IN ('IN_PROGRESS','COMPLETED'), response_status bigint, response_body jsonb, created_at, expires_at, UNIQUE (actor_kind, actor_id, operation, key))`, index on `expires_at`.
- RLS: a user (active) or a citizen (not blocked) sees only their own keys, checked inline in the policies with the caller's rights (`app.current_user_id()`, which is NULL for an inactive user; the citizen's own unblocked row), so no function lets one login ask about the other channel's people; a key is inserted `IN_PROGRESS` with exactly a 7-day life and completed once (`IN_PROGRESS` to `COMPLETED`); only `status`, `response_status` and `response_body` are updatable, so who, what, which request and the expiry never change. The worker sees and deletes expired rows only.
- **Checks:** another user's key is invisible; duplicate insert conflicts on the unique key; a longer life, a key stored already completed, a second answer, a change to the hash, operation or expiry, a suspended user and a blocked citizen are all refused.

### MIG-04 Staff sign-in security
Built in step 1.4 (`20261214000400`).
- `platform.staff_sessions` (both kinds): `client_kind` (`WEB` or `MOBILE`), `family_id`, `access_token_hash`, `refresh_token_hash` (mobile only, unique), `access_expires_at`, `idle_expires_at` (web only), `expires_at`, `family_expires_at` (fixed at sign-in and copied on rotation, so deleting old rows never extends a family), `last_seen_at`, `revoked_at`, `replaced_by`. Web: 12 hours absolute, 30-minute idle window that slides on use. Mobile: 15-minute access token, 24-hour refresh window that slides with each rotation, and a family never older than 7 days. Token hashes are lowercase hex of a peppered SHA-256 of a 256-bit random secret; tokens are `<id>.<secret>`.
  - **Why a new table** rather than columns on `public.user_sessions` (the plan's first idea): a web session has no refresh token, but `user_sessions.refresh_token_hash` is `NOT NULL`, and relaxing that on a live table is what Squawk refuses (`ban-drop-not-null`); new constraints and indexes on an existing table would also need the `NOT VALID` and `CONCURRENTLY` steps. `public.user_sessions` stays unused; dropping it is a later contract migration that changes the 56-table count (owner).
- `platform.user_security (user_id PK -> users, failed_logins, last_failed_at, locked_until, mfa_secret_enc, mfa_enabled_at, mfa_last_step, recovery_code_hashes)` and `platform.user_action_tokens (id, user_id, purpose IN ('INVITE','PASSWORD_RESET','MFA_CHALLENGE'), token_hash, created_by, expires_at, consumed_at)`: no grants, functions only.
- `SECURITY DEFINER` functions with `SET search_path = platform, public, pg_temp`, granted to `rescuevision_app` only: `write_security_audit(action, user, detail)` (fixed list of actions), `login_state(user)` (failures older than an hour count as 0, matching the decay), `record_login_result(user, ok)` (10 failures with no gap of an hour lock 15 minutes; while locked, failures do not extend the lock and a correct password does not lift it; an inactive user cannot record a success; it returns `just_locked`, decided under the user's lock, so two failures racing at the tenth attempt audit one lockout), `create_session(user, kind, access_hash, refresh_hash, device)` (takes the user's lock first, then refuses inactive or locked users, so a suspension committing meanwhile is seen), `resolve_session(session, access_hash)` (after taking the lock it checks the user and the session again, so a request that waited for a revocation or suspension is refused; slides the web idle window on every use, so it ends exactly 30 minutes after the last request; mobile records its last use at most once a minute; before writing it takes the user's lock, so the lock order is always user lock then rows and a revocation cannot deadlock with it. The API runs it in its own short transaction before the request's unit of work), `rotate_session(session, refresh_hash, new_access_hash, new_refresh_hash)` (reuse of a rotated token revokes the family and is audited). **Lock order** (`platform.lock_user_sessions`): the user's row (`FOR NO KEY UPDATE`), then the per-user advisory lock, then session rows. Every session function and `reset_password` take it before checking whether the user is active, so a suspension committing meanwhile is always seen, and a transaction that updates the user before or after revoking their sessions cannot deadlock with a sign-in, `revoke_session(session)` (own only; ends the session's whole family under the user's lock, so a refresh in flight cannot leave a live successor), `revoke_user_sessions(user)` (the user, their agency admin, or the platform admin), `issue_action_token(user, purpose, hash)` (invitations only by someone who manages the user), `accept_invitation(token, hash, argon2id_hash)` (refused while an identity is set: it runs before sign-in), `reset_password(token, hash, argon2id_hash)` (revokes every session, clears the lockout). Sign-in still reads the hash through the existing `app.get_login(email)`.
- Every change to a user's sessions or sign-in state first takes a per-user transaction lock (`platform.lock_user_sessions`), so a refresh committing during a revocation, a reset or a reuse detection can never leave a session the revocation missed (`backend/tests/db/test_sign_in_races.py`).
- Token hashes are compared with `=` in SQL. Constant-time comparison is not needed here: the row is found by its ID and the hash is SHA-256 of a 256-bit secret, so timing reveals nothing usable.
- Every authorization and argument test in these functions is written `(...) IS NOT TRUE` rather than `NOT (...)`, because with no active caller the comparisons are `NULL` and `NOT NULL` is not "refused" (a check caught this).
- **Checks:** the API cannot read a token hash or touch the three tables; lockout after 10 failures and recovery; a web session one second before and after its idle limit; sliding never passes the absolute expiry; rotation and reuse; sign-out of another user's session refused; revocation per caller; invitation once only and only by a manager; reset ends sessions; audit rows; other roles cannot call any function.

### MIG-05 Citizen sign-in
- `platform.citizen_otp_challenges (id, phone, code_hmac bytea, attempts smallint, max_attempts smallint DEFAULT 5, expires_at, consumed_at, created_at, requester_ip inet)`.
- `platform.citizen_sessions (id, citizen_id -> citizens, token_hash text UNIQUE, created_at, expires_at, revoked_at, last_seen_at)`.
- `platform.register_citizen(p_phone text) RETURNS uuid` (OD-09): inserts or returns the citizen; refuses a blocked one.
- `platform.revoke_citizen_sessions(p_citizen uuid)`, called when a citizen is blocked; the block and unblock write an audit row with the reason (UC-17).
- **Checks:** citizen role sees only its own sessions; a consumed or expired challenge cannot be reused; codes are stored only as HMACs; blocking revokes every session.

### MIG-06 Job leases, job types and Procrastinate
- New `job_type` values: `EMBED`, `IMPORT_BUILDINGS`, `IMPORT_ROADS`, `REGISTER_RASTER` (`ALTER TYPE ... ADD VALUE`, in its own migration because a new enum value cannot be used in the same transaction).
- Columns on `processing_jobs`: `payload jsonb NOT NULL DEFAULT '{}'`, `attempts smallint`, `max_attempts smallint`, `heartbeat_at`, `lease_expires_at`, `error_code text`, `correlation_id uuid`, `retried_from_job_id uuid NULL -> processing_jobs`, `CHECK (status <> 'FAILED' OR error_code IS NOT NULL)` added `NOT VALID` then validated. A retry creates a new row pointing to the failed one; the failed row is never reused.
- The Procrastinate schema, generated with `procrastinate schema --read` for the pinned version and installed into schema `procrastinate`; the worker's connection sets `search_path = procrastinate, public`. Grants to `rescuevision_worker` only.
- **Checks:** a `FAILED` job must have an error code; the app role has no access to `procrastinate`; a retry row links to its original.

### MIG-07 Upload intents and deleted objects
- `platform.upload_intents (id, purpose CHECK IN ('CAPTURE_IMAGE','REQUEST_PHOTO','CASE_PHOTO','SOS_PHOTO','HAZARD_PHOTO','RASTER_PRODUCT','BASE_MAP_IMPORT'), incident_id NULL, owner_user_id NULL, owner_citizen_id NULL, quarantine_key text UNIQUE, declared_mime text, declared_size bigint, s3_upload_id text NULL, metadata jsonb NOT NULL DEFAULT '{}', status CHECK IN ('PENDING','UPLOADED','VERIFYING','ACCEPTED','REJECTED','EXPIRED'), reject_code text, result_id uuid NULL, created_at, expires_at, CHECK (num_nonnulls(owner_user_id, owner_citizen_id) = 1))`. `s3_upload_id` is set for multipart uploads of large captures; `metadata` holds the client's declared fields (capture time, GPS) until the worker verifies them.
- `platform.deleted_objects (key text PK, reason text, requested_at, deleted_at)`: object keys the worker must delete (rejected, expired or retained-out files), so deletion survives a crash.
- RLS: owners see their own intents; the worker updates status and processes deletions.
- **Checks:** a citizen cannot see a staff intent; exactly one owner.

### MIG-08 Person detection review
- On `person_detections`: `review_status review_status NOT NULL DEFAULT 'PENDING'`, `reviewed_by`, `reviewed_at`, `review_note`, `CHECK ((review_status = 'PENDING') = (reviewed_at IS NULL))`, index on `(inference_run_id, review_status)`.
- The update policy for `case.verify` holders limited to these columns is the owner's part (OD-07).
- **Checks:** a detection cannot be confirmed without a reviewer and time; only review columns change.

### MIG-09 Review notes
- `building_assessments.review_note text` with `CHECK (review_status <> 'CORRECTED' OR review_note IS NOT NULL)` (FR-DC-07).
- `reports.commentary text`, `reports.review_note text` (Table 3-46, fig 5-23 "changes requested").

### MIG-10 Model registry integrity (defect 3)
- `ai_models.weights_sha256 text`; first `UPDATE ai_models SET is_active = false WHERE weights_uri IS NULL OR metrics IS NULL`; then `CHECK (NOT is_active OR (weights_uri IS NOT NULL AND weights_sha256 IS NOT NULL AND metrics IS NOT NULL))`.
- Because seeds run after migrations, `database/seed/01_reference_data.sql` is changed in the same PR to insert its models with `is_active = false` (or with weights, digest and metrics if they are real), otherwise the build fails.
- `inference_runs.model_digest text`, `inference_runs.error_code text`.
- When person detection (step 8.5) starts: allow `inference_runs.post_raster_id` to be null for runs on single images (the person-detection sequence diagram runs on single frames, not a raster), with a check by task.
- **Checks:** activating a model without digest or metrics fails; `make check-db` passes with the seeds.

### MIG-11 Hazard engine
`CREATE OR REPLACE` of the engine functions, never edits to `12_hazard_engine.sql`. Each replaced function restates `SECURITY DEFINER` or `INVOKER` and `SET search_path` exactly as before (see "How migrations run").
- **Defect 2:** when an alert closes a segment already closed by another live alert, copy that alert's saved `prev_*` values instead of the current closed state; when resolving, restore only if no other live alert covers the segment.
- The second hazard must not be expired (`expires_at`), like the first.
- **Deduplication:** a new hazard that matches a rule with a partner already covered by an open alert for the same rule and an overlapping zone joins that alert (adds a source row) instead of raising a second one.
- OD-18: hazards with `origin = 'AI_DETECTED'` count only after a person confirms them (`status = 'CONFIRMED'`).
- Notifications go to responders of this incident whose last fresh position is inside the zone or within the rule's `danger_buffer_m` of it.
- **Checks:** the overlapping-closure scenario in all four orders; an expired gas leak does not fire; a second report of the same flood raises no second alert; an AI-suspected flood does not close roads until confirmed; a responder just inside the buffer is notified and one just outside is not; function attributes unchanged.

### MIG-12 View presets (DEC-12)
- `platform.view_presets (id uuid PK, agency_type agency_type NULL, role_code text -> roles, version int, layout jsonb, UNIQUE NULLS NOT DISTINCT (agency_type, role_code))`. `agency_type` is null for the platform admin, who has no agency (`users_platform_admin_has_no_agency`). Rows are reference data added to `database/seed/01_reference_data.sql` (D7).
- RLS: every signed-in user reads; only `agency.manage` writes.

### MIG-13 Actor foreign-key indexes (defect 6)
Index the actor columns used in joins or filters: `processing_jobs(requested_by)`, `routes(requested_by)`, `reports(generated_by)`, `case_events(actor_id)`, `hazards(reported_by)`, `road_condition_observations(reported_by)`, `assistance_cases(verified_by)`. `CREATE INDEX CONCURRENTLY` in a migration marked `transaction:false` (needs the `build.sh` change from step 1.3). Record in `checks.sql` why the remaining ones stay unindexed (D4).

### MIG-14 Hazard photos (with OD-12)
- `hazard_media (hazard_id -> hazards, media_id -> media_files, PRIMARY KEY (hazard_id, media_id))` in `public`; update the table count in `checks.sql` to 57 (owner approval).
- The read policy extension on `media_files` is the owner's part (OD-12).

### MIG-15 History triggers record actor and note
Built in step 1.4 (`20261214000500`); the note is read through `platform.change_note()` (trimmed, at most 2,000 characters).
`log_mission_status()` and `log_case_changes()` currently write history rows without the person who acted (FR-AC-09, FR-PT-10). Replace them (restating their attributes) to record `app.current_user_id()` as the actor, and a note read from a transaction-local setting `app.change_note` that the service sets with `set_config(..., true)` before the update.
- **Checks:** a mission status change and a case change each produce a history row with the actor and note; a change with no identity (worker) records a null actor and the job ID.

### MIG-16 Missing columns
Built in step 1.4 (`20261214000500` adds the columns and their constraints `NOT VALID`, `20261214000501` backfills existing rows, `20261214000502` validates the constraints, `20261214000503` builds the `citizens.blocked_by` index concurrently). Existing answered assignments get `responded_at = assigned_at`; existing rejected requests and blocked citizens get a note saying they predate reasons (and `blocked_at = created_at`). The same migration adds the citizen self-update guard (OD-38).
Columns the screens and use cases need that the schema lacks:
- `mission_assignments.responded_at timestamptz`, `mission_assignments.response_note text` (UC-11 decline reason; guarded by OD-34). The trigger `b_stamp_response` sets `responded_at` on the server whenever the answer changes and clears it when the answer goes back to `PENDING`; a time sent by the caller is ignored.
- `sos_alerts.location_error_m numeric(7,2) CHECK (>= 0)`, `sos_alerts.resolution_note text` (same name and type as the cases tables, `08_persons_cases.sql:39,73`).
- `hazards.location_error_m numeric(7,2) CHECK (>= 0)`.
- `citizen_requests.rejection_reason text` with `CHECK (status <> 'REJECTED' OR rejection_reason IS NOT NULL)` (`duplicate_of_id` already exists, `05_citizens_media.sql:37`).
- `citizens.blocked_reason text`, `citizens.blocked_at timestamptz`, `citizens.blocked_by uuid -> users`, with `CHECK (is_blocked = (blocked_at IS NOT NULL))`.
- **Owner part (OD-34):** recreate `a_guard_columns` on `mission_assignments` as `app.restrict_update('mission.assign', 'response', 'response_note')`, otherwise the existing guard refuses the reason. `responded_at` is left out on purpose: the server dates the answer, so an assignee who sends a time is refused.
- **Checks:** each constraint, both ways.

### MIG-17 Image exclusion and per-session checksum (with OD-25, OD-29)
- `images.excluded boolean NOT NULL DEFAULT false`, `images.excluded_reason text`; analysis skips excluded images.
- `ALTER TABLE images DROP CONSTRAINT images_sha256_key` (the table-level `UNIQUE` from `04_imagery_ai.sql:30`) and add `UNIQUE (session_id, sha256)`.
- **Checks:** the same file in two sessions is accepted; twice in one session is refused.

### MIG-18 Utility feed operators and replay guard (with OD-37)
- `platform.utility_operators (key_id text PK, name text, is_active boolean NOT NULL DEFAULT true, created_at)` and `platform.utility_operator_assets (key_id -> utility_operators, asset_id -> infrastructure_assets, PRIMARY KEY (key_id, asset_id))`. The shared secrets are not stored here; they are secret files read by the API (X4). Rows are provisioned by the owner's deploy runbook (owner credential); there is no API for them in the demo.
- `platform.utility_feed_replays (key_id, signature text, seen_at, PRIMARY KEY (key_id, signature))`. The signature covers the timestamp, so `(key_id, signature)` identifies one request.
- **RLS and grants:** RLS enabled on all three tables; no grants for `rescuevision_app`, `rescuevision_citizen` or `rescuevision_readonly` (only the function touches them). `rescuevision_worker` gets `SELECT, DELETE` on `utility_feed_replays` plus a policy `FOR DELETE TO rescuevision_worker USING (seen_at < now() - interval '10 minutes')` (and the matching `SELECT` policy), because the worker has no `BYPASSRLS`.
- `platform.apply_utility_power_states(p_key_id text, p_signature text, p_correlation uuid, p_updates jsonb) RETURNS jsonb`, `SECURITY DEFINER SET search_path = platform, public, pg_temp`, granted to `rescuevision_app` only. In one transaction, as the owner: refuses an unknown or inactive operator; inserts the replay row (a conflict means replay, refused); refuses the whole batch if any asset is not owned by the operator; for each update, sets `power_state` and `state_updated_at = observed_at`, ignoring an update older than the stored `state_updated_at`; for each distinct `incident_id` of the changed assets, calls `evaluate_hazard_rules(incident)` directly (not `app.evaluate_hazards_for()`, which needs a user); appends `asset.updated` and any `alert.raised`, `roads.closed`, `route.invalidated` events through `platform.append_event_system()`; and inserts outbox `PUSH` rows for raised alerts. It returns the accepted count and the raised alert IDs. The API maps its refusals to 401 (unknown or inactive key, replay) and 403 (asset not owned).
- **Checks:** another operator's asset is refused and nothing changes; a replayed signature is refused; an inactive operator is refused; an older `observed_at` does not overwrite a newer state; an energised line next to a flood raises one alert with its events and outbox rows; unknown power state stays unknown and counts as energised (NFR-SF-02); no application role can read the three tables.

### MIG-19 Read-only session check for live streams (step 2.7)
- `platform.session_is_live(p_session uuid) RETURNS boolean`, `LANGUAGE sql STABLE SECURITY DEFINER SET search_path = platform, public, pg_temp`, `REVOKE EXECUTE ... FROM PUBLIC`, granted to `rescuevision_app` only. True when the session belongs to the signed-in user (`app.current_user_id()`), is not revoked, is within its access and absolute expiry (and, for the web, its idle window), and the user is still active. It only reads: `resolve_session` cannot be used by an open stream, because it slides the web idle window, so a console left open would never time out (NFR-SC-04).
- **Checks** (`checks.sql`): true for the caller's own live session; false for another user's session, a revoked one, an expired one, an idle web one, a suspended user, and without an identity; granted to no other role.

### MIG-20 Agency and user administration (step 3.1)

`20261214000700_user_administration.sql` limits agency administrators to name, phone, jurisdiction and parent changes (OD-36). A transaction advisory lock serializes parent edits and a trigger rejects cycles. The app role can call `platform.suspend_user` and `platform.reactivate_user`. Both SECURITY DEFINER functions lock the target, verify the caller and scope, and reject self-management. Helper functions remain private. Suspension consumes unused tokens and ends sessions. Reactivation resets the lockout and checks the password hash to choose ACTIVE or INVITED. The API issues any replacement invitation in the same transaction.

## Operations the deploy area needs

- Monthly partitions for `responder_positions` and `audit_log` exist only to December 2027 (`11_field_reports_audit.sql:168-169`). A monthly maintenance task with the owner credential calls `create_monthly_partitions()` and revokes direct access to the new partitions, like `15_security.sql` does.
- Retention (D6, NFR-PV-04): the schedule is OD-35. The worker's retention task calls owner-approved `SECURITY DEFINER` delete functions, moves `min_retained_seq`, and queues object keys in `platform.deleted_objects`. Tested with a clock-advance test (step 10.4).

## MIG-21 — mission history notes

`20261214000800_change_note.sql` gives the application role one narrowly scoped
SECURITY DEFINER function, `platform.set_change_note(text)`. It checks the
current caller, limits the note to 2,000 characters and sets only
`app.change_note` for the current transaction. MIG-15 reads that value when
recording the status change. The API limits a mission note to 500 characters.
The unit of work continues to reject direct setting changes. The function
grants no rights on mission rows. Roll back the caller first and retire the
function through a forward migration after all callers have upgraded.

### MIG-12 implementation

`20261214000900_view_presets.sql` adds 17 reference layouts. The owner-only
invoker function `platform.seed_view_presets()` runs during migration for
existing installations. The reference seed calls it when available for new
builds. Repeated calls leave existing layouts unchanged. The application role
can read when signed in and needs `agency.manage` to write. The API only
exposes the layout selected by the user's current role and agency type.

### MIG-06 and MIG-13 implementation

Migrations 20261214001000 through 20261214001012 install the job kinds,
bounded payload and attempts, lease token, retry link, queue and actor indexes.
The Procrastinate schema comes from version 3.12.0 with identity columns,
length-checked text and bigint counters for the local SQL rules. Only the
worker can use the schema. The queue capacity trigger has a fixed search
path and runs as its owner to count queued work across incidents. It grants
no direct EXECUTE permission. Review this new SECURITY DEFINER before merge.
Revert the worker and producer images together and drain queued work before
a forward migration retires any shared state. Keep failed jobs for audit.

### MIG-22 notification delivery

Migrations 20261214001100 through 20261214001102 add the INVITATION kind,
limit application updates to read_at (OD-36) and give the worker indexed
retry state. The worker creates the inbox rows and marks each PUSH outbox
item dispatched in a single transaction. A failed provider call leaves the
inbox row intact. Roll back consumers before producers and preserve read
receipts. Retire unused columns with a forward migration only.

### MIG-07 implementation

Upload intents and the deletion queue live in platform. Staff and citizen
roles can read their own records and move an unexpired PENDING upload to
UPLOADED. Only the worker writes result identifiers and deletion receipts.
UPLOADED rows are the durable validation queue. The worker claims one row
with SKIP LOCKED and commits the promoted object reference, terminal status
and cleanup request together. A crash releases the row for the next worker.

### MIG-11 implementation

The engine serializes evaluation and resolution per incident. A closure
overlapping another active closure inherits its saved direction costs and
condition. Resolution restores those values only after the last live alert
ends. Reports sharing an asset or secondary hazard and an overlapping zone
add sources to the same alert. The zone expands before road and route checks.
Both operands must be live, and AI detections need human confirmation.
Both functions retain SECURITY INVOKER. OD-01 remains an owner decision.

Before applying the concurrent recipient index, check for existing duplicate
HAZARD_ALERT notifications grouped by alert_id and user_id. Resolve legacy
duplicates with the owner before rollout. The index protects against repeated
warnings even when inbox policies hide the recipient's notification from the
caller. New warnings are eligible for immediate delivery.

### MIG-23 Vehicle routing

The invoker function app.plan_routes receives typed node and vehicle IDs,
checks membership and vehicle ownership, and constructs the pgRouting edge
query in PostgreSQL. SQL-taking extension functions lose public, citizen
and read-only execution. The application unit of work still rejects direct
pgRouting calls. Recheck the extension grants after a pgRouting upgrade.

For a short trip, the function first finds three candidate paths in a local
window. Their highest cost bounds the search. It uses the window only when
no node reachable within that cost touches an omitted segment. Any path
leaving the window must first reach such a node. If the proof fails or
fewer than three paths exist, both algorithms use the full incident graph.

### MIG-08 implementation

The forward migrations separate detection review metadata from inference,
validate the reviewer and time together, and index reviewer and run/status.
OD-07 remains pending. The app role has no detection update policy.

### MIG-05 implementation for existing accounts

The new challenge and session tables use the OD-13 grant model.
The MIG-05 checks cover every table and column privilege for PUBLIC, the
staff API and the citizen API, including grant options. Only the citizen
role can select id, citizen_id, expires_at and revoked_at on sessions and
update revoked_at. Neither API has direct access to challenges. Only the
citizen login can call the three fixed-search-path functions. The challenge
row serializes verification and enforces a five-minute expiry and five tries.
A correct proof can create a session for an existing unblocked citizen.
Registration is still unavailable under OD-09. No function inserts a citizen.

### MIG-24 Case event points

Add a nullable WGS84 point to case_events and a concurrent GiST index in a second
migration. Existing events retain their notes. A LOCATION append now records its point
without embedding coordinates in text. Roll back the application independently and
retain both additive changes. The OD-33 composite building constraint remains an owner item.

MIG-17 builds a concurrent unique (session_id, sha256) index before swapping constraints
and adding exclusion fields. The migration matches the original one-column unique key by its exact column set and aborts if the key is missing or ambiguous. Deploy the matching upload worker after the migration.
A rollback to a global checksum constraint would require reconciling legitimate duplicate
files across sessions. Retain the new index on application rollback.

MIG-10 adds evidence fields before deactivating prior registrations with no weight digest
and validating active_model_has_evidence. The demo selects its versioned, inactive records
for historical runs. No sample model becomes available for new jobs. Roll back the API
while retaining these constraints, then register verified evidence before activation.

MIG-10 permits a session-backed inference run for person detection or image embeddings
only. The session must match the job and incident. Every other run retains a post raster.
The indexed foreign key and both source checks are validated before the final migration replaces the two legacy constraints in one locked transaction. The upgrade matches the original column and check expression, including installations with renamed constraints. Keep the vision and embedding flags disabled until all readers understand image inputs.

MIG-09 adds notes and report commentary. The validation migration intentionally fails
if existing corrected assessments lack a real review reason. Reconcile such records
before validating. No reason is inferred. Application rollback retains the new fields.

### MIG-25 Staff MFA

Adds a pending session and expiry to platform.user_security. Five SECURITY DEFINER functions with fixed search paths and staff API grants serialize enrollment, session issuance and proof consumption. Enrollment lasts five minutes, binds to the requesting session and ends other sessions on confirmation. A challenge is consumed even on an incorrect proof. The second verification statement requires the same transaction, consumes a recovery digest once or advances the stored TOTP step. The staff API never reads platform.user_security directly.
