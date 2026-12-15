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
