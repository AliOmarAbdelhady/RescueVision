# RescueVision backend

The FastAPI app and worker, package `rescuevision_api`. Rules: [docs/BACKEND.md](../docs/BACKEND.md). Build plan: [docs/backend-plan](../docs/backend-plan/README.md).

## Run the gates

```
make check-static check-api check-auth    # from the repository root
```

`check-api` runs, from this folder: `uv sync --locked`, `mypy --strict src tests`, `lint-imports` with the locked `.importlinter`, and `pytest` with at least 80% branch coverage. `check-auth` runs only the route authorization matrix (tests marked `authz`).

Tests that take the `database` fixture run against a real PostGIS 18 in Docker (`tests/db/`), so `check-api` needs a running Docker daemon. The first run builds `database/test-image` (this needs the network once). The image is amd64 only: on Apple silicon use colima or Docker Desktop with amd64 emulation; the session then takes about 30 seconds. If the database cannot start, those tests fail with the reason; they are never skipped.

## The API contract (rule C1)

`contracts/openapi.json` is generated from the code and committed. After changing a route or a model:

```
uv run rescuevision-openapi ../contracts/openapi.json
```

`tests/contract` (part of `check-api`) fails when the committed file differs from the code, when `oasdiff` finds a breaking change against `contracts/released/openapi.json` (C4), or when the TypeScript client does not generate and compile. Those tools run in the `contracts/tools` image, built on the first run (this needs the network once). See [contracts/README.md](../contracts/README.md).

## Run the API locally

```
cp .env.example .env          # then replace every placeholder; the API refuses to start otherwise
set -a; . ./.env; set +a
uv run rescuevision-api
```

`GET /healthz` answers when the process is alive; `GET /readyz` answers 200 only when the database and object storage both respond, and 503 otherwise.

## Layout

See [02-structure-and-core.md](../docs/backend-plan/02-structure-and-core.md). Only `core/` (settings, logging, errors, middleware, database engines, storage client, health probes) has code so far; the ten domain packages, `events/` and `jobs/` are filled by later steps of the [roadmap](../docs/backend-plan/01-roadmap.md).
