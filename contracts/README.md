# contracts

The interfaces between the parts of RescueVision. Rules C1 to C4: [docs/ARCHITECTURE.md](../docs/ARCHITECTURE.md#contracts).

| Path | What | Written by |
|---|---|---|
| `openapi.json` | The REST API contract, the only source of the web and mobile clients (C1). | `uv run rescuevision-openapi ../contracts/openapi.json` from `backend/`; never edited by hand |
| `released/openapi.json` | The baseline for `oasdiff breaking` (C4). | Copied from `openapi.json` at a release. Before the first release, a PR that must break the contract updates it in the same PR, so the break is reviewed (OD-39). |
| `tools/` | The pinned image the gate runs in: oasdiff (SHA-256), openapi-typescript and TypeScript (`package-lock.json`), Node by digest. | Changed only to update a tool |
| `events/` | Event payload schemas and fixtures (C2). | Step 2.7 |
| `ai/` | The AI service contract and golden requests (C3). | Step 4.3 |

## The gate

`backend/tests/contract`, run by `make check-api` and the CI `python` job:

1. The committed `openapi.json` equals what the code serves, and production serves none.
2. `oasdiff breaking released/openapi.json openapi.json --fail-on WARN` passes.
3. `openapi-typescript` generates the client types and `tsc --strict` compiles them.

Each check also has a test that feeds it a bad input and expects it to fail (a removed response field, code that uses a removed field), so a pass is not vacuous.
