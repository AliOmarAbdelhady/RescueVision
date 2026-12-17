# Frontend implementation plan

Build a web command console and one Expo development build with separate staff and citizen journeys. Begin with the shared client and accessible controls. Enable each screen only against the merged backend. An operator must be able to tell what was received, what is stale and what still needs a human decision.

| Read | Use it to |
|---|---|
| [01 · Operations](01-operations.md) | Look up every method, path, PR, refusal and key header |
| [02 · Screens](02-screens.md) | Map report screens and UC-01–20 to roles, commands, events and human decisions |
| [03 · Client](03-client.md) | Implement generation, sessions, errors, rate handling, cache and SSE |
| [04 · Field and media](04-field-and-media.md) | Recover offline work, submit SOS and transfer evidence |
| [05 · Gaps](05-gaps.md) | Check owner decisions, missing operations and backend replies |
| [06 · Interface](06-interface.md) | Apply tokens, accessibility, map and validation rules |
| [07 · Roadmap](07-roadmap.md) | Select a small PR and its required evidence |
| [08 · Review findings](08-review-findings.md) | Trace the observed failures to code, contracts and test evidence |
| [09 · Fix roadmap](09-fix-roadmap.md) | Schedule one corrective PR at a time alongside 07 |

## Source key

The review baseline is dev `92c7f4c`. [01](01-operations.md) covers all 193 merged operations including MFA (#90) and optional SOS media (#91). Always recheck the current merged contracts and routers before starting a slice. Follow [architecture](../ARCHITECTURE.md), [decisions](../DECISIONS.md), [frontend rules](../FRONTEND.md) and the [backend rules](../BACKEND.md).

### Historical references in 01–07

S denotes the similar-incidents draft and M the later SOS media and MFA draft, both based on `b635121` with unpublished changes. The blobs below preserve the meaning of earlier citations. The merged contract takes precedence over every draft line number. MFA and optional SOS media require separate checks even when login and SOS creation exist.

Unqualified Python paths start at `backend/src/rescuevision_api/` in S unless marked M. **O** is merged `contracts/openapi.json`. **P** is S `contracts/problems.json`. **E** is S `contracts/events/events.schema.json`. **Catalogue** and **roadmap** line numbers refer to S `docs/backend-plan/03-api-catalogue.md` and `01-roadmap.md`. Each operation ID and event group carries the source lines in 01 and 03. Absence claims use the full path and payload inventories. On merge replace draft references with the merged revision, regenerate and recheck every changed wire assumption.

| Revision | File | Git blob |
|---|---|---|
| M | `contracts/openapi.json` | `e98537287b77438843e7a838c4def5218a047022` |
| M | `contracts/problems.json` | `80f94925ae20ded6364d08acf6150ad70992242f` |
| M | `contracts/events/events.schema.json` | `c60a39600d73fd9d228920e394c61177e1b671d6` |
| S | `contracts/openapi.json` | `c67ae1e96a54dbb1b38d4995dfb6c8ca152d1dce` |
| S | `contracts/problems.json` | `741035115c2758bb90796adfdcb91c417420b5d5` |
| S | `contracts/events/events.schema.json` | `c60a39600d73fd9d228920e394c61177e1b671d6` |
| S | `docs/backend-plan/03-api-catalogue.md` | `aeef3d7244f00f90a17c1e2177d6d98678d25c71` |
| S | `docs/backend-plan/01-roadmap.md` | `7369c849a4c72428beafb0a8fca06bc6ce2d8860` |
