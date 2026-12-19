# Incident access and bulk imagery

**Proposal for owner review.** A commander names the incident and assigns an analyst. The analyst drops a folder into a named batch, checks what was recognized and presses **Analyze** once. One job follows the batch through processing and human review. The first release must be useful with every model offline and no stitching node.

Start with [evidence](01-current-state.md) and [incident access](02-incident-access.md). Walk through [the console and phone](03-ingest-ux.md), [routing and execution](04-ingest-pipeline.md) and [the optional node](05-processing-node.md). Agree on [contracts](06-api-and-events.md), [database policies](07-database.md) and [limits](08-security-and-limits.md) before using the [delivery order](09-roadmap.md).

## Owner decisions

On **19 December 2026**, the owner approved all six recommendations (I1–I6) below as recommended. Only the owner changes locked files; the matching `database/schema/15_security.sql` delta is kept in `/Users/ali/orca/.rv-tools/handoff/15_security.patch` for the owner to apply.

| ID | Status (19 Dec 2026) | Decision |
|---|---|---|
| I1 | **Approved** | Keep commander declaration and analyst upload separate. Participating agency admins see incident headers and own-agency roster management only (no operational data or reports once scope is enforced). Analysts and field responders require individual incident assignments. |
| I2 | **Approved** | Historical references and shared reports follow the same incident scope; revocation is immediate. Explicit initial rosters are imported via `platform.import_incident_roster()` before the owner runs `platform.activate_incident_scope()`. |
| I3 | **Approved** | Exact policy delta in [07-database.md](07-database.md) applied via forward migrations (`20261219000100`–`20261219000600`) and staged in `15_security.patch` for the locked baseline. |
| I4 | **Approved** | Precomputed map products remain the default. No external processing node is built now (step 23 is not approved). |
| I5 | **Approved** | Admission limits are set after capacity trials; conservative configurable defaults in `core/settings.py` are clearly marked provisional. |
| I6 | **Approved** | Waiting ingest work may resume automatically only once a compatible model is approved, under the original authorization and retention window. |

### Needed graduation report changes (not edited directly)

Update the graduation report (Word document) to reflect the approved design:
- **Actors & FR-AC**: Document individual incident assignments for `ANALYST` and `FIELD_RESPONDER`, header/roster-only incident visibility for `AGENCY_ADMIN`, and configuration-only scope for `PLATFORM_ADMIN`.
- **UC-01 / UC-02 & sequence diagrams**: Separate incident declaration (commander) from bulk imagery ingest (assigned analyst); include roster assignment/invitation and one-action batch **Analyze**.
- **UC-05 / UC-07 / UC-08 / UC-10 / UC-17**: Reflect the 20 owner decisions approved on 19 December 2026 (responder hazard/road reports, hazard photos, detection review, grade proposals, image location/exclusion, analyst draft commentary/submit, commander PDF export, citizen auto-registration, unmatched triage, platform-admin citizen moderation, support agency self-withdrawal, signed utility feed, and OD-35 retention schedule).
- **Non-functional limits**: Label the bulk ingest ceilings in [08-security-and-limits.md](08-security-and-limits.md) as provisional until target-host capacity trials complete.

No training, model service implementation or production rollout belongs to this plan. Acceptance criteria describe future tests. The [rules index](../RULES_INDEX.md) defines the IDs.
