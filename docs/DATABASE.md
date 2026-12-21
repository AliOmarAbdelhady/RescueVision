# Database

PostgreSQL 18 with PostGIS 3.6, pgRouting and pgvector. 56 tables in ten domains, row-level security on protected tables, a PL/pgSQL hazard engine. The schema is the best-tested part of the project; protect it. Details of every table: [database/README.md](../database/README.md).

## What lives where

| Path | Purpose |
|---|---|
| `database/schema/00-15_*.sql` | The frozen baseline. Do not edit applied files; add a migration instead. |
| `database/schema/15_security.sql` | Roles and RLS policies. **Locked**: only the owner changes the security model. |
| `database/migrations/` | New forward-only dbmate migrations (`YYYYMMDDHHMMSS_name.sql`). |
| `database/seed/` | `01` reference data (always); `02` fictional demo scenario (demo profile only). |
| `database/tests/checks.sql` | Self-checks run by `build.sh` and `make check-db`. |

Roles: `rescuevision_app` (API, RLS applies), `rescuevision_worker` (jobs), `rescuevision_citizen` (citizen channel), `rescuevision_readonly` (reports and analysis). Migrations run with a separate owner credential.

## Rules

| ID | Rule | Gate |
|---|---|---|
| D1 | Migrations are forward-only and safe to run while the old code is live: expand, backfill, then contract in a later release. Set `lock_timeout` and `statement_timeout`. Never run `build.sh` (it drops the database) against anything but a throwaway database. | Squawk on changed migrations; dbmate up twice from empty and from the last release |
| D2 | Every new table that holds incident, person, location or media data has RLS enabled and policies for each role, tested by logging in as each real role (allowed and denied, active and revoked membership). Check `relrowsecurity`, direct partition access and `SECURITY DEFINER` functions' `search_path`. | Role-matrix tests in `checks.sql` style |
| D3 | Constraints live in the database: `NOT NULL`, foreign keys, unique business keys (including idempotency keys), `CHECK` ranges, geometry type and SRID. Data written directly in SQL must be rejected the same way as through the API. | Direct-insert tests |
| D4 | Index every foreign key and every column used to filter or join at scale; use GiST for geometry and index-aware predicates (`ST_DWithin` on `geography` or a projected SRID, distances in metres). Check `EXPLAIN (ANALYZE, BUFFERS)` on realistic data for new queries. | FK-index check in `checks.sql`; plan review |
| D5 | Protected changes are audited (actor, action, object, time, result). Application roles cannot update or delete audit history. Audit rows never store secrets. | Audit tests |
| D6 | Each data class (GPS tracks, media, events, audit, backups) has an owner-approved retention period; expired data is deleted from the database, object storage and derived copies. | Clock-advance tests |
| D7 | Reference data, the fictional demo scenario and per-test fixtures stay separate. Release builds contain no demo incidents. | Bootstrap twice; release check |

Naming: tables plural `snake_case`; primary keys `id uuid` (UUIDv7, so offline clients can create IDs); timestamps `timestamptz` named `*_at`; enums in `01_types.sql`.

## Known defects (resolved by forward migrations)

All six defects found in the architecture review have been resolved by forward migrations and verified in `checks.sql`:

1. Responder flood reports evaluate hazards via `app.evaluate_hazards_for` (OD-01, `20261219000400`).
2. Overlapping road closures are handled safely by MIG-11.
3. Unbacked models are no longer marked active (MIG-10).
4. `person_detections` has review columns and policies (MIG-08 + OD-07, `20261219000400`).
5. `view_presets`, outbox, event log, idempotency keys, job leases, incident assignments, utility feed tables, and OD-35 retention (`platform.purge_expired_data`, `20261219000700`) are installed in schema `platform`.
6. Actor foreign-key indexes added in MIG-13.

## Gate

`make check-db` builds the schema and seeds in a throwaway PostGIS 18 container (with pgRouting and pgvector) and runs `checks.sql`. `checks.sql` expects exactly 56 tables in `public`; dbmate's table lives in schema `dbmate` and the backend's machinery tables in schema `platform`. How migrations are written and applied: [database/README.md](../database/README.md#migrations).

### Bulk ingest rollout

Apply the worker columns and step-to-job ledger in 20261219000900. The five
following migrations each create one concurrent index outside a transaction.
20261219000906 validates the three new foreign keys after the initial locks
have been released. Apply 20261219001000 and 20261219001100 before starting
the new worker and API. The latter permits the batch owner to refresh a
storage-confirmed part only for the current upload generation in an active
incident.
