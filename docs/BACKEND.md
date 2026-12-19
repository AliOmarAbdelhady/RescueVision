# Backend

FastAPI, Python 3.12, SQLAlchemy 2 (async) with asyncpg, Pydantic v2. One package `backend/src/rescuevision_api`, run as `rescuevision-api` (HTTP) or `rescuevision-worker` (jobs). Read [ARCHITECTURE.md](ARCHITECTURE.md) first.

## Layout

```
backend/src/rescuevision_api/
  core/            settings, db session, auth, errors, logging, rate limits (imports no domain)
  <domain>/        identity, incidents, imagery, citizens, buildings, roads, cases, hazards, routing, reports
    router.py      HTTP only: parse, call one service function, return the response model
    service.py     business rules and the transaction; the only module other domains may import
    repository.py  SQLAlchemy queries, parameterized; no commits
    schemas.py     Pydantic request and response models
  events/          event log, outbox publisher, SSE endpoint
  jobs/            worker entry points
backend/tests/     unit/, api/, db/ (real PostGIS), fixtures/
```

Larger domains use a package for each layer, preserving the same import boundary. Domains match `database/schema/02` to `11`. `.importlinter` enforces the layers (router → service → repository) and that domains use each other only through `service`.

## Rules

Each rule has a gate. "Review" means no tool can check it, so the PR reviewer must.

| ID | Rule | Gate |
|---|---|---|
| X1 | **Never swallow an error.** No empty `except`, no `except: pass`, no `except Exception` that does not re-raise. Raise typed errors with `raise ... from err`. Only the outer HTTP or job boundary turns an error into a response, after logging it once. | Ruff `E722`, `BLE001`, `S110`, `S112`, `B904`, `TRY` |
| B1 | Routers are thin; services own the transaction; repositories own queries. No raw SQL built from strings; no `session.commit()` in a repository. | `lint-imports`; Ruff `S608`; review |
| B2 | Every endpoint is under `/api/v1`, with separate input and output models. Inputs use `extra="forbid"` and bounded fields (lengths, ranges, list sizes). Filters and sorts come from an allowlist. | Contract tests; unknown-field test per endpoint |
| B3 | Lists are paginated with opaque cursors, stable order plus a unique tie-breaker, default 25, maximum 100. Never return a whole table. | API tests: equal timestamps, last page, invalid cursor |
| B4 | **Deny by default.** Identity comes from the verified session only. Every operation checks the action, incident membership, the object and writable fields. A test lists every OpenAPI operation and fails if one has no allowed and no denied case (other agency, citizen, suspended user, expired session). | `make check-auth` route matrix |
| B5 | Retryable commands (SOS, field reports, uploads) take an `Idempotency-Key`. The key is bound to the user, the operation and a hash of the body; the result is stored with the effect in one transaction. Same key, different body: 409. | Concurrent and replay tests |
| B6 | **Rate limits** per account and per trusted client IP, plus limits on request size, open SSE streams, queue depth and heavy jobs. Over the limit: 429 with `Retry-After`; saturated: 503. SOS keeps reserved capacity. Trust client IPs only from Caddy. | Load tests per quota |
| B7 | Uploads go to a private quarantine. Check declared and real type, dimensions, decoded size and owner before any processing. Object keys are generated, never taken from the client. | Bad-file fixtures |
| B8 | One transaction per unit of work. Set the RLS identity with `SET LOCAL` from the authenticated user before touching protected rows. Never share an `AsyncSession` between tasks. The app never connects as the table owner or with `BYPASSRLS`. | DB tests reuse one connection for two users |
| B9 | **No N+1 queries.** All relationships use `lazy="raise"`; load what you need with `selectinload`/`joinedload` or one query. Every list endpoint has a test that the query count is the same for 1 and 25 rows and under its budget (starting budget 6). | Query-count test per list route |
| B10 | Calls to AI services and other dependencies have connect, read and total deadlines; retry only transient, idempotent work, at one layer, with jitter, at most twice; open a circuit after repeated failures and report "AI unavailable" while the rest of the API keeps working. | Fake-clock job tests |
| B11 | Business state, outbox entry and job row are written in one transaction. Jobs have leases, a maximum attempt count, a visible terminal failure, and effects that are safe to repeat. | Kill-and-restart job tests |
| B12 | SSE is per incident, from the durable event cursor; it re-checks membership while streaming, sends heartbeats, bounds buffers and resumes from `Last-Event-ID`. | Event tests through Caddy |
| B13 | Status codes mean one thing: 201 created, 202 queued (with a status URL), 401 no valid session, 403 forbidden or 404 for objects the user may not know exist, 409 conflict, 422 invalid input, 429 limited. Under one heavy job, p95 reads stay under 500 ms and SOS is durably accepted in under 1 s. | API and load tests |
| B14 | Caddy sets TLS, explicit CORS origins, `nosniff`, a frame policy and `Cache-Control: no-store` on sensitive responses. | Edge test on real responses |

## Patterns

**Errors.** One error format for every failure: RFC 9457 problem details with a stable `code`, the HTTP status, a safe message key the client translates, and the `correlation_id`. Never send stack traces or SQL errors to clients. The body's one type is `ProblemDetails` in `core/problem_docs.py`: `problem_body` must return it (mypy), and the OpenAPI document declares it as `application/problem+json` on every error response and as each operation's `default` response, so the generated clients see the shape the server sends. The API tests validate every answer, success or failure, against the contract (`tests/fixtures/conformance.py`).

```python
# Wrong: the failure disappears.
try:
    await repo.save(report)
except Exception:
    pass

# Right: expected failures are typed; everything else propagates to the boundary.
try:
    await repo.save(report)
except UniqueViolation as err:
    raise DuplicateReport(report.idempotency_key) from err
```

**Queries.**

```python
# Wrong: one extra query per incident (N+1), and with lazy="raise" it fails loudly.
incidents = (await session.scalars(select(Incident))).all()
names = [i.lead_agency.name for i in incidents]

# Right: one round trip for the relationship.
stmt = select(Incident).options(selectinload(Incident.lead_agency)).limit(page.size)
```

**Authorization.** Every route declares its permission through one dependency; RLS is the second wall, never the only one.

```python
@router.get("/incidents/{incident_id}/cases", response_model=CasePage)
async def list_cases(incident_id: UUID, page: PageParams = Depends(),
                     user: User = Depends(require("incident.view"))) -> CasePage:
    return await cases_service.list_for_incident(user, incident_id, page)
```

**Logging.** Structured JSON with operation, duration, outcome and request, job and trace IDs. Never log tokens, passwords, phone numbers, names, exact locations or media URLs (X3).

## How one request flows

```
client ─HTTPS─> Caddy ─> pure ASGI middleware: correlation id, body size, client IP, CSRF on cookie writes
                           │
                      route: address limit, unknown query keys (422), input model (extra="forbid"),
                           │  current_principal, require("permission"), account limit, Idempotency-Key
                           │
                      service: one unit of work as this principal
                           │  BEGIN; SELECT app.set_session_user(:id); object checks; repository calls;
                           │  events.append(...); job and outbox rows; idempotency record; COMMIT
                           │
                      route: response model (200, 201, or 202 with a status URL)
                      any error: one handler -> problem details, logged once
```

The service commits before the response is sent (B1). Middleware is pure ASGI only. `BaseHTTPMiddleware` and `@app.middleware("http")` are not used because they buffer the body and break SSE and cancellation. The body limit counts bytes as they arrive and answers 413.

**Database roles and units of work (B8).** There are three engines, each on its own login: `rv_api` (in `rescuevision_app`), `rv_citizen_api` (in `rescuevision_citizen`) and `rv_worker` (in `rescuevision_worker`). Every new connection checks that it neither owns tables nor bypasses RLS, and refuses to start otherwise. A service opens exactly one unit per request through `core/uow.py`: `as_user`, `as_citizen`, `pre_identity` (the sign-in calls only) or `as_worker`. The unit runs `app.set_session_user` (or `app.set_session_citizen`), which is transaction-local. The identity is dropped on commit and rollback, so a pooled connection never carries it to the next request. An identity guard on the app and citizen engines refuses every statement without an identity, except one whole allowlisted function call. Session resolution commits in its own short transaction first, so the session lock is never held across business work (MIG-04). Every connection sets `statement_timeout` (`RV_DB_STATEMENT_TIMEOUT_MS`, 15 s; worker 5 minutes) and `idle_in_transaction_session_timeout` (1 minute). `core/models.Base` refuses any relationship not declared `lazy="raise"` (B9). SQL is the only schema source (DEC-11), and a model-drift test compares the SQLAlchemy models with the live schema. Geometry is WGS 84 (SRID 4326) GeoJSON, and distances use `geography`. If a pooler is ever added, disable prepared-statement caches in both SQLAlchemy and asyncpg.

**Principal and access checks (B4).** `current_principal` (`core/auth.py`) accepts the cookie `__Host-rv_session` for web sessions and `Authorization: Bearer` for mobile sessions, each only for its own kind. It resolves the session through `platform.resolve_session`, then reads the role's permissions on every request, so a role change applies at once. `require(permission)` takes a `Permission` literal that a test keeps equal to the seeded table, and answers 403 `permission_denied`. The service then calls the checks in `core/access.py`:

| Check | Passes when | Otherwise |
|---|---|---|
| `incident_member` | the agency actively joined, the incident is a historical reference (read-only), or the user is platform admin | 404 `incident_not_found` |
| `participating_agency` | the agency actively takes part and the incident is not historical (never the platform admin, OD-27) | 404, or 403 `incident_read_only` if the user may see it |
| `own_mission` | the mission is assigned to the user directly or through a current team, and not released or declined | 404 `mission_not_found` |
| `authoring_agency` | the object belongs to the user's agency | 403 `not_authoring_agency` |

RLS is the second wall and never the only one. Where a `15_security.sql` policy is known to be too open (OD-02, OD-33, OD-34, OD-36, OD-43), an API test proves the application wall holds until the owner changes the policy. The list is in the [decision register](backend-plan/00-owner-decisions.md).

## Inputs, lists, errors and retries

- **Inputs** (`core/inputs.py`). Every body and query model derives from `StrictInput`: unknown fields are 422, models are frozen, and no string may hold a control character. Shared bounded types include `Name` (120), `ShortText` (200) and `LongText` (4000, the only one allowing line breaks). Every route also refuses query keys it does not declare with 422 `invalid_input` (`core/query_keys.py`). This check runs before authentication, so an unknown key gets 422 even without a session.
- **Map queries**. Send one `bbox` string in `min_lon,min_lat,max_lon,max_lat` order, for example `bbox=31.23,30.04,31.24,30.05`. Use plain decimals within 100 characters. The server parses this value into `BBox` and checks the viewport bounds. Omit the parameter when no filter is needed.
- **Lists** (`core/pagination.py`). A list query extends `PageQuery` (`cursor`, `limit` 1 to 100, default 25) with `Literal` filters and sorts. Each sort maps to a keyset of a non-null column and the UUIDv7 id. The cursor is HMAC-signed and bound to the endpoint and filter, so a foreign or tampered cursor is 422. `tests/api/test_list_costs.py` proves 1 and 25 rows use the same number of statements, at most six (B9).
- **Errors** (`core/errors.py`, `core/problem_docs.py`). Typed errors (`NotFoundError`, `ForbiddenError`, `ConflictError`, and so on) carry a stable snake_case `code` and a message key. One handler renders `ProblemDetails` as `application/problem+json`. Every code is catalogued in `core/problems.py` and published as `contracts/problems.json`. A unit test fails when the source sends a code the catalogue lacks, or the catalogue lists one the source never sends.
- **Idempotency** (`core/idempotency.py`, B5). Retryable commands take `Idempotency-Key` (1 to 128 printable ASCII). The key is stored in `platform.idempotency_keys`, bound to the actor, the operation, the path parameters and a hash of the fields the client sent. It is written in the same transaction as the effect. A replay returns the stored status and body with `Idempotent-Replayed: true`. A different body gets 409, and a key older than seven days gets 409 `idempotency_key_expired`.
- **Configuration** (`core/settings.py`, X4). Settings come from environment variables and secret files. The app refuses to start when a required secret is missing or a placeholder. Feature flags live in `core/features.py` with an owner and an expiry date. A flag is off unless configured, and it switches itself off on its expiry date (X7).

## Events and live updates

Every visible change appends an event in the same transaction (C2). The envelope is `{id, schema_version, incident_id, type, occurred_at, correlation_id, payload}`. `id` is the per-incident cursor from `platform.append_event()`, gap-free in commit order (MIG-01). Payloads carry IDs and the few fields a client needs to redraw; details are fetched again through the authorized API. Payloads contain no names, phone numbers or free text. Each payload is a model in `events/schemas.py`. `uv run rescuevision-events ../contracts/events` writes the JSON Schema and replay fixtures, and `tests/contract/test_events_contract.py` fails on drift. A change that would break an old client gets a new `schema_version` (C4).

**Audience.** RLS decides which incidents a user sees; the event's audience decides which events inside it they receive. A service appends with `events.service.append(session, NewEvent(...))` as its last statement before commit, with audience entries `ToEveryone`, `ToAgency`, `ToUsers` or `ToPermission`. The stream and the catch-up filter with the same database function.

**One route, two answers (EV-01).** `GET /api/v1/incidents/{incident_id}/events`:

- With `?since=<cursor>&limit=<1..100>` it returns JSON `{events, next_since, resync_required}`, whatever the `Accept` header says. A short page's `next_since` is the head, so it moves past hidden events.
- Without `since`, and with `Accept: text/event-stream`, it opens the SSE stream (`events/stream.py`, B12).
- Otherwise it answers 406.

The stream works as follows:

- **Open.** The stream allows 5 per user (429 `too_many_streams`) and 200 per process (503 `streams_full`), both with `Retry-After: 5`. It resumes from `Last-Event-ID`, then `?after=`, then the head.
- **Database use.** It holds no connection between rounds. Each round re-checks `platform.session_is_live` (MIG-19) and membership, then reads up to 100 rows.
- **Wake-ups.** One `LISTEN incident_events` connection per process only wakes streams; rows always come from the table, so a missed notification costs only latency.
- **Heartbeat.** Every 15 s it sends a heartbeat with `id:`, which moves a browser's cursor past filtered events.
- **Resync.** A cursor older than `min_retained_seq` or newer than the head gets one `resync.required` frame, and the stream ends.
- **Slow clients and shutdown.** A frame not accepted within 10 s ends the stream. Shutdown closes every stream, and clients resume with `Last-Event-ID`.

Settings: `RV_SSE_HEARTBEAT_S`, `RV_SSE_SEND_TIMEOUT_S`, `RV_SSE_MIN_READ_INTERVAL_S`, `RV_SSE_MAX_STREAMS_PER_USER`, `RV_SSE_MAX_STREAMS`, `RV_SHUTDOWN_GRACE_S`. Caddy serves this route with `flush_interval -1` and no compression. Position events expire after 24 hours (OD-20). Retention for other events is OD-35. The citizen channel has no stream.

**Notifications.** Inbox rows and pushes are separate from events. Their title and body are message keys for the kinds marked keyed in `contracts/notifications.json` (`incidents/notification_keys.py`); a hazard alert carries its rule's own name and warning as plain text. `tests/unit/test_notification_keys.py` fails when the server writes a key the catalogue lacks.

**Offline replay (flow 3).** The phone keeps one `Idempotency-Key` with each queued payload and replays in order under the same account after sign-in. It reads events from its stored `since`, advances to `next_since` only after applying the whole page, and refreshes the incident when `resync_required` is true. Items queued for seven days or more need a person's review. The fixture `tests/fixtures/offline/sos-v1.json` pins replay compatibility (C4).

## Jobs, uploads and AI

Heavy work never runs inside a request (DEC-07). The API writes the business rows, a `processing_jobs` row, an outbox row and the first event in one transaction (B11), and answers 202 with a status path. The worker (`jobs/worker.py`) runs as follows:

- **Relay.** It defers each outbox row to Procrastinate's `heavy` queue with `queueing_lock` set to the job id. It marks the row dispatched on the same psycopg connection, so a crash does both or neither (OD-15).
- **Run.** It runs one heavy job at a time. Each attempt holds a 60-second lease with a fresh lease token, renewed by heartbeat. A stalled job is re-queued or failed by `reclaim`.
- **Finish.** Only the current lease holder can finish an attempt. Results are keyed by job and tile, so a repeat overwrites instead of duplicating.
- **Failure and retry.** A failed job shows `FAILED` with an `error_code`. Retrying creates a new row linked by `retried_from_job_id`.

Workers send `job.progress` at each heartbeat and `job.finished` to the requester. A full heavy queue answers 503 with `Retry-After`.

**Storage origins (B7, B14).** The API signs path-style GET, single PUT and multipart PUT URLs with the validated console origin. Only Caddy is public. The storage client for probes, reads, multipart control and worker operations uses the private S3 endpoint. A client sends the exact signed URL and byte count without session credentials. Single PUTs also require the declared Content-Type. See [the deployment settings](DEPLOY.md#signed-objects).

**Uploads (B7).** Files never pass through the API. A domain route checks permission and limits, creates an upload intent and returns a pre-signed PUT URL. The URL lives 10 minutes and is bound to a server-generated quarantine key and the declared length. Uploads above the multipart threshold use 8 MiB parts. After `complete`, the API checks the object size. The worker (`jobs/validation.py`) then:

1. reads the real type with libmagic;
2. opens images under a pixel limit (GeoTIFFs with rasterio);
3. hashes the bytes and refuses duplicates in the same session or uploader;
4. promotes exactly the checked bytes to the private bucket.

Rejected and expired objects are recorded in `platform.deleted_objects` and removed by the worker (MIG-07). Downloads use short-lived pre-signed GET URLs issued after an authorization check. SeaweedFS needs `signature_version="s3v4"`, path-style addressing and checksums `when_required` (`core/storage.py`).

**AI client (B10, C3, A6).** `jobs/ai.py` sends `Inference` requests to the private host's `/infer` on port 8000. Requests carry the object key and hash (never a URL), the CRS, units, GSD, the model name, version and digest, and an absolute deadline. The contract is generated into `contracts/ai/` and pinned by `contracts/ai/damage.json`. A call has a 60-second maximum or the shorter deadline. Redirects and compressed replies are refused. Replies are limited to 2 MiB and 1,024 predictions. Three failed calls open that service's circuit for 30 seconds. Storage or AI unavailability defers the job by 30 seconds, and the rest of the API keeps answering. Results are stored only as proposals: assessments and detections stay `PENDING`, and AI hazards stay `SUSPECTED`. A person confirms before anything changes a case, closes a road or dispatches a team. `RV_VISION_ENABLED` and similar-incident search default off.

Run `uv run --locked pytest -q -o addopts="" tests/unit/test_imagery_submission.py` from `backend/` to check person detection dispatch, including the building ID refusal and the low-resolution skip count, without a database or model service.

| Failure | Users see | Recovery |
|---|---|---|
| AI down or circuit open | job waits; layer shows "AI unavailable" | circuit half-opens after 30 s |
| Worker killed mid-job | job `RUNNING` until the lease ends | `reclaim` re-queues; the task repeats safely |
| Job keeps failing | `FAILED` with a code | analyst retries after fixing the cause |
| Upload abandoned | intent expires | cleanup aborts multipart and deletes the quarantine key |
| Relay down | job `QUEUED` | relay sweep on restart |

## Sessions, MFA and browser rules

| Topic | As built |
|---|---|
| Tokens (`core/tokens.py`) | `<row id>.<secret>`, 32 random bytes; the database keeps `HMAC-SHA256(RV_SESSION_TOKEN_PEPPER, secret)`. Malformed tokens are refused before any query. |
| Passwords (`core/passwords.py`) | Argon2id (19 MiB, 2 iterations, parallelism 1) in a thread, at most 4 at once. At most 64 requests wait, each for at most 5 s; beyond that the answer is 503 `busy`. Minimum 12 characters, checked against a common-password list. |
| Sign-in | Unknown e-mail, wrong password and a locked account with a wrong password all answer 401 `invalid_credentials`. Only the right password reveals 403 `account_locked` or `account_inactive`. The progressive delay (`core/throttle.py`) is the same for every address. Ten failures lock the account for 15 minutes in the database. |
| Web | Cookie `__Host-rv_session` (`Secure`, `HttpOnly`, `SameSite=Lax`, no `Domain`); 30-minute idle expiry that slides, plus an absolute limit. |
| Mobile | Short access token and rotating refresh token as `Authorization: Bearer`; reusing an old refresh token revokes the session family. |
| Revocation | Sign-out, suspension, password change and reset revoke sessions; the next request is 401 and open streams close at the next round. |
| Password reset | Always 202 with no body, with the work done after the response, so neither the answer nor its timing reveals the account. |
| MFA (step 10.1) | TOTP with one use per time step, secret encrypted with the pepper, ten hashed recovery codes. Required for platform admins, agency admins and commanders. A correct password on an enrolled account returns a one-use challenge. |
| Citizens | Phone and a 6-digit SMS code: HMAC-stored, valid 5 minutes, 5 attempts, 3 sends per phone per 15 minutes. Citizens get their own session on the citizen login. |

Cookie-authenticated writes need an `Origin` equal to `RV_CONSOLE_ORIGIN` and `Sec-Fetch-Site: same-origin`; otherwise 403. Web sign-in needs the same checks (login CSRF). Bearer requests skip it. Every response carries `Cache-Control: no-store` unless the route sets its own.

### Local demo MFA

On an isolated demo API, set `RV_ENVIRONMENT=development`, `RV_TLS_MODE=local` and
`RV_DEV_FIXED_MFA_CODE=111111`. The optional code must contain exactly six ASCII digits.
The API refuses to start with a fixed code outside development or with public TLS.
It warns once at startup without logging the code. Leave the setting unset on real servers.

The demo code works for staff TOTP enrollment confirmation and fresh password-backed
challenges, including repeated challenges within one authenticator interval. Each challenge
still allows one attempt. Authenticator codes, recovery codes, lockouts, rate limits and
citizen SMS verification keep their usual rules. See the [demo overlay](../deploy/backend.md#local-demo-sign-in).

## Rate limits

Each route names one bucket with `dependencies=limited("<bucket>")`. `LimitedRoute` runs the address check before the body is read, and `tests/api/test_rate_limits.py` pins every route to its bucket. Counters are exact GCRA on a monotonic clock, held in memory by one API process (OD-21). Running several processes multiplies every limit. The durable counters are the sign-in lockout and the citizen code limits. Limits count attempts, not successes. The client address is the TCP peer; `X-Forwarded-For` is read only from a peer in `RV_TRUSTED_PROXIES`, and IPv6 is also counted per /64. Over a limit the answer is 429 `rate_limited` with `Retry-After`. Bodies are limited to 1 MiB (413).

| Bucket | Limit |
|---|---|
| floor (every route except SOS) | 600 per minute per IP |
| `auth_login` | 10 per minute per IP; durable lockout per account |
| `auth_token` (invitation accept, reset confirm) | 10 per minute per IP |
| `reset_request` | 5 per hour per IP; one e-mail per address per 2 minutes |
| `read` / `write` | 300 / 60 per minute per account |
| `sos` (reserved, outside the floor) | 120 per minute per IP; 10 per minute per account |
| `sse` | 5 streams per user; 200 per process |
| `heavy_job` | one running; 503 when the queue is full |

The other buckets (refresh, OTP, position, upload, citizen, admin) are in `core/ratelimit.py`, which is the source of truth.

## Logging, audit and privacy

`core/logging.py` writes structlog JSON with `correlation_id`, operation, duration, outcome and IDs only. A redaction processor removes tokens, passwords, MFA proofs, phone numbers, names, exact coordinates, object keys, query strings and pre-signed URLs (X3). `tests/unit/test_logging.py` sends sentinel values through every package and module logger name, including nested modules. `tests/api/test_edge_privacy.py` sends a query sentinel through the real Caddy on success, refusal and missing-path responses. Caddy has no raw access log. Database triggers audit the audited tables with actor and before and after values, and no application role can change the audit log (NFR-SC-05, NFR-SC-06). Worker maintenance expires incident assignments, removes utility replay rows older than 10 minutes, aborts abandoned multipart uploads after ten minutes, and runs `platform.purge_expired_data()` for the owner-approved OD-35 schedule (positions/position events 31 days after incident close, citizen requests and queued media 90 days after close, one-time codes, expired/revoked sessions and idempotency keys after 7 days; `audit_log` retained).

## Tests and evidence

| Layer | Folder | Proves |
|---|---|---|
| Unit | `tests/unit/` | pure logic: cursors, inputs, limits, tokens, logging redaction, problem catalogue |
| Database | `tests/db/` | units of work, RLS per role, migrations, event log, idempotency store, restore drill (real PostGIS 18) |
| API | `tests/api/` | every endpoint through HTTP: status codes, problems, route matrix, idempotency, pagination, limits, query counts, flows |
| Jobs | `tests/jobs/` | relay, leases, kill and restart, upload validation, AI client against the fake service |
| Contract | `tests/contract/` | OpenAPI drift, stable schema names, problem documentation, live response conformance, Schemathesis over every operation (`test_fuzz.py`) |

Every endpoint adds the following tests, at minimum:

- allowed and denied cases in `tests/api/test_route_matrix.py` (B4); that test fails when an operation lacks them;
- an unknown-field test (B2) and the status codes of B13;
- for lists, the pagination edge cases and a query-count test (B3, B9);
- for commands, the event, the replay and the refused transitions.

Tests never use the network (T3). `tests/fixtures/conformance.py` validates every response, success or failure, against the contract. Each safety decision is tested both ways (T2). Examples:

- `UNKNOWN` power counts as energised.
- 29.9 m raises an alert and 30.1 m does not.
- An AI proposal cannot be assigned until a person confirms it.

Review evidence for OWASP ASVS 5 and the API Top 10 (T6) is listed below. It is a local inventory. Formal compliance, deployed infrastructure and external providers are not verified by it.

| Control area | Local evidence | Remaining environment or owner check |
|---|---|---|
| Object and function access (API1, API5) | `tests/api/test_route_matrix.py`, `tests/api/test_authorization.py`, `tests/db/test_permissions.py`, `tests/api/test_citizen_auth.py` | review grants and OD-43 before widening access |
| Property visibility and mass assignment (API3) | separate output models; contact filtering in `tests/api/test_admin.py`; unknown fields and keys in `tests/api/test_query_keys.py`, `tests/contract/test_fuzz.py` | none |
| Authentication and sessions (API2) | `tests/api/test_sign_in.py`, `tests/api/test_mfa.py`, `tests/db/test_sign_in_races.py`, `tests/unit/test_tokens_and_passwords.py` | secret rotation, real message delivery, OD-09 registration |
| Resource use and sensitive flows (API4, API6) | `tests/api/test_rate_limits.py`, `tests/api/test_sos_load.py`, `tests/api/test_list_costs.py`, `tests/api/test_idempotency.py` | repeat load measurements on the deployment host |
| Input, files and outbound calls (API7, API10) | `tests/unit/test_inputs.py`, `tests/jobs/test_validation.py`, `tests/api/test_uploads.py`, `tests/jobs/test_ai.py` | private storage, provider endpoints, network policy |
| Inventory and configuration (API8, API9) | `tests/contract/test_openapi_drift.py`, `tests/contract/test_problem_docs.py`, `tests/contract/test_conformance.py`, `tests/api/test_edge_privacy.py` | compare deployed routes and Caddy with the checked-in versions |
| Data protection and logging | `tests/unit/test_logging.py`, `tests/api/test_edge_privacy.py`, `tests/jobs/test_worker.py` | approve OD-35; backup encryption and replica deletion |

Local performance evidence: `tests/api/test_flow_one.py` reads 20 buildings through Caddy while an ANALYZE job runs and checks the 19th sorted latency under 500 ms and an SOS under one second. That shows responsiveness during model I/O. It does not establish the production CPU budget.

## Definition of done for a backend change

- Gates pass: `make check-static check-api check-db`.
- New endpoint: allowed and denied tests (B4), unknown-field test (B2), query-count test if it lists (B9), status codes from the table (B13), and its OpenAPI change merged first (C1).
- New job: lease, retry and restart tests (B11), deadline tests if it calls a service (B10).
- No new `# noqa`, `type: ignore` or skipped test. If a rule seems wrong, say so in the PR; do not work around it.

## Operator quick reference

Run the [API and worker](../backend/README.md) as separate processes. Apply forward migrations before routing traffic. Keep the owner login outside the services. Use [the Caddy configuration](../deploy/Caddyfile) on the API hostname with a private upstream and a narrowly configured trusted proxy. Monitor readiness, queue age, stream lag and error counts. More than one API replica requires shared rate counters.

### Identity and limits

Use the owner command `uv run rescuevision-admin invite-platform-admin --email EMAIL --name NAME` from a private terminal with RV_ADMIN_DATABASE_URL, RV_SESSION_TOKEN_PEPPER and RV_CONSOLE_ORIGIN. It displays an invitation link once. Keep the link out of logs. Use password reset for an account with a usable password.

Web writes require the configured origin and same-origin fetch metadata. Mobile sessions rotate on refresh. Admins and commanders must enroll an authenticator before operational use. A successful password check on an enrolled account returns a one-use challenge. The authenticated enrollment response and the ten recovery codes require secure handling. Preserve the session pepper across releases because existing encrypted authenticator seeds depend on it.

The [rate table](../backend/src/rescuevision_api/core/ratelimit.py) defines the account and IP limits. The ordinary IP floor is 600 requests per minute. Staff reads permit 300 per minute and writes 60. SOS has reserved capacity with 10 per account and 120 per IP each minute. Respect Retry-After on 429. A full heavy queue responds 503. Citizen SMS limits also use durable counters. Production SMS, email and push providers still need integration. A queued notification does not prove delivery.

### Recovering interrupted work

Keep an Idempotency-Key and the exact request body together. Replay only operations declaring the header in [OpenAPI](../contracts/openapi.json), within seven days, under the same identity. A 409 on a changed or expired command requires reconciliation. SOS never needs a photo. If a photo is already accepted, pass its result_id as media_id. Pending upload URLs can be refreshed by replaying the original create request. Status GET returns the state only.

Reconnect incident streams with Last-Event-ID. Update the saved cursor even across gaps for hidden events. Fetch the authoritative resource after a notification. Layer events announce availability, while human decisions remain separate from model proposals. Worker attempts are fenced by a lease and job ID. Restore database and object storage from the same backup set and check authorization, sample downloads and replay before resuming writes.

### Scope of prototype evidence for Chapter 4

The following tests use Docker PostgreSQL with PostGIS and real application roles. Model responses and external notification providers are simulated. These tests establish integration behavior only. They do not validate model accuracy, provider delivery, target-server performance or deployment recovery objectives.

| Evidence | Reproduction from backend | Boundary |
|---|---|---|
| Imagery upload, review and model outage | `uv run pytest tests/api/test_flow_one.py` | Real Caddy and SeaweedFS, fake inference |
| Hazard warning and rerouting | `uv run pytest tests/api/test_flow_two.py` | An analyst submits the report under current grants |
| Offline field commands | `uv run pytest tests/api/test_flow_three.py` | Replayed twice through Caddy |
| Lease and receipt recovery | `uv run pytest tests/jobs/test_worker.py tests/api/test_restarts.py` | Test-owned process termination |
| Report workflow | `uv run pytest tests/api/test_reports.py tests/api/test_report_lifecycle.py` | Frozen totals, Arabic PDF, review and published sharing |

Focused commands may fail the project-wide coverage threshold even when all selected assertions pass. Use `make check` from the repository root for full evidence. The [decision register](backend-plan/00-owner-decisions.md) remains active. New citizen registration is the highest priority. Current registration, agency, incident, hazard, report and media limitations are listed in [the API catalogue](backend-plan/03-api-catalogue.md). Vision and embedding jobs default off and require independent model approval.

### Prepared map assets

IMG-10 issues a 60-second signed GET for each authorized incident product with a canonical media key. Re-fetch the page to renew access. Use single byte ranges on that URL and verify 206, Content-Range and the expected byte count before decoding. Never forward the signature to another origin or derive sibling URLs. The extended flow-one test checks both prefix and suffix ranges through Caddy and SeaweedFS.

MESH_3D_TILES is a ZIP_STORED archive of at most 4,096 members with a root tileset.json (1 MiB maximum) referencing relative GLBs (64 MiB maximum each). Read the central directory from the tail, resolve only archive members and verify local offsets and checksums. GLBs must embed their buffers and images. Reject external resources, unsupported extensions and unknown formats. ORTHOMOSAIC uses georeferenced TIFF. An arbitrary TIFF need not be tiled or optimized for random reads.

### Frozen PDF geography

RP-01 records coverage_map in stats_snapshot for nonempty building inventories. Each building contributes once at a point on its footprint. An eight-by-eight WGS84 grid with a minimum 0.01 degree step stores only the southwest origin, step and occupied cells with reviewed and total counts. RP-10 renders north up, longitude before latitude. Review counts include confirmed and corrected current assessments only. The map uses the same scope and dates as the table. Empty inventories and earlier snapshots omit this page. The grid is unsuitable for navigation.

### Stationary review hints

Leave RV_STATIONARY_POLICY unset until the detector supplies persistent track IDs within each run and the observation policy has been validated. With vision enabled the worker accepts a JSON object containing duration_s (1–86400), max_gap_s (1–300) and radius_m (positive, at most 1000). A candidate needs at least three distinct observation times with no duplicate timestamps, a sufficient span, no excessive gap and a last sighting within the previous five minutes. Every distance to the final fix plus both location uncertainties must fit the radius. Otherwise movement stays UNKNOWN.

The worker records STATIONARY and track.stationary@1 with only track_id in the same transaction. Fetch CS-05 under current membership, check freshness again and review the imagery. This flag is a prompt to review a possible sighting. Detection review stays pending and case creation remains a separate human decision.

### Bulk ingest queues

The worker registers each batch step attempt and its job in the same transaction
as the outbox entry. A reclaimed job keeps its step until it fails permanently.
Migration 20261219001000 grants the worker insert access to the outbox kind and
payload. An uploader can queue cleanup only for their own active incident batch
and only for keys outside its artifacts. Batch list queries aggregate file and
step counts separately for the requested page to avoid multiplying counts.

Bulk scheduling shares the queue capacity trigger's transaction lock, then
counts queued jobs before allocating at most three slots in total. Raster
publication locks the current batch, step and job together after storage reads.
If an archive upload fails partway through, the worker queues the promoted
members for cleanup before retrying. Retry a failed preflight through the
batch preflight endpoint. Only processing steps can be retried as jobs.
