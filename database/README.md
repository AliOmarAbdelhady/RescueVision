# RescueVision Database

PostgreSQL schema for the RescueVision multi-agency disaster-response platform:
56 tables in 8 domains, built on PostGIS (maps), pgRouting (rescue routes) and
pgvector (similar past cases). Design rationale:
[`docs/superpowers/specs/2026-11-23-rescuevision-database-erd-design.md`](../docs/superpowers/specs/2026-11-23-rescuevision-database-erd-design.md).

## Requirements

| Component  | Version tested |
|------------|----------------|
| PostgreSQL | 18.7 (18.x required: uses native `uuidv7()`) |
| PostGIS    | 3.6.4 |
| pgRouting  | 4.0.2 |
| pgvector   | 0.8.7 |

Ubuntu 26.04 setup (official PostgreSQL apt repository):

```bash
sudo /usr/share/postgresql-common/pgdg/apt.postgresql.org.sh -y
sudo apt update
sudo apt install -y postgresql-18 postgresql-18-postgis-3 postgresql-18-pgvector postgresql-18-pgrouting
sudo -u postgres createuser --superuser "$USER"     # local development only
```

## Build

```bash
./database/build.sh             # schema + security + reference data + demo scenario + self-checks
./database/build.sh --no-demo   # schema + reference data only
DB_NAME=rescuevision_test ./database/build.sh
```

`build.sh` **drops and recreates** the target database (default `rescuevision`).
It uses the standard libpq variables (`PGHOST`, `PGPORT`, `PGUSER`, `PGPASSWORD`).

The builder applies forward migrations after the baseline schema and before
seeding. For an existing database, apply the migration instead of running
`build.sh`. The citizen request migration blocks deletion of an original while
any duplicate refers to it. Resolve the references before deleting the original.

`--no-demo` still runs `tests/checks.sql`: every check that needs no demo rows
runs (including the OD-08 security checks, which create their own data), and the
checks that exercise the demo scenario stop with a notice. The full build runs all
of them.

## Migrations

The files in `schema/` are the frozen baseline; every change after it is a
forward-only [dbmate](https://github.com/amacneil/dbmate) migration in
`migrations/` (rule D1). On a real server they are applied with dbmate, as the
owner:

```bash
export DATABASE_URL="postgres://<owner>@<host>:5432/rescuevision?sslmode=require&options=-c%20lock_timeout%3D2s"
export DBMATE_MIGRATIONS_DIR=database/migrations
export DBMATE_MIGRATIONS_TABLE=dbmate.schema_migrations   # outside `public`
export DBMATE_NO_DUMP_SCHEMA=true
dbmate up
```

`build.sh` applies the same files with `tools/apply_migrations.sh` and records
each in `dbmate.schema_migrations`, so a database it built is upgraded later by
`dbmate up` with only the newer migrations. The backend tests prove the two
paths agree: `dbmate up` twice from the bare baseline, and from every earlier
migration, gives exactly the schema `build.sh` gives (`pg_dump --schema-only`).

Rules for a migration file (checked by `backend/tests/unit/test_migration_files.py`
and `backend/tests/db/test_migrations.py`):

- Name `YYYYMMDDHHMMSS_lower_snake.sql`; first line `-- migrate:up`.
- One `-- migrate:down` line, followed only by a comment: dbmate refuses a file
  without it, and nothing is ever rolled back (fix forward).
- `SET LOCAL lock_timeout` and `SET LOCAL statement_timeout` at the top.
- `-- migrate:up transaction:false` only for `CREATE INDEX CONCURRENTLY`, and then
  the file holds that **one** statement: dbmate sends a file as one query, and
  PostgreSQL wraps a query with several statements in a transaction. Its timeouts
  come from the connection (`options` in `DATABASE_URL`).
- No psql backslash commands (dbmate sends plain SQL).
- Squawk passes (`squawk --pg-version 18 --assume-in-transaction`; for a
  single-statement `transaction:false` file, without the three rules it cannot
  meet: the timeouts and `IF NOT EXISTS`). Migrations
  up to `20261130000000`, written before the gate, are not linted again.
- A new `CHECK` or foreign key on an existing table is added `NOT VALID` and
  validated by the next migration; an index on an existing table is built
  `CONCURRENTLY` in its own file. `checks.sql` fails on an invalid index or a
  constraint left `NOT VALID`.
- New tables for the backend's machinery go in schema `platform` (only the app,
  worker and citizen roles may use it; the read-only role may not). Since
  `20261214000100`, a function the owner creates is executable by nobody until
  its migration grants it to a named role.

## Platform schema

Tables the backend adds for its own machinery (migrations since `20261214000100`).
No application role writes them except as listed; the read-only role sees none.

| Table | Written by | Read by |
|---|---|---|
| `incident_event_counters`, `incident_events` | `platform.append_event()` (API, a user whose agency takes part in the live incident), `append_event_worker()` (worker), and the `citizen_requests` insert trigger | API: incidents its user may see, events whose audience includes that user; worker |
| `outbox` | API inserts fresh rows, for a signed-in active user only | worker (claims, dispatches, deletes) |
| `idempotency_keys` | API (an active user's own keys) and citizen channel (an unblocked citizen's own keys); the answer is written once | the same; worker deletes expired keys |
| `staff_sessions` | sign-in functions only | API: the user's own sessions, never a token hash |
| `user_security`, `user_action_tokens` | sign-in functions only | nobody |
| `incident_scope`, `incident_assignments` | owner rollout / assignment functions | API: own agency roster or own offers; worker expires due rows |
| `hazard_media` | API (reporter of accepted `HAZARD_PHOTO`) | API: users who may see the hazard |
| `utility_operators`, `utility_operator_assets`, `utility_feed_replays` | owner provisioning; `apply_utility_power_states` records replays | worker deletes replays older than 10 minutes |

## Test image for the backend

`test-image/Dockerfile` is PostGIS 18 with pgRouting, pgvector, dbmate and
Squawk (pinned by SHA-256) installed at build time, so backend tests need no
network once it is built. Its tag carries a hash of the Dockerfile, so branches
with different images never overwrite each other. The backend test
session builds it (Docker caches it), starts one container, builds the schema
with `build.sh --no-demo` into a template database, and copies that template for
each test (`backend/tests/fixtures/database.py`).

## Layout

| Path | Contents |
|---|---|
| `schema/00_extensions.sql` | postgis, pgrouting, vector, citext, pgcrypto; `set_updated_at()` trigger |
| `schema/01_types.sql` | all enum types |
| `schema/02_identity_access.sql` | D1: agencies, roles, permissions, users, sessions, devices, teams, members, vehicles |
| `schema/03_incidents_operations.sql` | D2: incidents, incident_agencies, zones, missions, assignments, status history |
| `schema/04_imagery_ai.sql` | D3: capture sessions, images, rasters, model registry, jobs, inference runs |
| `schema/05_citizens_media.sql` | citizens, media files, citizen requests (auto-matched to an incident) |
| `schema/06_buildings_cost.sql` | F1: buildings, damage assessments, cost profiles, cost estimates |
| `schema/07_roads.sql` | F2: pgRouting nodes/edges, road condition observations |
| `schema/08_persons_cases.sql` | F3/F4: tracks, detections, facilities, assistance cases, case events |
| `schema/09_hazards_alerts.sql` | F5: infrastructure, hazards, hazard rules, compound alerts |
| `schema/10_routing.sql` | F2: routes, route segments, alert-closed segments |
| `schema/11_field_reports_audit.sql` | GPS (partitioned), SOS, notifications, reports, embeddings, audit log (partitioned) |
| `schema/12_hazard_engine.sql` | `evaluate_hazard_rules()`, `resolve_compound_alert()` |
| `schema/13_views.sql` | dashboard read models |
| `schema/14_fk_indexes.sql` | supporting indexes for joined / cascading foreign keys |
| `schema/15_security.sql` | app roles, session context, Row-Level Security on all 56 tables, column guards, audit trail |
| `seed/01_reference_data.sql` | roles, permissions, hazard rules, cost profile, model registry |
| `seed/02_demo_scenario.sql` | fictional Downtown Cairo scenario exercising every feature |
| `tests/checks.sql` | self-checks run by `build.sh` |
| `tools/apply_migrations.sh` | applies and records dbmate migrations for `build.sh` and the tests |

## Security model

`15_security.sql` turns on Row-Level Security for **every** table (default
deny) and adds 4 group roles. Applications never connect as the owner.

| Role | Used by | Sees |
|---|---|---|
| `rescuevision_app` | the API, acting for a signed-in agency user | only incidents their agency has **actively joined** (Platform Admin: all); rules per role/permission below |
| `rescuevision_worker` | AI / Celery pipeline | everything (service account, no user context) |
| `rescuevision_citizen` | public citizen app | only that citizen's own profile, requests and uploads |
| `rescuevision_readonly` | analytics / BI | operational data read-only; no credentials, sessions, citizens or audit log |

What the policies enforce (all derived from `users.role_code` →
`role_permissions`, re-checked on every request, so a suspended user is locked
out immediately):

- **Incident isolation:** an agency sees an incident, its buildings, roads,
  cases, alerts, routes, imagery and reports only while its
  `incident_agencies` row is `ACTIVE`. Invited agencies see the incident header
  and answer with `app.respond_to_invitation()`.
- **Who may write:** commanders create/manage their own agency's missions;
  responders update only missions they are assigned to; analysts run analysis
  and review assessments; only `alert.resolve` holders resolve alerts.
- **Column guards:** without the managing permission a user may change only
  safe columns (a responder can set a mission's status, not its target; a user
  can edit their name/phone, not their role or agency).
- **Private data:** notifications, sessions and devices are visible to their
  owner only; draft reports stay inside the authoring agency until approved or
  shared; password hashes are unreadable by every app role (sign-in goes
  through `app.get_login()`); partitions cannot be queried directly.
- **Audit trail:** inserts/updates/deletes on 27 key tables are written to
  `audit_log` with the acting user, by a `SECURITY DEFINER` trigger.

Create the login roles once per server (choose your own passwords):

```sql
CREATE ROLE rescuevision_api      LOGIN PASSWORD '...' IN ROLE rescuevision_app;
CREATE ROLE rescuevision_worker   LOGIN PASSWORD '...' IN ROLE rescuevision_worker;
CREATE ROLE rescuevision_citizen  LOGIN PASSWORD '...' IN ROLE rescuevision_citizen;
CREATE ROLE rescuevision_bi       LOGIN PASSWORD '...' IN ROLE rescuevision_readonly;
GRANT CONNECT ON DATABASE rescuevision TO rescuevision_app, rescuevision_worker, rescuevision_citizen, rescuevision_readonly;
```

Per request the API sets who is acting, inside the request's transaction
(the setting is transaction-local, so pooled connections cannot leak it):

```sql
BEGIN;
SELECT app.set_session_user('<users.id from the JWT>');     -- staff
-- or SELECT app.set_session_citizen('<citizens.id>');      -- citizen app
SELECT * FROM v_open_cases;                                  -- RLS-filtered
COMMIT;
```

Try it in `psql` as the demo paramedic:

```sql
BEGIN;
SELECT app.set_session_user((SELECT id FROM users WHERE email = 'para1@ems.demo'));
SET LOCAL ROLE rescuevision_app;
SELECT count(*) FROM incidents;          -- 1: their agency joined it
SELECT count(*) FROM notifications;      -- only their own
SELECT password_hash FROM users;         -- ERROR: permission denied
ROLLBACK;
```

## Regenerating the ERD

`docs/database/rescuevision-erd.drawio` is generated from the live catalog (not
hand-written). With a built database reachable through the usual libpq variables
(defaults: `localhost:55432`, user `postgres`, database `rescuevision`):

```bash
python3 database/tools/generate_drawio_erd.py
```

The generator reads tables, columns, primary keys, unique columns and foreign
keys from `pg_class` / `pg_attribute` / `pg_constraint` / `pg_index` using
`psql`, then writes a 10-page draw.io file:

1. **Overview**: the 8 domains with their table names and one labelled link per
   pair of related domains (fits one screen; start here).
2. **Pages 2-9**: one per domain, full columns, parents above children; tables
   from other domains appear as grey stubs above the tables that use them.
3. **Full ERD**: all 56 tables grouped in domain clusters.

"Who did it" columns that point at `users` (`created_by`, `approved_by`, ...)
are shown as `FK → users` rows instead of lines, so the real relationships stay
readable. Lines are coloured by the parent table's domain. The generator checks
the XML, the table/FK counts, and that no boxes overlap; a non-zero exit means
generation failed.

## Try the demo

```sql
-- damage + cost totals
SELECT * FROM v_incident_damage_summary;

-- the Electrified Water alert and the roads it closed
SELECT a.title, a.status, count(c.segment_id) AS roads_closed
FROM compound_alerts a LEFT JOIN alert_closed_segments c ON c.alert_id = a.id
GROUP BY a.id;

-- the rescue route that was cut, and who was warned
SELECT status, invalidated_by_alert_id FROM routes;
SELECT u.full_name, n.body FROM notifications n JOIN users u ON u.id = n.user_id;

-- the power company cuts the line: resolve the alert, roads re-open
SELECT resolve_compound_alert(id, NULL, 'Power cut by utility')
FROM compound_alerts WHERE title LIKE 'Electrified Water%';
```
