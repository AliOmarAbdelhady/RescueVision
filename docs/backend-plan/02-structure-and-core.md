# Structure and core

How the code is organised and how one request moves through it. Everything here is built in phases 1 and 2 of the [roadmap](01-roadmap.md); every later endpoint reuses it.

## Package layout

```
backend/
  pyproject.toml            uv project, Python 3.12, tool settings (mypy strict, pytest)
  uv.lock                   hashes for every dependency (X5)
  src/rescuevision_api/
    main.py                 create_app(settings) for the api; no logic
    core/                   shared plumbing; imports no domain (locked .importlinter)
      settings.py           typed settings, refuses to start without secrets (X4)
      db.py                 engines per database role, refuses privileged logins, time limits
      uow.py                units of work, the RLS identity and the identity guard
      models.py             declarative Base that refuses lazy relationships (B9)
      auth.py               Principal, session token check, require(), CSRF check
      errors.py             typed errors and the RFC 9457 handler (X2)
      logging.py            structlog JSON, correlation IDs, redaction (X3)
      pagination.py         keyset cursors, signed and opaque (B3)
      inputs.py             bounded base models and geometry types (B2)
      idempotency.py        Idempotency-Key handling (B5)
      ratelimit.py          buckets with the `limits` library (async in-memory storage), keys, 429 and 503 (B6)
      storage.py            S3 clients for SeaweedFS, pre-signed URLs (B7)
      clock.py              injectable clock for tests
    identity/ incidents/ imagery/ citizens/ buildings/
    roads/ cases/ hazards/ routing/ reports/
      router.py             HTTP only: parse, call one service function, return the model
      service.py            business rules and the transaction; the only module others import
      repository.py         SQLAlchemy queries, parameterised; no commits
      schemas.py            Pydantic request and response models
      models.py             SQLAlchemy table mappings for this domain (lazy="raise")
    events/                 event log append, SSE endpoint, catch-up, NOTIFY listener
    jobs/                   worker entry point (worker.py), tasks, outbox relay, AI client, upload validation
  tests/
    unit/  api/  db/  jobs/  flows/  fixtures/
```

`models.py` is part of the repository layer: only `repository.py` imports it. Domains use each other only through `service.py` (the locked `.importlinter` enforces this for router and repository modules). `events/` and `jobs/` are plumbing: domain services call `events.append(...)`; `jobs/` calls domain services. Neither `events/` nor `core/` imports a domain.

**Which domain owns what** (from [OD-23](00-owner-decisions.md#c-behaviour-where-sources-disagree)):

| Domain | Tables (database/schema) |
|---|---|
| identity | agencies, roles, permissions, role_permissions, users, user_sessions, user_devices, teams, team_members, vehicles; reads audit_log; view presets |
| incidents | incidents, incident_agencies, zones, missions, mission_assignments, mission_status_history, responder_positions, responder_last_positions, sos_alerts, notifications |
| imagery | capture_sessions, images, raster_products, ai_models, processing_jobs, inference_runs |
| citizens | citizens, citizen_requests, media_files, citizen_request_media |
| buildings | buildings, building_assessments, cost_profiles, cost_profile_unit_rates, cost_profile_repair_ratios, cost_estimates |
| roads | road_nodes, road_segments, road_condition_observations |
| cases | person_tracks, person_detections, facilities, assistance_cases, case_events |
| hazards | infrastructure_assets, hazards, hazard_rules, compound_alerts, compound_alert_sources |
| routing | routes, route_segments, alert_closed_segments (read) |
| reports | reports, report_shares, image_embeddings |

SQL is the only schema source (DEC-11). SQLAlchemy models map existing tables; they never create or migrate them. A test compares each model's columns with the live database so a drift fails fast.

## How one request flows

```
client ──HTTPS──> Caddy ──> pure ASGI middleware: correlation id, body size, trusted client IP, CSRF (cookie writes)
                              │
                         router: parse and bound the input (Pydantic, extra="forbid")
                              │   Depends: current_principal (session token -> Principal)
                              │            require("permission"), rate-limit bucket, Idempotency-Key
                              │
                         service: open ONE unit of work as this principal
                              │   1. BEGIN
                              │   2. SELECT app.set_session_user(:user_id)      (RLS identity, transaction-local)
                              │   3. object checks (incident membership, own mission, state machine)
                              │   4. repository calls (RLS filters every row again)
                              │   5. events.append(...) and, if needed, processing_jobs + outbox rows
                              │   6. idempotency record with the response
                              │   7. COMMIT  (all or nothing)
                              │
                         router: return the response model (201, 202 with status URL, 200)
                              │
                         errors raised anywhere -> one handler -> problem details, logged once
```

The service owns the transaction (B1), so the commit happens before the response is sent. Routers never open sessions; repositories never commit.

## Database session and RLS identity

- **Three engines**, each with its own login role that is a member of one group role from `15_security.sql`: `rv_api` (in `rescuevision_app`), `rv_citizen_api` (in `rescuevision_citizen`), `rv_worker` (in `rescuevision_worker`). No application login has `BYPASSRLS` or owns tables (B8). Migrations run with a separate owner credential. Since step 1.2 every new connection runs a check (`core/db.py`) and is refused if the login, or the role it starts as, is or inherits from a superuser or `BYPASSRLS` role, or owns any table in any non-system schema. Readiness pings the staff and the citizen login.
- **Unit of work** (built in step 2.1, `core/uow.py`). `app.state.db` is a `Database`; a service opens exactly one unit per request:

```python
async with request.app.state.db.as_user(principal.user_id) as session:   # or as_citizen(...)
    ...  # repository calls; commit on normal exit, rollback on any exception
```

  `as_user` and `as_citizen` open a transaction, run the constant statement `SELECT app.set_session_user($1)` (or `app.set_session_citizen`), and only then record `Identity(kind, subject)` under `conn.info["rv_identity"]`. The subject must be a `UUID`. `pre_identity()` opens a unit with no identity for the sign-in calls; `as_worker()` opens one on the worker login. Sessions use `expire_on_commit=False` and `autoflush=False`.
- `set_config(..., true)` inside `app.set_session_user` is transaction-local, so a pooled connection cannot carry one user's identity into the next request. The API forgets the identity at the same moment: listeners on the engine's `commit` and `rollback` events drop `rv_identity` (skipping a connection already invalidated, so a cancellation or a dropped connection surfaces as itself), and pool `checkin`, `invalidate` and `soft_invalidate` listeners drop it again as a safety net.
- **Identity guard.** A `before_cursor_execute` listener on the app and citizen engines reads `conn.info["rv_identity"]` (the connection's own info dictionary; `session.info` is not visible there). With no identity, a statement runs only if it is one whole allowlisted call for that engine, `SELECT [* FROM] schema.function($1, $2::type, CAST($3 AS type)) [AS alias]` with nothing but bind parameters, not a batch (`executemany`), and with no comment, or the readiness probe `SELECT 1`; anything else raises `IdentityNotSetError`. The staff allowlist is `app.get_login` and the sign-in functions `platform.login_state`, `record_login_result`, `create_session`, `resolve_session`, `rotate_session`, `accept_invitation`, `reset_password`, `write_security_audit`, `issue_action_token`; the citizen allowlist is empty until citizen sign-in (`register_citizen` and the one-time-code functions, step 6.2); `apply_utility_power_states` joins in step 5.3 (OD-37). The identity setters are on neither list: only `Database._unit` may call one, once, under a private marker. With an identity set, a unit runs data statements only: the statement must start with `SELECT`, `INSERT`, `UPDATE`, `DELETE`, `WITH`, `VALUES`, `SHOW` or a savepoint command (for `begin_nested`), so DDL (`CREATE TEMP TABLE`, `CREATE FUNCTION pg_temp.*`, `ALTER ROLE CURRENT_USER SET`), cursors (`DECLARE ... WITH HOLD`, `FETCH`), `GRANT`, `SET`, `RESET`, `PREPARE`, `DO`, `COPY`, `EXPLAIN` and transaction control are all refused as a class. It may not call the setters or `set_config` under any spelling (quotes are ignored), functions that run SQL handed to them as text (`query_to_xml*`, `cursor_to_xml*`, `ts_stat`, `ts_rewrite`, every `pgr_*`), session-level advisory locks (`pg_advisory_lock*`, `pg_try_advisory_lock*`, `pg_advisory_unlock*`; the transaction-level `pg_advisory_xact_lock` stays allowed), large objects or `dblink`; the only `INTO` it may contain is `INSERT INTO` (`SELECT ... INTO pg_temp.x` creates a table without any TEMP keyword); and it may not contain a comment or a Unicode-escaped identifier (`U&"..."`) that could hide any of these. Function names count only when followed by `(`, as whole words, so columns and aliases like `asset_config` or `lo_estimate` and PostGIS operators after an alias (`u&&$1`) pass. The guard catches mistakes in our own SQL: values are always bound parameters, so a request cannot write SQL, and RLS remains the database wall. So a session setting can never outlive its transaction on a pooled connection. Pre-identity calls must be written with `text("SELECT * FROM schema.fn(:a, :b)")`: SQLAlchemy Core `func.*` with typed casts or `table_valued()` renders shapes the guard does not recognise. Code never reaches for the raw driver connection (`get_raw_connection()`), which no listener can watch. This is the API side of OD-08.
- **Session resolution runs first, on its own.** `platform.resolve_session` takes the user's session lock to slide the idle window, so the API calls it in its own short pre-identity transaction and commits before opening the request's unit. The lock is then never held across business work (MIG-04).
- **Lazy loading is refused.** `core/models.Base` installs an `after_configured` listener that raises `LazyRelationshipError` for any relationship not declared `lazy="raise"`, so a model that could issue an N+1 query fails at start-up and in tests instead of reaching production (B9). Relationships load explicitly with `selectinload` or `joinedload` where they are needed.
- **Time limits.** Every connection starts with `statement_timeout` (`RV_DB_STATEMENT_TIMEOUT_MS`, 15 s; the worker login uses `RV_DB_WORKER_STATEMENT_TIMEOUT_MS`, 5 minutes) and `idle_in_transaction_session_timeout` (`RV_DB_IDLE_IN_TRANSACTION_TIMEOUT_MS`, 1 minute), and `application_name=rescuevision-api`, so one slow query or a forgotten transaction cannot hold locks or pool slots for long.
- **Never share a session between tasks** (B8). Background work started by a request goes through the job queue, never `asyncio.create_task` with the request's session.
- **asyncpg and prepared statements:** connect directly to PostgreSQL (no PgBouncer). If a pooler is ever added, set `prepared_statement_cache_size=0` in the SQLAlchemy URL and `statement_cache_size=0` in asyncpg's connect arguments (both are needed).
- **Geometry:** GeoAlchemy2 types; all inputs and outputs in WGS 84 (SRID 4326) as GeoJSON; distances in metres using `geography` casts or the existing views (IR-CM-04).

## Principal and authorization (first wall)

`current_principal` (`core/auth.py`, step 2.2) reads the session token (cookie `__Host-rv_session` for the web, `Authorization: Bearer` for the app; each works only for its own kind of session), resolves it through `platform.resolve_session(session_id, token_hash)` in its own short transaction (a narrow `SECURITY DEFINER` function, MIG-04), and loads the user's agency, role, status and permissions once. Suspended, invited or deleted users and expired, idle or revoked sessions get 401. Operational actions also need the user's agency to participate in the incident, even for the platform admin (OD-27).

```python
@router.post("/incidents/{incident_id}/alerts/{alert_id}/resolve", response_model=AlertOut)
async def resolve_alert(incident_id: UUID, alert_id: UUID, body: ResolveAlertIn,
                        user: Principal = Depends(require("alert.resolve"))) -> AlertOut:
    return await hazards_service.resolve_alert(user, incident_id, alert_id, body)
```

The service then checks the object: the incident is one the user's agency has actively joined (404 if not, so existence does not leak), the alert belongs to that incident, and the transition is allowed by the state machine (409 if not). RLS is the second wall and is never the only one (B4).

As built (step 2.3): `require(permission)` (`core/auth.py`) gives the route the `Principal` or answers 403 `permission_denied`; the role's permissions are read on every request, so a role change applies at once. `permission` is a `Permission` literal of the 27 seeded codes (a test keeps it equal to the `permissions` table), so a misspelt permission fails type checking and app start-up instead of locking everyone out. Every check runs in the user's own unit of work; any other session raises `IdentityNotSetError`. The object checks live in `core/access.py` and run inside the service's own unit of work, in the same transaction as the change:

| Check | Passes when | Otherwise |
|---|---|---|
| `incident_member(session, user, incident_id)` | the user's agency has actively joined the incident, or it is a historical reference incident (read-only), or the user is the platform admin | 404 `incident_not_found` (an invited or withdrawn agency is treated like one never asked; an unknown id answers the same) |
| `participating_agency(...)` | the user's agency actively takes part and the incident is not historical; the platform admin has no agency, so never (OD-27) | 404 `incident_not_found` if the user may not see it; 403 `incident_read_only` if they may see it but not act (a historical incident, or the platform admin), since its existence is no secret to them |
| `own_mission(..., mission_id)` | as above, and the mission is in this incident and assigned to the user directly or through a team they have not left, by an assignment neither released nor declined | 404 `mission_not_found` |
| `authoring_agency(user, owning_agency_id)` | the object belongs to the user's agency | 403 `not_authoring_agency` |

Each returns an `IncidentScope` (status, historical flag, the agency's participation, and whether the database sees the user as platform admin) so the service can apply its state machine without a second read. The agency and the admin flag are read in one statement, so a role change committing during the request is never seen half from the database and half from the principal loaded earlier. A check that races a withdrawal cannot write into the incident: RLS checks membership again on the write itself. Two rules are not yet repeated by RLS (OD-43): writes into historical incidents, and declined assignments (`app.my_mission_ids()` still counts them); until the owner changes the policies these checks are the only wall, and `tests/api/test_authorization.py` proves they hold.

## Middleware

Only pure ASGI middleware (a class with `async def __call__(scope, receive, send)`). Never `BaseHTTPMiddleware` or `@app.middleware("http")`: they wrap the response body and break SSE streaming and cancellation. The body-size limit counts bytes as they arrive and answers 413 without reading the rest.

## Errors

One error type tree in `core/errors.py` (built in step 1.1): `NotFoundError`, `ForbiddenError`, `ConflictError`, `InvalidInputError`, `UnauthenticatedError`, `PayloadTooLargeError`, `RateLimitedError`, `UnavailableError` (Ruff's N818 requires the `Error` suffix), each with a stable `code` (snake_case) and a message key the client translates. The single handler turns them into `application/problem+json` with `type`, `title`, `status`, `code`, `correlation_id` and, for 422, field errors. Known database errors are translated in the repository with `raise ... from err`: unique violation -> 409, check violation -> 422, RLS violation (`42501`) -> 404 or 403. Anything else is logged once with its stack and returned as a generic 500 without details (X1, X2).

## Pagination, filters and bounds

- Keyset pagination on `(sort column, id)` with UUIDv7 IDs as the tie-breaker; fetch `limit + 1` to know whether there is a next page.
- The cursor is base64url of `{v, op, sort value, id}` with an HMAC signature; a cursor from another endpoint or a changed filter is rejected with 422.
- Every paginated query has a matching composite index (D4); the query-count test checks 1 and 25 rows use the same number of queries (B9).
- Filters and sorts come from an allowlist per endpoint. Map layers take a bounding box limited to the incident area and a maximum size (for example 25 km², NFR-PF-01).

As built (step 2.4):

- **Inputs** (`core/inputs.py`). Every request body and query model derives from `StrictInput`: unknown fields are 422, models are frozen, and no string, even inside a list or a dict, may hold a C0 or C1 control character. Bounded field types are shared: `Name` (1 to 120, trimmed), `ShortText` (200), `LongText` (4000; the only type that allows line breaks and tabs, CRLF becomes LF), `Code`, `Latitude`, `Longitude`, `Count`, `Percent`, `Meters` (numbers refuse `true`/`false` and turn -0.0 into 0), `Point`, and `BBox` (ordered corners, each side between 1 m and 25 km and at most 1 degree, area at most `MAX_BBOX_AREA_KM2` = 25, never across the antimeridian; `BBoxParam` reads `?bbox=minLon,minLat,maxLon,maxLat` with plain ASCII decimals). The text types check themselves wherever they are used, also as a query or path parameter, in this order: the raw value may not hold a character that hides or disguises text in the bilingual console (every Unicode format character except RLM, LRM, ALM, ZWJ and ZWNJ, so bidirectional overrides, zero-width characters, invisible operators and tag characters are all refused; line and paragraph separators; the combining grapheme joiner and other invisible fillers), checked before trimming so a leading one is refused, not silently removed; then the value is trimmed and normalised to NFC; then the normalised text must fit the type's length (NFC can make text up to three times longer, so the raw value only has a cap of four times the length) and show at least one visible character, with at most four combining marks (Mn, Mc or Me) in a row. Harakat and shadda are allowed.
- **Lists** (`core/pagination.py`). A list endpoint takes one query model that extends `PageQuery` (`cursor`, `limit` 1 to 100, default 25) with its own `Literal` filters and `sort`, so anything else is 422. It maps each allowed sort to a `Keyset` of two table columns declared `nullable=False` (the sort column and the id; a nullable column is refused, since row comparison would drop its NULL rows), applies it with `Keyset.apply(statement, position(query, scope, codec), query.limit)`, and returns `page_of(...)`, a `Page[T]` of `items` and `next_cursor` (`null` on the last page). The cursor's values are bound with the columns' own types, so enum sorts work. The scope is `query.scope(operation, actor=user_id, path={...})`: the caller, the operation, its path parameters and the canonical JSON of the filters and sort, without the cursor and limit; a cursor still works with another page size, but not for another caller, endpoint, incident, filter or sort. `CursorCodec` signs with `RV_CURSOR_SIGNING_KEY` (HMAC-SHA-256, at least 32 bytes); the payload carries a type tag for the sort value, so a string never decodes as a date, and decoding accepts only the canonical base64url spelling, a version that is the integer 1, finite numbers and timezone-aware times. Any other cursor is 422 `invalid_cursor`. The cursor is signed, not encrypted, and shows the sort value of a row the caller has seen, so no list sorts on personal data (names of people, phone numbers, exact locations). Cursors are at most 2048 characters, which fits a 200-character sort text in any script. `tests/api/test_lists.py` is the reference for a list endpoint and its tests.
- **Problem catalogue** (`core/problems.py`). Every `code` the API can send is listed with its statuses and meaning and published as `contracts/problems.json` (`uv run rescuevision-problems ../contracts/problems.json`). A unit test scans the source for codes (resolving import aliases and `module.NAME` through each file's own imports), fails if one is missing from the catalogue or one in the catalogue is never raised, fails if the committed file is stale, and allows a code it cannot read only at the exact call expressions listed in `DYNAMIC_SITES`. At run time `problem_body` logs `uncatalogued_problem` for any code or status the catalogue does not list, and every test fails if that line is logged.

## Idempotency

Retryable commands (SOS, field reports, case and mission updates, uploads, citizen requests, and anything the phone queues offline) take an `Idempotency-Key` header of 1 to 128 characters. The key is stored in `platform.idempotency_keys` bound to the actor, the operation and the SHA-256 of the canonical parsed body, inside the same transaction as the effect. Full rules and tests: roadmap step 2.5; table: MIG-03.

As built (step 2.5, `core/idempotency.py`). A retryable route takes `key: Annotated[str, Depends(idempotency_key)]` (missing: 422 `idempotency_key_required`; not 1 to 128 printable ASCII characters: 422 `idempotency_key_invalid`) and its service wraps the effect in its own unit of work:

```python
async with services.db.as_user(principal.user_id) as session:
    answer = await run_once(session, claim("case.update", key, path={"case_id": case_id}, body=body), effect)
return answer.response()   # same status and body; a replay adds Idempotent-Replayed: true
```

`claim` hashes the operation's path parameters and the fields the client sent (`exclude_unset`, so leaving a field out and sending it as null are different requests) exactly as validated, so spacing and key order do not matter but a retry always means what the first request meant (the bounded text types are already NFC; two spellings of an unchecked field are two requests, and the second gets 409 `idempotency_key_reused`). `run_once` takes a transaction-level advisory lock on (actor, operation, key) without waiting (the lock id is a SHA-256 of the JSON-joined parts: distinct tuples have distinct inputs, and a 64-bit collision only makes one request wait, because the table's unique key still decides ownership), so a duplicate of a request that is still running gets 409 `idempotency_request_in_progress` with `Retry-After: 1` at once and holds no connection. Then, inside a savepoint, it inserts the key, or finds the committed one and replays its answer (409 `idempotency_key_reused` if the path or body differ; 409 `idempotency_key_expired` while a key older than 7 days still exists). The effect's answer is written to the row in the same savepoint, so an error rolls back the key with the effect even if the caller catches it, and the retry runs again. The actor is the unit's RLS identity (a unit without one is refused); the table's policies bind each key to that actor, so a user suspended or a citizen blocked during the request no longer sees its key: claiming it, writing the answer or reading it back is then 401, and the effect is rolled back with the key. Two keys in one request are 422 `idempotency_key_invalid`. The answer must be a `StorableAnswer`: its field names (aliases and nested models included) are checked once, when the class is defined, and keys of free-form maps on every answer, so a name that holds a token, password, one-time code, API key, signature or URL is a programming error (500, nothing stored); names that only describe a secret (`password_changed_at`, `token_type`) pass. Only a 2xx answer with a body is stored (not 204, 205 or JSON null; everything the client needs, such as the new id, is in the body, and no other header is replayed). The answer is serialised once and read back from the row, so the first caller and every replay get the same JSON; one over 64 KiB as PostgreSQL prints jsonb is refused by the table and reported as a programming error. A command that hands out a short-lived URL (an upload intent) stores the intent and mints the URL after `run_once`. Retention deletes keys after 7 days (step 10.4); after that the same key is new again and runs the command again, so deduplication covers 7 days, not forever, and the mobile queue must not resend a command older than that (step 7.1).

## Configuration and secrets

`pydantic-settings` reads environment variables and mounted secret files (SOPS + age in deployment, DEC-17). Required secrets: database DSNs per role, session token pepper, cursor signing key, one-time-code pepper, S3 keys, push and SMS credentials (or "fake" in development). The app refuses to start if any is missing or still a placeholder (X4). Feature flags (for example similar-incident search) have a default, an owner and an expiry (X7).

## Logging

`structlog` JSON lines with `correlation_id`, `operation`, `duration_ms`, `outcome`, `user_id` (an ID only), `incident_id`, `job_id`. A redaction processor removes tokens, passwords, phone numbers, names, exact coordinates and media URLs (X3). A sentinel test sends known values through every module and fails if any reaches the log.
