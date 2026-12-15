# Testing

On Apple Silicon, the Docker migration fixture runs the pinned amd64 dbmate
with `GOMAXPROCS=1` after intermittent exit 139 during concurrent emulated
runs. The setting applies to that command only. The suite still exercises
every earlier release, compares schema dumps and checks each exit status.

"Tested well, without problems" means each behaviour is proved at the lowest level that can prove it, the safety decisions are proved both ways, and the three flows are proved end to end, including when things fail. The rules are T1 to T6 in [DEV_WORKFLOW.md](../DEV_WORKFLOW.md#testing); this file says how the backend meets them.

## Test layers

| Layer | Folder | What it proves | Database |
|---|---|---|---|
| Unit | `tests/unit/` | pure logic: state machines, cost formula, cursor signing, audience matching, input bounds, retry and breaker timing with a fake clock | none |
| Database | `tests/db/` | repositories, RLS per role, triggers, the hazard engine and routing queries, migrations | real PostGIS 18 |
| API | `tests/api/` | each endpoint through HTTP: status codes, problem details, authorization matrix, idempotency, pagination, rate limits, query counts | real PostGIS 18 |
| Events | `tests/api/events/` | event payloads, audience filtering, SSE resume, `since` catch-up | real PostGIS 18 |
| Jobs | `tests/jobs/` | worker tasks, leases, retries, kill and restart, upload validation, AI client against the fake AI service | real PostGIS 18 + SeaweedFS container |
| Flows | `tests/flows/` | the three flows end to end through Caddy, with slow network, constrained CPU and AI down (T5) | full Compose stack |
| Contract | `contracts/` gates | OpenAPI drift, `oasdiff breaking`, event fixtures, AI golden requests, Schemathesis fuzzing | app in test mode |

Tests never use the network (T3): push, SMS and e-mail go to fakes; the AI services are the fake service or a container on the private network.

## Fixtures

- **Database:** one container per test session (testcontainers) from the prebuilt image `rescuevision/postgis-test:18-3.6` with pgRouting and pgvector (roadmap 1.2), built with `build.sh --no-demo`; connections log in as the real application roles, never the owner; the schema, migrations and reference seed built once into a template database; each test gets its own copy. The demo scenario seed (`02_demo_scenario.sql`) is never used by tests (D7); tests build their own data with factories.
- **Actors:** a factory per role and agency type, plus the hostile ones: a user of a non-participating agency, a withdrawn agency, a suspended user, an expired session, a citizen, an anonymous caller.
- **Clock and seeds:** a fixed clock injected through `core/clock.py`; fixed random seeds; UUIDv7 generated from the fixed clock where order matters.
- **Geography:** a small fixture area with buildings, a road graph, a power line and a flood polygon, and a generated 50,000-segment graph for the routing budget.

## Required tests per endpoint

Every endpoint PR adds, at minimum:

1. **Allowed** and **denied** cases in the route matrix (B4): other agency, wrong role, citizen or staff on the wrong channel, suspended user, expired session. The matrix test fails if any OpenAPI operation lacks them.
   As built (step 2.3), `tests/api/test_route_matrix.py`: each `MATRIX` entry says how to call the route as the allowed user (`call`, `ok_status`, `role`), and whether it needs a permission (with a `denied_role` that lacks it) or is incident-scoped. The test runs the allowed call and then the same call as every denied identity: no session, a forged token, an expired session and a suspended user (401) on every route; a role without the permission (403) where one is needed; a user of an agency that has not joined the incident (404) where the route is incident-scoped. The walk over the app's routes resolves included routers (`fastapi.routing.iter_route_contexts`; FastAPI keeps each included router as one lazy entry), and a guard test fails if the walk ever misses an operation the OpenAPI document lists. A test adds a dummy route and checks the matrix catches it. A "citizen token" denial joins the standard list with citizen sign-in (step 6.2).
2. **Unknown field** returns 422 (B2), and each bounded field rejects a value just outside its bound.
3. **Status codes** from the table in B13, including 404 for objects the user may not know exist.
4. **Lists:** pagination with equal sort values, last page, invalid cursor (B3), and a **query-count** test that 1 and 25 rows use the same number of queries, under the budget (start at 6, B9).
5. **Commands:** the event written with the right audience; the idempotency replay and conflict (where the key is required); the state-machine transitions that must be refused (409).
6. **Writes:** the audit row exists for audited tables.

## Safety decisions tested both ways (T2)

| Decision | Below or denied | Above or allowed |
|---|---|---|
| Unknown power state counts as energised | `DE_ENERGIZED` line next to a flood: no alert | `UNKNOWN` and `ENERGIZED`: alert, closures, invalid routes |
| Rule distance | 30.1 m: no alert | 29.9 m: alert |
| Vehicle wading depth | flood deeper than the vehicle: segment excluded | shallower: route uses it |
| Closures reversible only by resolving | observation or PATCH on a closed segment: refused | commander resolves: reopened unless another alert covers it |
| AI result needs a person (A6) | worker output: proposals only; `DETECTED` case cannot be assigned | a person confirms: state moves |
| Stale positions | 5:01 minutes: shown as stale | 4:59: current |
| Session idle time | 30:01 minutes: 401 | 29:59: allowed |
| One-time code | 6th attempt or expired: refused | valid within 5 minutes: accepted once |
| Track freshness | last seen 10:01 minutes ago: flagged "last known position" | 9:59: current |
| Image resolution for person detection | 5.1 cm per pixel: skipped, reason recorded | 4.9 cm per pixel: analysed |
| AI-detected hazard (OD-18) | `SUSPECTED` from AI: no alert, no closure | a person confirms: engine runs |
| Cost estimate disclaimer (NFR-SF-04) | an estimate without low and high range or disclaimer: refused by the model | with both: returned |
| Geodesic distance | two points 29.9 m apart near the incident's latitude, measured as `geography`: inside | the same in degrees would be wrong: a test with planar maths fails |
| Platform admin and operations (OD-27) | platform admin of a non-participating agency resolves an alert or approves a report: 403 | commander of the authoring or participating agency: allowed |
| Mission state | complete a `PLANNED` mission: 409 | `IN_PROGRESS -> COMPLETED`: allowed |
| Citizen request out of area | staff of any agency: invisible | platform admin: visible (OD-04) |

## The three flows (T5)

Each runs through Caddy with the full stack, then again with: the network slowed and dropping (toxiproxy), the CPU limited, and the AI services stopped.

1. **Drone upload to damage map** (roadmap 8.8): session, uploads, analysis, progress events, proposed assessments, confirm and correct. With AI down: job waits, everything else answers.
2. **Flood report to electrified-water alert and re-route** (5.7): report, alert, closures, invalid route, new route, resolve, roads reopen; within 60 seconds (target well under 1).
3. **Offline field report to sync** (7.2): queue while offline, send twice, one effect each, catch up with `since`, "not sent" cleared only after confirmation.

## Reliability tests

- **Kill and restart** (B11): kill the worker during each job type and the API during a command; nothing acknowledged is lost (NFR-RL-02) and nothing is applied twice.
- **Fake-clock** tests for deadlines, retries, the circuit breaker, leases, idle sessions, one-time codes and stale positions.
- **Concurrency:** two transactions appending events; two duplicate idempotent requests; two analysts confirming the same assessment; two alerts closing the same segment.
- **Old offline payloads (C4):** fixtures of commands queued by the previous released app version (and by each `schema_version` still supported) are replayed against the current API; they must be accepted or refused with a clear problem code, never 500.
- **Retention (D6, OD-35):** a clock-advance test runs the retention task and proves each data class is deleted at its period and not before, `min_retained_seq` moves, and deleted objects leave storage.
- **Data and migrations (D3):** every migration runs from empty and from the last release with realistic data; the model-drift test compares SQLAlchemy models with the live schema.
- **Edge headers (B14):** through Caddy: HSTS, CSP, `nosniff`, `Cache-Control: no-store`, no compression and no buffering on the SSE route.
- **Feature flags (X7):** each flag (vision jobs, similar-incident search) is tested on and off, and a test fails when a flag is past its expiry.
- **Utility feed:** bad signature, old timestamp, replay, other operator's asset, unknown power state.
- **Flaky tests:** a test that fails then passes on retry is a failure; SOS, auth, replay and restore tests are never quarantined (T4).

## Performance budgets (measured, not assumed)

| Budget | Source | Test |
|---|---|---|
| p95 reads under 500 ms while one heavy job runs | B13 | load test with a running `ANALYZE` job |
| SOS durably accepted in under 1 s | B13 | same load test |
| Position on the map within 10 s | NFR-PF-02 | SSE timing test |
| Route on 50,000 segments within 5 s | NFR-PF-03 | routing benchmark |
| Alert and notifications within 60 s | NFR-PF-04 | flow 2 timing |
| Job progress at least every 30 s | NFR-PF-05 | fake-clock job test |

Numbers are starting budgets. They are measured on the real server before they are treated as final (DECISIONS.md, last paragraph).

## Gates

| Gate | Runs | Built in |
|---|---|---|
| `make check-static` | Ruff lint and format with the locked `ruff.toml` | exists |
| `make check-api` | `mypy --strict`, `lint-imports`, `pytest` (unit, db, api, events, jobs) with at least 80% branch coverage (T2) | step 1.1 (OD-14) |
| `make check-db` | schema, migrations, seeds, `checks.sql` in a throwaway PostGIS | exists; extended in 1.3 and 1.4 |
| contract gate | OpenAPI drift, `oasdiff breaking` against `contracts/released/openapi.json`, TypeScript client generation under `tsc --strict`; runs inside `check-api` as `tests/contract` (OD-39) | built in step 1.5 |
| `make check-auth` | every OpenAPI operation has allowed and denied cases; the probes `/healthz`, `/readyz` and `/metrics` (outside `/api/v1`, `/metrics` private network only) are an explicit, tested exemption list | step 2.3 (OD-14) |
| flows | the three flows and their failure variants | steps 5.7, 7.2, 8.8 |

Each new gate is proved with a deliberately wrong change that makes it fail before it is trusted ([DEV_WORKFLOW.md](../DEV_WORKFLOW.md#ci)).

### Local performance evidence

Run `uv run pytest tests/api/test_list_costs.py` to compare one-row and 25-row responses for roads, hazard monitoring, imagery, reports, costs, cases and citizen intake. Each request includes authentication and has a budget of six SQL statements. The test counts statements only and retains no parameter values. The earlier domain suites cover administration, teams, incidents, missions, field positions, SOS and the inbox.

Flow 1 holds the inference response while the claimed ANALYZE job is running. It measures 20 incident building reads through Caddy, checks the 19th sorted latency below 500 ms and times a responder SOS below one second. This measures concurrent service responsiveness during model I/O. It does not establish the production CPU budget. Flow 2 times the position stream and hazard notification. The routing benchmark checks a spatial EXPLAIN (ANALYZE, BUFFERS) on the 50,000-edge fixture. Repeat the suite on the deployment host after merge for OD-22.

### Recovery drills

Run `uv run pytest tests/api/test_restarts.py tests/jobs/test_worker.py tests/db/test_restore_drill.py` from the backend. The API and worker drills terminate test-owned child processes. The API drills replay the original analysis submission, hazard report and SOS after process loss, and check that each resulted in one durable record. Database recovery starts a separate disposable PostGIS container, writes an SOS, dumps the source, restarts PostgreSQL and restores into a fresh namespace. It checks event replay, the original receipt and denial to unrelated staff. The snapshot only contains synthetic test data. This does not test production encrypted backups or SeaweedFS restoration.

### API contract and log checks

Run `uv run pytest tests/contract/test_conformance.py tests/unit/test_logging.py` for deterministic positive examples and log checks. Schemathesis generates requests for every method and path in the checked-in OpenAPI file. The test serializes them locally and checks route matching. The database and citizen HTTP fixtures validate every answer during the real API tests: successes against their declared body, failures as the documented `ProblemDetails`. The synthetic incomplete profile must fail schema validation. `uv run pytest tests/contract/test_fuzz.py` runs Schemathesis over the whole contract against the app with real PostGIS: three positive and three negative deterministic requests per operation (193 operations, about six minutes under emulation), as a commander of a live incident for incident routes and as a platform administrator otherwise. No request may cause a server error other than a documented 503, every answer must match the contract, and a negative request may not succeed. Every negative case must be refused, including an undocumented query key, which every route answers with 422 `invalid_input` (`core/query_keys.py`). Random object ids mean most deep paths end in 404, so this complements the per-domain tests and does not exercise every input combination. The authorization matrices independently assert allowed and refused outcomes. The full coverage gate applies to the whole suite.

The logging test enumerates the installed source packages and sends synthetic personal fields through each logger. Run `uv run pytest tests/api/test_edge_privacy.py` to check that the proxy and API omit query values on 200, 401 and 404 responses. Storage and notification adapters need equivalent verification in deployment.
