# Roadmap

The backend is built in 10 phases. Each step is one pull request into `dev` (about 400 changed lines, generated files excluded). A step starts only when the steps it depends on are merged, and it is finished only when everything in its "Tests" list exists and passes with `make check`.

Order matters for three reasons:

1. **Foundations before features.** Every endpoint depends on the same core: the database session that sets the RLS identity, sign-in, `require()`, errors, pagination, idempotency, rate limits, events and the outbox. If they are wrong, every feature is wrong, so they are built and tested first (phases 1, 2 and 4).
2. **Flows before breadth.** After the core, we build the three end-to-end flows from [ARCHITECTURE.md](../ARCHITECTURE.md#three-flows-end-to-end) one at a time, so each ends with something that works from the phone or console to the database and back. Flow 2 comes first because its database engine already exists.
3. **AI last.** The rest of the system must work when AI is down (NFR-RL-04). Building the AI path last proves that.

Legend: **Rules** are IDs from [RULES_INDEX.md](../RULES_INDEX.md). **OD** are [owner decisions](00-owner-decisions.md). **MIG** are [migrations](04-database-migrations.md). Endpoint IDs (INC-03, HZ-02 and so on) are in [03-api-catalogue.md](03-api-catalogue.md).

## Overview

| Phase | Goal | Steps | Ends with |
|---|---|---|---|
| 0 | Owner prerequisites | 0.1 to 0.3 | Gates wired, first security decisions taken |
| 1 | Skeleton, gates and test harness | 1.1 to 1.5 | An empty app that passes every gate against a real PostGIS 18, and the platform tables |
| 2 | Core plumbing | 2.1 to 2.7 | Sign-in, RLS identity, authorization matrix, idempotency, rate limits, live events |
| 3 | Identity and incidents | 3.1 to 3.6 | UC-01, UC-11, UC-13, UC-16, UC-18 and part of UC-12 |
| 4 | Worker, outbox, notifications and uploads | 4.1 to 4.3 | Jobs with leases; push, SMS and e-mail through adapters; safe uploads |
| 5 | Flow 2: flood report to alert and re-route | 5.1 to 5.7 | UC-04, UC-07, UC-14, UC-20 end to end |
| 6 | Persons, cases and citizens | 6.1 to 6.5 | UC-05, UC-06, UC-10, UC-17 |
| 7 | Flow 3: offline field work | 7.1 to 7.2 | UC-09 end to end, with replay after a dropped connection |
| 8 | Imagery, buildings and AI | 8.1 to 8.8 | Flow 1 end to end; UC-02, UC-03, UC-19 |
| 9 | Reports | 9.1 to 9.3 | UC-08, UC-15 |
| 10 | Hardening | 10.1 to 10.5 | MFA, performance budgets, chaos and restore, security review, docs |

**What can run in parallel.** Phases 1 and 2 are sequential. After phase 2, phases 3 and 4 can run side by side. After both, phases 5, 6 and 8 touch different modules and can run in parallel in separate worktrees (one agent or person per module at a time, rule P1), with two cross-links: step 6.3 (citizen request conversion) waits for 5.2 and 5.3, and step 8.5 (vision jobs) waits for 6.1. Phase 7 needs 5 and 6. Phase 9 needs 8.6. Phase 10 comes last.

```
0 ─> 1 ─> 2 ─┬─> 3 ─┬─> 5 ─┐
             └─> 4 ─┼─> 6 ─┴─> 7        cross-links: 5.2, 5.3 ─> 6.3
                    └─> 8 ─> 9 ─> 10                 6.1 ─> 8.5
```

---

## Phase 0: owner prerequisites

**0.1 Wire the backend gates (OD-14).** The owner changes the locked `Makefile` and `.github/workflows/ci.yml` so `make check-api` runs, from `backend/`: `uv sync --locked`, `uv run mypy --strict src tests`, `uv run lint-imports ../.importlinter`, `uv run pytest`; adds `make check-auth` (the route matrix, rule B4); and builds the test database image (below) in CI. Done when `make check-api` on an empty `backend/pyproject.toml` runs the tools instead of failing.

**0.2 Decide the items that block early steps:** OD-08, OD-13, OD-15, OD-21, OD-34. Record each answer in this folder or, for lasting decisions, in `DECISIONS.md` (owner).

Status: 0.1 and 0.2 are done. See [Decided](00-owner-decisions.md#decided). The stack covers the roadmap through 10.3. Support withdrawal is lead-only pending OD-11. Existing citizens can submit requests. Registration awaits OD-09. The SOS photo follow-up binds accepted uploads. Production hardware measurements remain pending.

**0.3 Schedule the rest.** Every other OD has a "Blocks" step. The owner answers it before that step starts, so no step stalls halfway.

## Phase 1: skeleton, gates and test harness

### 1.1 Project scaffold
- **Delivers:** `backend/pyproject.toml` managed by `uv` (Python 3.12, `uv.lock` with hashes), the package `backend/src/rescuevision_api/` with `core/`, the ten empty domain packages, `events/` and `jobs/`. An app factory `create_app(settings)`, `GET /healthz` (process alive) and `GET /readyz` (database and object storage reachable). Typed settings that refuse to start when a secret is missing (X4). JSON logging with correlation IDs (X3). Domain ownership as in OD-23. One RFC 9457 error handler (X2). Pure ASGI middleware only (never `BaseHTTPMiddleware`, which buffers SSE). `.env.example` with placeholders only.
- **Rules:** X1 to X6, B1, B2, B13.
- **Tests:** startup fails with a missing secret; `/healthz` 200; `/readyz` 503 when the database is down; an unknown route returns problem details with `correlation_id`; a log sentinel test proves a password and a phone number never reach the log.
- **Depends on:** 0.1 (OD-14).
- **Done when:** `make check-static check-api` pass; `lint-imports` passes with the locked `.importlinter`.

### 1.2 Test harness with real PostGIS 18
- **Delivers:** a test database image `rescuevision/postgis-test:18-3.6` (PostGIS 18 with pgRouting and pgvector installed at image build time, so tests need no network, T3), defined by a Dockerfile under `database/`. A pytest session fixture that starts it with testcontainers, builds the schema once with `database/build.sh --no-demo` into a template database (D7), and gives each test a fresh copy (`CREATE DATABASE ... TEMPLATE`). Connections log in as the real roles (`rescuevision_app`, `rescuevision_worker`, `rescuevision_citizen`), never as the owner (B8). Factories for agencies, users of each role, incidents and participation. A fixed clock and fixed seeds (T3). An HTTP client `httpx.AsyncClient(transport=ASGITransport(app), base_url="https://test")` inside `asgi_lifespan.LifespanManager(app)`, so the app's lifespan runs and `Secure` cookies work.
- **Rules:** T1 to T4, B8, D7.
- **Tests:** the app role cannot read another agency's incident (RLS works in the harness); a test fails if any test connects as a superuser; the demo scenario is absent.
- **Depends on:** 1.1.

### 1.3 Migration tooling
- **Delivers:** `dbmate` with its table outside `public` (`DBMATE_MIGRATIONS_TABLE=dbmate.schema_migrations`; dbmate creates the `dbmate` schema itself when the migration role may create schemas), so `checks.sql` still counts 56 tables in `public`. `database/build.sh` learns to apply a migration marked `-- migrate:up transaction:false` without `--single-transaction`. The schema `platform` for new machinery tables.
- **Rules:** D1, D7.
- **Tests:** `make check-db` passes; dbmate `up` twice from empty and once from the last release; Squawk passes.
- **Depends on:** 1.2.

### 1.4 Platform tables
- **Delivers:** MIG-01 (event log and per-incident cursor), MIG-02 (outbox), MIG-03 (idempotency keys), MIG-04 (staff sign-in security), MIG-15 (history triggers record the actor and note), MIG-16 (missing columns, with the owner's widened `mission_assignments` guard, OD-34). RLS and the `SECURITY DEFINER` functions for each, reviewed by the owner (OD-13). New checks in `database/tests/checks.sql`.
- **Rules:** D1 to D5, C2, B5, B11.
- **Tests:** role-matrix checks for each new table (allowed and denied, active and revoked membership); the function checks listed in [04](04-database-migrations.md).
- **Depends on:** 1.3, OD-13, OD-34.

### 1.5 Contract gate
- **Delivers:** a script that exports the OpenAPI document to `contracts/openapi.json`; a gate that fails if the committed file differs (C1); `oasdiff breaking` against the last released contract (C4; before the first release, against `dev`). The frontend generates its client from this file; the gate also checks that the TypeScript client generates.
- **Rules:** C1, C4.
- **Tests:** changing a response model without regenerating fails the gate.
- **Depends on:** 1.1.

## Phase 2: core plumbing

### 2.1 Database sessions and the RLS identity
- **Delivers:** three engines: `app` (staff), `citizen` (citizen channel) and `worker`. A unit of work: one `AsyncSession`, one transaction, and as its first statement `SELECT app.set_session_user(:uid)` (or `app.set_session_citizen`). A guard that refuses statements on a connection whose identity is not set, except an allowlist of pre-identity functions. All ORM relationships `lazy="raise"`. Details in [02](02-structure-and-core.md#database-session-and-rls-identity).
- **Rules:** B1, B8, B9.
- **Tests:** two users' requests on one pooled connection never see each other's rows; a query without identity is refused by the guard; the identity disappears after commit, after rollback and on connection check-in; a lazy relationship access raises.
- **Depends on:** 1.4.

### 2.2 Staff sign-in and sessions
- **Delivers:** ID-01 to ID-09 (sign-in, refresh, sign-out, invitation acceptance, password reset, `/me`) through the `SECURITY DEFINER` functions of MIG-04. Opaque session tokens (only their hash is stored), cookie for the web, bearer and rotating refresh token for the app. Argon2id. Lockout and progressive delay. A 30-minute idle window that slides on every authenticated web request (NFR-SC-04). Suspended users lose access on the next request. An e-mail sender interface with a fake and a log-only adapter (the real one is wired in 4.2). Security events written through `platform.write_security_audit()`. MFA endpoints exist but are only enforced in 10.1. Details in [07](07-security-and-rate-limits.md#sign-in-and-sessions).
- **Rules:** B4, B6, NFR-SC-01, NFR-SC-04, NFR-SC-05, W11, T6.
- **Tests:** wrong password and unknown e-mail give the same answer and similar time; lockout and recovery; refresh rotation, and reuse of an old refresh token revokes the whole family; a suspended user's next request is 401; idle timeout with a fake clock (29:59 passes, 30:01 fails, and an active user is never logged out); tokens and passwords never appear in logs or in the database in plain form; CSRF: a cookie write without the right `Origin` and `Sec-Fetch-Site` is 403, a bearer write is not affected.
- **Depends on:** 2.1, OD-08 (database part may follow; the API refuses inactive users itself).

### 2.3 Authorization and the route matrix
- **Delivers:** a `Principal` (user, agency, role, permissions, loaded once per request), `require("permission")` and incident-scoped dependencies (`incident_member`, `own_mission`, `authoring_agency`, `participating_agency` for OD-27). The `check-auth` test that lists every OpenAPI operation and fails if one has no allowed and no denied case (other agency, wrong role, citizen, suspended user, expired session).
- **Rules:** B4, NFR-SC-02.
- **Tests:** the matrix fails when a route is added without cases (prove it with a dummy route); 404 for objects of incidents the user's agency has not joined; 403 for a permission the role lacks.
- **Depends on:** 2.2.

### 2.4 Input bounds, errors and pagination
- **Delivers:** a base input model (`extra="forbid"`, bounded strings, lists, numbers, coordinates, bounding boxes); the problem-details catalogue (stable codes and message keys); keyset pagination with signed opaque cursors (default 25, maximum 100); allowlisted filters and sorts.
- **Rules:** B2, B3, X2.
- **Tests:** unknown field 422; oversize string 422; equal sort values keep a stable order; last page has no cursor; a tampered or foreign cursor is 422.
- **Depends on:** 2.1.

### 2.5 Idempotency
- **Delivers:** an `Idempotency-Key` dependency for retryable commands, stored with the response in the same transaction as the effect (MIG-03). Same key and body replays; different body is 409 `idempotency_key_reused`; a request still running is 409 `idempotency_request_in_progress` with `Retry-After`. Keys live 7 days (M2).
- **Rules:** B5, M2, OD-16.
- **Tests:** concurrent duplicates create one effect; replay after a restart returns the same body; a rolled-back request leaves no key; keys of another user do not collide.
- **Depends on:** 2.1.

### 2.6 Rate limits and resource caps
- **Delivers:** per-account and per-IP limits by bucket (in memory, one API process, OD-21), checked before the body is read; the durable counters are the account failures of step 2.2 (one-time codes get theirs in step 6.2); body limit (1 MiB, files never pass through the API); caps on open SSE streams, job queue depth and heavy jobs (built with the stream in 2.7 and the queue in 4.1, where they are used); reserved capacity for SOS; client IP trusted only from Caddy. 429 with `Retry-After`; 503 when saturated. Buckets in [07](07-security-and-rate-limits.md#rate-limits).
- **Rules:** B6, B13, OWASP API4.
- **Tests:** each bucket's limit and reset with a fake clock; exact rates with no drift; every route pinned to its bucket and every bucket to its rates; a refused request's body is never read; SOS still accepted while the write bucket is exhausted, with its own per-address limit; IPv6 /64 aggregation; a spoofed `X-Forwarded-For` from outside Caddy is ignored; reset cooldowns per recipient, not spent by a dropped job; 413 for a large body.
- **Depends on:** 2.3.

### 2.7 Event log and live updates
- **Delivers:** `events.append(...)` used by every service inside its transaction (through `platform.append_event`, MIG-01); EV-01 `GET /incidents/{id}/events`: SSE with `Last-Event-ID` or `?after=`, and JSON catch-up with `?since=` for the mobile app; a `NOTIFY` wake-up; audience filtering; heartbeats; membership re-checks while streaming; bounded buffers; `resync.required` when a cursor is older than the retained window. Details in [05](05-events-and-live-updates.md).
- **Rules:** B12, C2, DEC-08.
- **Tests:** cursors gap-free in commit order with two concurrent transactions; resume from `Last-Event-ID` loses nothing and duplicates nothing; the cursor advances past events filtered out for this user (heartbeat test); a user whose agency withdraws is disconnected within one re-check; an event for one audience never reaches another; the same fixtures replay on web and mobile (`contracts/events/`); the generated TypeScript client handles both response types.
- **Depends on:** 2.3.

## Phase 3: identity and incidents

### 3.1 Agencies, users and the audit log (UC-18, UC-16)
Agencies, e-mail invitations and resends, the OD-42 owner command, user edits, suspension and reactivation (MIG-20), and the platform audit log (ID-35). An agency admin cannot change their agency's type (OD-36). **Tests:** one agency per user and admin limits are enforced; an agency admin cannot touch another agency's users; suspension ends sessions at once. **Depends on:** 2.3 to 2.5.

### 3.2 Teams, members and vehicles (UC-16)
Teams and leaders, members with one active team per responder (409 naming the current team), vehicles with call sign and maximum water depth. **Depends on:** 3.1, OD-10.

### 3.3 Incidents, participation and zones (UC-01, UC-12)
Declare an incident with its area, invite agencies (the invited agency learns through a notification and the incident list, not the incident stream, which needs active membership), accept or decline, withdraw (OD-11), contain or close, draw zones. **Tests:** a declined or withdrawn agency loses access on its next request and its stream closes; only the lead agency invites; the event for a withdrawal is appended before the caller's membership ends. **Depends on:** 2.7, OD-11.

### 3.4 Missions and assignments (UC-11)
Create, assign a team or a responder (never both) with an optional vehicle, accept or decline (with the time and note, MIG-16, OD-34), start, complete, cancel (also from `IN_PROGRESS`, OD-28), return to `PLANNED` when every assignment is declined or released. The service enforces the state machine; the column guard stops a responder from retargeting a mission; the history row carries the actor and note (MIG-15). Notification rows and outbox entries for the assignees (sent once 4.2 lands). **Depends on:** 3.2, 3.3.

### 3.5 Positions and SOS (UC-13, FR-FC-02, FR-FC-03)
Position batches (idempotent, at most one event per responder every 5 seconds, OD-20), latest positions with age, stale after 5 minutes. SOS raise (idempotent, reserved capacity, durable in under 1 second, with location accuracy, MIG-16), acknowledge, resolve with a note. A photo on an SOS is attached when 4.3 lands. **Tests:** SOS budget under load (B13): a load test on the real server shows SOS accepted in under 1 second while the floor and the job queue are saturated; a queued SOS replayed twice creates one alert. **Depends on:** 3.4, 2.6.

### 3.6 View presets (DEC-12, W12)
`GET /api/v1/view-presets/current` returns the widgets, accent and default layers for the user's agency type and role (MIG-12). Presentation only: the server still authorizes every call. **Depends on:** 3.1.

## Phase 4: worker, outbox, notifications and uploads

### 4.1 Worker, outbox relay and leases
The worker entry point `jobs/worker.py` (same package, `psycopg` 3 for Procrastinate, asyncpg for SQLAlchemy). Procrastinate in its own schema (MIG-06); the relay that turns committed outbox `JOB` rows into Procrastinate jobs exactly once (OD-15); leases, heartbeats, a maximum attempt count and a visible terminal failure; retry creates a new job row linked to the failed one; periodic tasks for retention cleanup. MIG-06 and MIG-13 (actor foreign-key indexes, defect 6). **Tests:** kill the worker mid-job and the job is re-claimed once; a job that keeps failing ends `FAILED` with its reason; the relay never defers a job twice. **Depends on:** 2.7.

### 4.2 Push, SMS and e-mail adapters
Interfaces for push (Expo push service to FCM and APNs, IR-SW-05), SMS (IR-SW-06) and e-mail, each with a fake for tests and a log-only adapter for development. Sending goes through the outbox (kinds `PUSH`, `SMS`, `EMAIL`) so a failed provider retries without blocking the request. The exception is the citizen one-time code, which is sent directly after commit so the code is never stored. Device token registration (`user_devices`). The notification mark-read path updates only `read_at` (OD-36). **Depends on:** 4.1.

### 4.3 Upload pipeline (B7)
Upload intents per domain (staff capture images, staff media, citizen media, base-map and raster imports): the API checks permission, declared type and size, and returns a pre-signed URL to a quarantine key it generated; the client confirms; the worker checks the real type, dimensions and decoded size, hashes, and promotes or rejects (MIG-07). A status endpoint per intent. Abandoned and rejected objects are deleted through `platform.deleted_objects`. **Tests:** the bad-file fixtures in [06](06-jobs-uploads-and-ai.md#uploads-b7-nfr-rl-03) are all rejected before processing. **Depends on:** 4.1.

## Phase 5: flow 2, flood report to alert and re-route

### 5.1 Hazard engine fixes (MIG-11)
Fix defect 2 (overlapping closures), deduplicate alerts per rule and partner (a second report of the same flood joins the existing alert), check `expires_at` on the second hazard, notify responders inside or within the danger buffer of the zone and in this incident, and apply OD-18 (AI-detected hazards wait for confirmation). **Tests:** the closure scenario in all four orders leaves roads exactly as before; a second flood report does not raise a second alert; an expired gas leak does not fire; an AI-suspected flood does not close roads until confirmed. **Depends on:** 1.4.

### 5.2 Roads (FR-MR-06, FR-MR-07, IR-SW-02)
Road segments in a bounding box; condition observations from responders (idempotent, one source) whose effects (cost, route invalidation, notifications) run through the path agreed in OD-30; `HAZARD_CLOSED` segments cannot be reopened by an observation; road network import from open map data (RD-05, `IMPORT_ROADS` job). **Depends on:** 3.3, 4.3, OD-30.

### 5.3 Hazards and infrastructure assets (UC-07 start, UC-14)
Report a hazard with location accuracy and an optional photo (MIG-14, OD-12); in the same transaction run the engine through `app.evaluate_hazards_for()` (OD-01) so the alert, closures, invalid routes and notifications commit with the report. Assets and power state. The utility feed endpoint (HZ-09) with signed requests ([07](07-security-and-rate-limits.md#utility-feed-hz-09)) through MIG-18 (OD-37). **Tests:** NFR-SF-02 (unknown power counts as energised); the chain completes in under 60 seconds (NFR-PF-04; target well under 1 second); utility feed with a bad signature, an old timestamp or another operator's asset is refused. **Depends on:** 5.1, 5.2, 3.5, 4.2, 4.3, OD-01, OD-12, OD-37.

### 5.4 Compound alerts (UC-07 end)
List, detail (rule, sources, distance, zone, closed roads), acknowledge, resolve or mark false alarm through `resolve_compound_alert()`. Only `alert.resolve` holders of a participating agency (OD-02, OD-27). **Depends on:** 5.3.

### 5.5 Route planning (UC-04)
pgRouting on `road_segments` through one database function (for example `app.plan_routes(p_incident, p_from, p_to, p_vehicle)`) that builds its edge query inside PostgreSQL with `format(... %L ...)` from its own arguments, never Python string formatting (B1, Ruff S608). The API never calls a `pgr_*` function itself: they run SQL handed to them as text, so the unit-of-work guard refuses them (step 2.1), and the migration revokes them from the citizen and read-only roles. It drops `BLOCKED` and `HAZARD_CLOSED` segments and floods deeper than the chosen vehicle can cross; up to three routes; "no safe route" lists the blocking closures; unverified segments are marked; saved routes keep their segments; `route.invalidated` when a segment closes. **Tests:** NFR-PF-03 on a synthetic 50,000-segment graph (p95 under 5 seconds); a closure invalidates exactly the routes that use it; depth just above and just below the vehicle limit. **Depends on:** 5.2.

### 5.6 Hazard rules administration (UC-20)
Platform admin creates, edits and deactivates rules with bounds (distances at least 0, severity 1 to 5). **Depends on:** 5.3.

### 5.7 Flow 2 end to end (T5)
One test drives the flow through Caddy with an SSE client: a responder reports a flood next to an energised line; the commander's stream receives `alert.raised`, `roads.closed`, `route.invalidated`; the responder gets a push (fake) and a new route; the commander resolves; roads reopen. Run again with the AI services stopped and with a throttled CPU. **Depends on:** 5.3 to 5.5.

## Phase 6: persons, cases and citizens

### 6.1 Detections and tracks (UC-05)
Read detections and tracks (uncertainty radius and age), review a detection: confirm, dismiss or leave pending (MIG-08, OD-07). **Depends on:** 3.3, OD-07.

### 6.2 Citizen sign-in (UC-10 start)
Send a one-time code by SMS, verify it, open a citizen session (MIG-05, OD-09). Hashed codes, 5-minute life, 5 attempts, send limits per phone and per IP, blocked citizens refused. **Depends on:** 4.2, OD-09.

### 6.3 Citizen requests (UC-10)
Submit a request (type, location, people count, description, optional photos; nothing else, NFR-PV-01) and see its status with the rejection reason (MIG-16). Staff verify, reject, mark duplicate of an original, or convert to a case, a hazard or a road observation (OD-31). Out-of-area requests for the platform admin (OD-04). The `citizen_request.received` event is appended by a database trigger, because the citizen role cannot write to the incident event log. **Depends on:** 6.2, 4.3, 5.2, 5.3, OD-04, OD-31.

### 6.4 Citizen blocking (UC-17)
Block and unblock with a reason (MIG-16, OD-05); blocking revokes the citizen's sessions (`platform.revoke_citizen_sessions`) and is recorded in the audit log. **Depends on:** 6.3, OD-05.

### 6.5 Assistance cases (UC-06)
Create from a track, a verified citizen request or a responder report; verify; assign to a mission; status and START triage from the field (idempotent); link a building (OD-33); receiving facility; case events with their author (MIG-15); facilities list; offer to link instead of duplicating. The service enforces the case state machine (OD-17). **Tests:** a `DETECTED` case cannot be assigned (NFR-SF-01); every change writes a case event with the actor; a track last seen more than the freshness limit ago is flagged as last-known position. **Depends on:** 6.1, 6.3, 3.4, OD-33.

## Phase 7: flow 3, offline field work

### 7.1 Catch-up and replay
Hardening of `?since=` catch-up and the idempotent commands the phone queues: commands replayed in order after hours offline, expired keys rejected clearly, a command queued for more than the 7-day key life dropped by the app rather than sent (the server forgets a deleted key, so it would run again), old payload versions still accepted (C4, with fixtures of old queued payloads). **Depends on:** 2.7, 3.5, 5.2, 5.3, 6.5.

### 7.2 Flow 3 end to end (UC-09)
A responder accepts a mission, goes offline, records a hazard report, a case update and an SOS; the connection returns; the client sends the queue twice (a crash after sending, before confirmation); the server applies each once; the client catches up with `since`. **Depends on:** 7.1.

## Phase 8: imagery, buildings and AI

### 8.1 Capture sessions and images (UC-02 start, NFR-RL-03)
Create a capture session (pre or post event), add images through 4.3, resume an interrupted session, reject duplicate files by checksum within the session (MIG-17, OD-29), add missing GPS or exclude an image (OD-25). **Depends on:** 4.3, OD-25.

### 8.2 AI model registry (UC-19)
Register a model with its digest and evaluation; activate (one active per task, atomic swap) only with weights, digest and metrics (MIG-10, defect 3); roll back. **Depends on:** 3.1.

### 8.3 AI client
The client for `ai-damage`, `ai-vision` and `ai-embed` following the C3 contract: deadlines, at most two retries with jitter on transient errors, a circuit breaker with an injectable clock, "AI unavailable" when open. A fake AI service implementing the contract for tests. The real services come from the AI area's template (`ai/serving/`, [AI.md](../AI.md)). **Tests:** fake-clock tests for deadlines, retries and the breaker (B10). **Depends on:** 4.1.

### 8.4 Damage analysis job (UC-02 end, F1)
`POST /incidents/{id}/jobs` with type `ANALYZE` returns 202 with a status URL. The job tiles the imagery, calls `ai-damage` per tile under the one-heavy-job lock, stores inference runs with model version and digest, raster masks and proposed assessments; reports progress at least every 30 seconds; fails visibly; can be retried. **Depends on:** 8.1 to 8.3, OD-15.

### 8.5 Vision jobs (F3, F4, proposed)
Person detection and tracking through `ai-vision`, behind a feature flag with an owner and expiry (X7) until a model passes A3. Skips images coarser than 5 cm per pixel (FR-PD-06), computes the uncertainty radius (FR-PD-05), stores detections as `PENDING`, and raises `track.stationary`. Requested tasks without a promoted model return `task_disabled`. **Tests:** against the fake `ai-vision`; the resolution threshold both ways. **Depends on:** 8.4, 6.1.

### 8.6 Buildings, assessments and costs (UC-03)
Building footprints imported from open map data (`IMPORT_BUILDINGS`), added or edited by hand; before and after imagery of a building (FR-DC-12); confirm or correct an assessment (a correction needs a reason, MIG-09); a responder's field proposal (OD-26); cost estimates with low and high range, frozen assumptions and disclaimer (NFR-SF-04); cost profiles. **Depends on:** 8.4, OD-26.

### 8.7 Precomputed products, map layers and export (OD-24, UC-12, IR-CM-05)
Import orthomosaics and 3D tiles prepared before the demo (`REGISTER_RASTER`, verified by hash); the layers endpoint (which layers have data, how fresh, "AI unavailable"); GeoJSON export of incident layers (RP-13). **Depends on:** 8.1.

### 8.8 Flow 1 end to end (T5)
An analyst creates a session, uploads images, starts analysis; the stream receives progress and `layer.available`; buildings appear as "AI proposed"; the analyst confirms one and corrects another. Run again with the AI service down: the job waits and the rest of the API answers. **Depends on:** 8.4, 8.6, 8.7.

## Phase 9: reports

### 9.1 Report generation
Frozen statistics snapshot from the incident data (including `UNCLASSIFIED` buildings, which the summary view misses), coverage gaps, disclaimer; PDF rendered by a `REPORT` job and stored in object storage. **Depends on:** 4.1, 8.6, OD-06.

### 9.2 Report lifecycle (UC-08)
Edit commentary and submit (OD-03), return for changes with a note (MIG-09), approve, publish, share with agencies; only published reports can be shared (FR-RP-06); only the authoring agency's commander approves (OD-36). **Depends on:** 9.1, OD-03, OD-36.

### 9.3 Similar past incidents (UC-15, proposed)
Embeddings from `ai-embed` (`EMBED` job) stored in `image_embeddings`; similarity search limited to incidents the user may see. Behind a feature flag (X7) until the embedding model passes A3. **Depends on:** 8.1, 8.3, 8.6.

## Phase 10: hardening

Each step depends on phases 1 to 9 being merged (10.1 needs only phase 2).

- **10.1 MFA (OD-19):** TOTP enrolment, single use per time step, recovery codes, required for admins and commanders.
- **10.2 Performance budgets (OD-22):** NFR-PF-01 to 05 and B13 measured on the real server; query plans checked with `EXPLAIN (ANALYZE, BUFFERS)` on realistic data (D4).
- **10.3 Failure drills:** kill the worker and the API during each flow; AI services down; database restart; restore drill hooks for the deploy area (O4).
- **10.4 Security and privacy review:** OWASP ASVS 5 and API Top 10 checklist with evidence (T6, NFR-SC-07); Schemathesis fuzzing of the whole OpenAPI; log sentinel tests on every module; retention and deletion jobs with clock-advance tests (D6, NFR-PV-04, OD-35).
- **10.5 Documentation:** move what lasts into `BACKEND.md` (through the owner for locked docs), update the report's Chapter 4 evidence, delete this folder.

### Flow 1 verification

Run `uv run pytest tests/api/test_flow_one.py` from the backend with Docker available. The test uses Caddy, the ASGI app, PostgreSQL, SeaweedFS, the job queue and an in-process inference fixture. It exercises the review workflow and service unavailability. Model accuracy requires separate evaluation.
