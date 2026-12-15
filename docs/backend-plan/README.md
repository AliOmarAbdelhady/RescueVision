# Backend implementation plan

How we build the RescueVision backend, step by step, so that every part is tested before the next one starts. This plan applies the rules in [BACKEND.md](../BACKEND.md), [ARCHITECTURE.md](../ARCHITECTURE.md), [DATABASE.md](../DATABASE.md) and [AI.md](../AI.md). It does not replace them: if this plan and a locked document disagree, the locked document wins and the plan is fixed.

Written 14 December 2026 from the graduation report (requirements, use cases UC-01 to UC-20, every diagram in `docs/documentation/chapter5/figures/src/`), the database (`database/`), the area docs, and checked library research.

## Read in this order

| File | What it answers |
|---|---|
| [00-owner-decisions.md](00-owner-decisions.md) | What the owner must decide or change in locked files before (or while) we build. Some steps are blocked until these are answered. |
| [01-roadmap.md](01-roadmap.md) | **The step-by-step plan.** Phases, one pull request per step, what each step delivers, the tests that prove it, and what it depends on. |
| [02-structure-and-core.md](02-structure-and-core.md) | The package layout, how one request flows through the code, and the shared core: settings, database sessions with the RLS identity, errors, logging, pagination, idempotency. |
| [03-api-catalogue.md](03-api-catalogue.md) | Every endpoint, per module: path, permission, use case, request, status codes, idempotency, events, rate-limit bucket. |
| [04-database-migrations.md](04-database-migrations.md) | The database changes the backend needs (new tables, missing columns, defect fixes), each as a forward-only migration with its tests. |
| [05-events-and-live-updates.md](05-events-and-live-updates.md) | The incident event log, the event catalogue, who may receive each event, SSE, and mobile catch-up. |
| [06-jobs-uploads-and-ai.md](06-jobs-uploads-and-ai.md) | The job queue and worker, file uploads to SeaweedFS, and how the backend calls the AI model services. |
| [07-security-and-rate-limits.md](07-security-and-rate-limits.md) | Sign-in, sessions, MFA, citizen one-time codes, authorization in two walls, CSRF, rate limits, upload safety, logging, and the OWASP checklist. |
| [08-testing.md](08-testing.md) | The test layers, fixtures, the authorization matrix, query-count tests, the three end-to-end flows, and the gates. |

## The system in one paragraph

Three clients (web console, Expo field app, citizen channel) call one FastAPI application, `rescuevision_api`, over REST, and receive live changes over Server-Sent Events. The application has ten domain modules that match the database domains. Every request runs in one database transaction that first sets the signed-in user with `app.set_session_user()`, so PostgreSQL row-level security filters every row a second time behind the application's own permission check. Commands that start heavy work write their business rows, a job row and an event in the same transaction; a worker process (same code base) claims the job and calls the CPU-only AI services with an object key, never a file. Files go directly between clients and SeaweedFS through short-lived signed links.

## Facts the plan is built on

- **Database: built and tested** (56 tables, RLS, hazard engine, self-checks). It still has 6 known defects, some weak RLS policies the backend would hit (OD-01 to OD-12, OD-30 to OD-37), and lacks the tables for the event log, outbox, idempotency keys, sign-in, citizen sign-in, uploads and job leases ([04](04-database-migrations.md), 18 migrations).
- **Backend: steps 1.1 and 1.2 built.** `backend/` has the scaffold (settings, logging, errors, pure ASGI middleware, `/healthz` and `/readyz`, the ten domain packages with their layers for the locked `.importlinter`) and the test harness: a real PostGIS 18 per test session, a fresh database per test, the real login roles, factories and a fixed clock.
- **Gates:** `make check-api` runs mypy, import-linter and pytest from `backend/`, and `make check-auth` runs the route matrix (OD-14, done). CI's python job runs the same gates.
- **Library versions** in this plan were checked on 14 December 2026. Pin the exact versions in `uv.lock` when the step that needs them starts, and re-check that they are still current then.

## Shape of the build

| Phase | Builds |
|---|---|
| 0 | Owner wires the gates and answers the first decisions |
| 1 | Skeleton, real-PostGIS test harness, migrations tooling, platform tables, contract gate |
| 2 | Core: RLS identity, sign-in, authorization matrix, bounds, idempotency, rate limits, live events |
| 3 | Agencies, users, teams, incidents, missions, positions, SOS |
| 4 | Worker and outbox, push/SMS/e-mail, safe uploads |
| 5 | Flow 2: hazards, alerts, roads, routing |
| 6 | Persons, citizen sign-in and requests, assistance cases |
| 7 | Flow 3: offline field work |
| 8 | Flow 1: imagery, AI client and jobs, buildings, costs, layers |
| 9 | Reports |
| 10 | MFA, performance, failure drills, security review |

## How to use this plan

1. Take the next unchecked step in [01-roadmap.md](01-roadmap.md). Each step is one pull request into `dev` of about 400 changed lines.
2. Before coding, read the files the step names and write the short plan that [AGENTS.md](../../AGENTS.md) asks for.
3. A step is done only when its tests pass, `make check` passes (or the unrun gates are named), and the PR template is filled in.
4. When a step changes what a document says, update the document in the same PR. When the whole plan is built, delete this folder: the outcome lives in `BACKEND.md` and the code, and Git keeps the history ([DEV_WORKFLOW.md](../DEV_WORKFLOW.md#docs-stay-small-and-current)).
