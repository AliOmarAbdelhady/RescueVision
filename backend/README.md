# RescueVision backend

The FastAPI app and worker, package `rescuevision_api`. Rules: [docs/BACKEND.md](../docs/BACKEND.md). Open owner decisions and the endpoint catalogue: [docs/backend-plan](../docs/backend-plan/00-owner-decisions.md).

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

See the [backend image and private Compose services](../deploy/backend.md) for container builds and runtime checks.

## Run the worker

With the same release and environment, run `uv run rescuevision-worker` in a separate process. Provide private object storage and the worker database login. Install DejaVu Sans in the Linux worker image for report rendering. Keep the owner DSN out of both runtime environments.

## Layout

Read [BACKEND.md](../docs/BACKEND.md) for the domain boundaries and runbook. [The route catalogue](../docs/backend-plan/03-api-catalogue.md) tracks intended operations and owner decisions. [OpenAPI](../contracts/openapi.json) and [the problem catalogue](../contracts/problems.json) describe the actual HTTP interface. Some operations deliberately refuse requests until the database owner approves the necessary grants.
