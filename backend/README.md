# RescueVision backend

The FastAPI app and worker, package `rescuevision_api`. Rules: [docs/BACKEND.md](../docs/BACKEND.md). Build plan: [docs/backend-plan](../docs/backend-plan/README.md).

## Run the gates

```
make check-static check-api check-auth    # from the repository root
```

`check-api` runs, from this folder: `uv sync --locked`, `mypy --strict src tests`, `lint-imports` with the locked `.importlinter`, and `pytest` with at least 80% branch coverage. `check-auth` runs only the route authorization matrix (tests marked `authz`).

## Run the API locally

```
cp .env.example .env          # then replace every placeholder; the API refuses to start otherwise
set -a; . ./.env; set +a
uv run rescuevision-api
```

`GET /healthz` answers when the process is alive; `GET /readyz` answers 200 only when the database and object storage both respond, and 503 otherwise.

## Layout

See [02-structure-and-core.md](../docs/backend-plan/02-structure-and-core.md). Only `core/` (settings, logging, errors, middleware, database engines, storage client, health probes) has code so far; the ten domain packages, `events/` and `jobs/` are filled by later steps of the [roadmap](../docs/backend-plan/01-roadmap.md).
