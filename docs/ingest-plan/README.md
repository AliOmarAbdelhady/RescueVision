# Incident access and bulk imagery

**Proposal for owner review.** A commander names the incident and assigns an analyst. The analyst drops a folder into a named batch, checks what was recognized and presses **Analyze** once. One job follows the batch through processing and human review. The first release must be useful with every model offline and no stitching node.

Start with [evidence](01-current-state.md) and [incident access](02-incident-access.md). Walk through [the console and phone](03-ingest-ux.md), [routing and execution](04-ingest-pipeline.md) and [the optional node](05-processing-node.md). Agree on [contracts](06-api-and-events.md), [database policies](07-database.md) and [limits](08-security-and-limits.md) before using the [delivery order](09-roadmap.md).

## Owner decisions

All recommendations below are open. Only the owner changes locked files.

| ID | Recommendation | Blocks |
|---|---|---|
| I1 | Keep commander declaration and analyst upload separate. Give participating agency admins incident headers and own-agency roster management only. Confirm whether to retain their seeded report access. Require individual assignments for analysts and responders. Update report actors, FR-AC, UC-01/02 and diagrams to match. | Access contract |
| I2 | Require the same scope for historical references and shared reports. Approve explicit initial rosters, immediate online revocation and the signed URL and offline exposure windows in 08. | Cutover and similarity |
| I3 | Owner adopts the exact policy delta in 07, including helper, view and write restrictions, in the locked security baseline and corresponding forward migration. | Production access and ingest |
| I4 | Keep precomputed products as the default. Separately authorize the proposed DEC-06 and architecture amendment in 05, processing location and data transfer terms before any external dispatch. | External path only |
| I5 | Set storage, archive, compute, sampling, retention and offline budgets after capacity trials. Sign off camera profiles, overlap criteria and quality checks. | Admission and automatic routing |
| I6 | Allow waiting work to resume automatically only against approved compatible capabilities under the original authorization and retention window. Approve each capability separately. | Automated model wake-up |

No training, model service implementation or production rollout belongs to this plan. Acceptance criteria describe future tests. The [rules index](../RULES_INDEX.md) defines the IDs.
