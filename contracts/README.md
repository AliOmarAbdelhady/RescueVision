# contracts

The interfaces between the parts of RescueVision. Rules C1 to C4: [docs/ARCHITECTURE.md](../docs/ARCHITECTURE.md#contracts).

| Path | What | Written by |
|---|---|---|
| `openapi.json` | The REST API contract, the only source of the web and mobile clients (C1). | `uv run rescuevision-openapi ../contracts/openapi.json` from `backend/`; never edited by hand |
| `problems.json` | Every problem `code` the API sends, with its HTTP statuses and meaning; clients translate by code. | `uv run rescuevision-problems ../contracts/problems.json` from `backend/`; a unit test fails when it is stale |
| `notifications.json` | Each notification kind, whether its stored title and body are message keys (`notifications.<kind>.title` and `.body`) or text a person wrote, and what it means. | `uv run rescuevision-notifications ../contracts/notifications.json` from `backend/`; a unit test fails when it is stale or a written key is missing |
| `released/openapi.json` | The baseline for `oasdiff breaking` (C4). | Copied from `openapi.json` at a release. Before the first release, a PR that must break the contract updates it in the same PR, so the break is reviewed (OD-39). |
| `tools/` | The pinned image the gate runs in: oasdiff (SHA-256), openapi-typescript and TypeScript (`package-lock.json`), Node by digest, and `severity-levels.txt`. The image tag is a hash of every file in the folder. | Changed only to update a tool or a severity |
| `events/` | Event envelope, catch-up, `resync.required` and payload schemas, and fixtures the clients replay (C2). | `uv run rescuevision-events ../contracts/events` from `backend/`; a contract test fails when it is stale |
| `ai/` | The AI service contract and golden requests (C3). | Step 8.3 |

## The gate

`backend/tests/contract`, run by `make check-api` and the CI `python` job:

1. The committed `openapi.json` equals the app's contract in every environment and what it serves over HTTP; production serves no contract or docs (404).
2. `oasdiff breaking released/openapi.json openapi.json --fail-on WARN --severity-levels severity-levels.txt --include-path-params --allow-external-refs=false` passes. The severity file raises to errors what oasdiff only reports as information: a removed optional response field (Pydantic sends defaulted fields on every response, so clients read them) and removing a deprecated path or operation.
3. `openapi-typescript` generates the client types and `tsc --strict` compiles them.

Each check also has a test that feeds it a bad input and expects it to fail (a removed required or optional response field, a removed optional query parameter, a renamed path parameter, code that uses a removed field or ignores `null`, a mistyped JSON or event-stream branch), so a pass is not vacuous. The tools run in a container with no network.
