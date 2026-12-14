# Database migrations for the backend

The schema files `database/schema/00-15` are the frozen baseline. Everything below is a new forward-only `dbmate` migration in `database/migrations/` (D1), with `lock_timeout` and `statement_timeout` set, a regression check added to `database/tests/checks.sql`, and Squawk passing. RLS for every new table is written in the migration and reviewed by the owner before merge (OD-13), because it extends the security model.

## How migrations run

`database/build.sh` applies the schema files, then every migration with `psql --single-transaction`, then the seeds. Three consequences:

- **Seeds run after migrations.** A migration that adds a constraint must not depend on seed data, and a seed that would break a new constraint is fixed in the same PR (MIG-10).
- **`transaction:false`.** A migration whose header says `-- migrate:up transaction:false` (needed for `CREATE INDEX CONCURRENTLY`) runs without a transaction. dbmate sends the file as one query, which PostgreSQL wraps in an implicit transaction when it holds several statements, so such a file holds exactly one statement and takes its timeouts from the connection. Since step 1.3, `build.sh` applies migrations through `database/tools/apply_migrations.sh`, which behaves the same way and records each in `dbmate.schema_migrations`.
- **A down block is required.** dbmate refuses a file without `-- migrate:down`; ours holds only a forward-only comment.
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

### MIG-01 Event log and per-incident cursor
- `platform.incident_event_counters (incident_id uuid PK -> incidents, last_seq bigint NOT NULL DEFAULT 0, min_retained_seq bigint NOT NULL DEFAULT 0)`. `min_retained_seq` moves forward when the retention task deletes old events, so a client whose cursor is older gets `resync.required` ([05](05-events-and-live-updates.md#retention-and-resync)).
- `platform.incident_events (incident_id, seq bigint, type text, schema_version smallint, occurred_at timestamptz, correlation_id uuid, actor_id uuid NULL, audience jsonb, payload jsonb, expires_at timestamptz NULL, PRIMARY KEY (incident_id, seq))`. `audience` says who may receive the event ([05](05-events-and-live-updates.md#audience)).
- `platform.append_event(p_incident uuid, p_type text, p_schema_version smallint, p_audience jsonb, p_payload jsonb, p_correlation uuid, p_expires_at timestamptz) RETURNS bigint`, `SECURITY DEFINER SET search_path = platform, public, pg_temp`. It checks the incident is in `app.visible_incident_ids()` for the current user (or the caller is the worker role), takes the next cursor with `INSERT ... ON CONFLICT (incident_id) DO UPDATE SET last_seq = last_seq + 1 RETURNING last_seq`, and inserts the event with `actor_id = app.current_user_id()`. The counter row stays locked until commit, so cursors are gap-free **in commit order**; services call it as the last statement before commit to keep the lock short. No application role inserts into the tables directly.
- `platform.append_event_system(...)`: the same append without the caller check, `SECURITY DEFINER SET search_path = platform, public, pg_temp`, with `REVOKE EXECUTE ... FROM PUBLIC` (PostgreSQL grants new functions to `PUBLIC` by default) and no grant to any application role. Only other owner functions call it: the `AFTER INSERT` trigger on `citizen_requests` that appends `citizen_request.received` (the citizen role cannot see the incident and must not call `append_event`), and the utility feed function (MIG-18).
- RLS: read only for incidents in `app.visible_incident_ids()`; audience filtering happens in the API; no update or delete for any application role (append-only). The retention function (owner) deletes and moves `min_retained_seq`.
- **Checks:** two concurrent transactions get consecutive cursors in commit order; a rolled-back transaction leaves no gap; app role cannot insert, update or delete an event directly; `append_event` for an incident the user cannot see fails; a citizen request insert appends one event; `prosecdef` and `search_path` are set.

### MIG-02 Outbox
- `platform.outbox (id uuid PK, kind text CHECK IN ('JOB','PUSH','SMS','EMAIL'), payload jsonb, created_at, available_at, dispatched_at, attempts int, last_error text)`, partial index on undispatched rows.
- Written by the API in the business transaction; read and updated by the worker only. Payloads hold IDs, never personal data, codes or secrets.
- **Checks:** app can insert but not read; worker can claim with `FOR UPDATE SKIP LOCKED`.

### MIG-03 Idempotency keys
- `platform.idempotency_keys (id, actor_kind text CHECK IN ('USER','CITIZEN'), actor_id uuid, operation text, key text CHECK (length(key) BETWEEN 1 AND 128), request_hash bytea, status text CHECK IN ('IN_PROGRESS','COMPLETED'), response_status smallint, response_body jsonb, created_at, expires_at, UNIQUE (actor_kind, actor_id, operation, key))`, index on `expires_at`.
- RLS: a user sees and writes only rows with their own `actor_id`; a citizen likewise through `app.current_citizen_id()`; the worker deletes expired rows.
- **Checks:** another user's key is invisible; duplicate insert conflicts on the unique key.

### MIG-04 Staff sign-in security
- Columns on `user_sessions`: `client_kind` (`WEB` or `MOBILE`), `access_token_hash text UNIQUE`, `access_expires_at`, `idle_expires_at`, `family_id`, `replaced_by`, `last_seen_at`; `ALTER COLUMN refresh_token_hash DROP NOT NULL` (web sessions have no refresh token) with `CHECK (client_kind = 'WEB' OR refresh_token_hash IS NOT NULL)`. All token hashes are lowercase hex `text` of a peppered SHA-256 of a 256-bit random token, matching the existing `refresh_token_hash text` column (`02_identity_access.sql:66`), so no column changes type.
- `platform.user_security (user_id PK -> users, failed_logins int, locked_until timestamptz, mfa_secret_enc bytea, mfa_enabled_at, mfa_last_step bigint, recovery_code_hashes bytea[])`, readable only through functions.
- `platform.user_action_tokens (id, user_id, purpose CHECK IN ('INVITE','PASSWORD_RESET','MFA_CHALLENGE'), token_hash text, expires_at, consumed_at)`.
- `SECURITY DEFINER` functions, each with `SET search_path`, granted to `rescuevision_app` only:
  - Sign-in reads the hash through the existing `app.get_login(p_email)` (`15_security.sql:140-144`), already limited to `rescuevision_app` (`15_security.sql:264`); `platform.login_state(p_user uuid)` returns the lock state; `platform.record_login_result(p_user uuid, p_ok boolean)` updates the counters and lock.
  - `platform.create_session(...)`, `platform.rotate_session(p_family uuid, p_old_refresh_hash text, ...)` (reuse of an old refresh token revokes the whole family), `platform.revoke_session(p_session uuid)`, `platform.revoke_user_sessions(p_user uuid)` (checks the caller is the user, their agency admin, or the platform admin).
  - `platform.resolve_session(p_hash text)` returns the user and expiry for a valid, unrevoked session of an active user, and for web sessions moves `idle_expires_at` forward by 30 minutes (NFR-SC-04), writing at most once a minute.
  - `platform.accept_invitation(p_token_hash text, p_password_hash text)`, `platform.reset_password(p_token_hash text, p_password_hash text)` (revokes all sessions), `platform.consume_action_token(...)`.
  - `platform.write_security_audit(p_action text, p_user uuid, p_detail jsonb)` for sign-in, lockout, reset and MFA events, which happen before an identity is set.
- **Checks:** app role cannot read `password_hash`, token hashes or MFA secrets directly; an expired, revoked or idle session resolves to nothing; a suspended user's session resolves to nothing; resolving slides the idle window.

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
`log_mission_status()` and `log_case_changes()` currently write history rows without the person who acted (FR-AC-09, FR-PT-10). Replace them (restating their attributes) to record `app.current_user_id()` as the actor, and a note read from a transaction-local setting `app.change_note` that the service sets with `set_config(..., true)` before the update.
- **Checks:** a mission status change and a case change each produce a history row with the actor and note; a change with no identity (worker) records a null actor and the job ID.

### MIG-16 Missing columns
Columns the screens and use cases need that the schema lacks:
- `mission_assignments.responded_at timestamptz`, `mission_assignments.response_note text` (UC-11 decline reason; guarded by OD-34).
- `sos_alerts.location_error_m numeric(7,2) CHECK (>= 0)`, `sos_alerts.resolution_note text` (same name and type as the cases tables, `08_persons_cases.sql:39,73`).
- `hazards.location_error_m numeric(7,2) CHECK (>= 0)`.
- `citizen_requests.rejection_reason text` with `CHECK (status <> 'REJECTED' OR rejection_reason IS NOT NULL)` (`duplicate_of_id` already exists, `05_citizens_media.sql:37`).
- `citizens.blocked_reason text`, `citizens.blocked_at timestamptz`, `citizens.blocked_by uuid -> users`, with `CHECK (is_blocked = (blocked_at IS NOT NULL))`.
- **Owner part (OD-34):** recreate `a_guard_columns` on `mission_assignments` as `app.restrict_update('mission.assign', 'response', 'responded_at', 'response_note')`, otherwise the existing guard refuses the new columns.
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

## Operations the deploy area needs

- Monthly partitions for `responder_positions` and `audit_log` exist only to December 2027 (`11_field_reports_audit.sql:168-169`). A monthly maintenance task with the owner credential calls `create_monthly_partitions()` and revokes direct access to the new partitions, like `15_security.sql` does.
- Retention (D6, NFR-PV-04): the schedule is OD-35. The worker's retention task calls owner-approved `SECURITY DEFINER` delete functions, moves `min_retained_seq`, and queues object keys in `platform.deleted_objects`. Tested with a clock-advance test (step 10.4).
