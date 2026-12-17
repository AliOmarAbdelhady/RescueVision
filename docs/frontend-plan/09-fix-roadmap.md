# 09 · Corrective PRs

The lead schedules this sequence alongside [07](07-roadmap.md). Keep the current slice until reassigned. Start each PR from refreshed dev, reproduce its [finding](08-review-findings.md), then record the failing test and the passing rerun (T1, P3). Skip a repair only when the regression already passes and record the superseding PR. Paths start in `frontend/`.

Every row requires `make check-ui` with zero warnings and the specific evidence below. Run `pnpm run build` from frontend for app changes. Include English and Arabic keys together in `packages/i18n/{en,ar}.json`, RTL interactions, error recovery and denied cases in the relevant app tests. Use the lead's allocated environment for Caddy and database checks. Record pending gates explicitly. Never change locked configuration to pass a check.

## Phase 1 · Restore the contract and staff entry

| PR | Files and behavior | Failing test and exit gate |
|---|---|---|
| 1 · FR-01 | Inspect `tooling/scripts/generate-api.ts` against the stable names from #96. Run `pnpm generate:api` and commit both `packages/{api,contracts}/src/generated/` trees together. Update affected wrapper types and catalogue translations. | Reproduce drift with `pnpm generate:api --check`. In `packages/api/src/live.test.ts` and contracts tests validate merged case and citizen fixtures, hazard and route shapes, unknown versions and a problem+json 422. Generate twice with identical output. Require clean tooling types, drift check and both builds. |
| 2 · FR-09 | In `packages/api/src/{account,staff}.ts` add a typed challenge result and ID-02/10/11 operations. Keep existing login methods fail-closed until each app adopts the new flow. | Extend account and staff tests for session versus challenge, consumed proof, recovery code, cancellation and account switch. No profile request or credential write before verification. Check 401, enrollment 403, invalid 422 and throttled 429. |
| 3 · FR-09 | In `apps/web/src/features/account/{account.tsx,model.ts}` and `routes/home.tsx` implement challenge, restricted setup, one-time recovery display and profile refresh. | Browser tests through Caddy for cookie login, rejected origin, failed proof requiring restart, enrollment and logout. No inbox, preset or incident request while restricted. Verify keyboard and Arabic navigation. |
| 4 · FR-09 | In `apps/mobile/src/features/auth/staff.tsx` and `src/services/staff.ts` implement the same decisions with the shared operations. | Native staff tests and development build for background, restart, completed proof, expired challenge, enrollment and revoked credentials. Verify SecureStore only receives a valid pair and no protected panel mounts early. |

## Phase 2 · Keep SOS available

| PR | Files and behavior | Failing test and exit gate |
|---|---|---|
| 5 · FR-02 | Separate transport and refresh errors in `packages/api/src/{live,use-live}.ts`. Preserve child query errors, clear confirmed revoked scope and keep a failed refresh visibly stale. | Extend live and Query integration tests with an allowed stream and a child 403/404. A later SOS event still refreshes. A denied stream or confirmed incident loss clears scoped data and stops retries. Verify reset, abort, cursor order and reconnect. |
| 6 · FR-03 | Share subscriptions by cache, principal and incident in `packages/api/src/use-live.ts`. Connect `apps/mobile/src/features/sos/panel.tsx` and `missions/route.tsx` to that lifecycle. | In `apps/mobile/tests/sos.test.tsx` deliver acknowledgement and resolution without opening a route or switching apps. Open and close a route with one stream, change incident, revoke and sign out. Verify fresh INC-27 data, stale indication on outage and unchanged M2 receipt. |
| 7 · FR-04 | Wrap management, zones, missions and SOS independently in `apps/web/src/features/incidents/incidents.tsx`. Reuse the shared translated recovery control. | Inject each sibling failure in the incident component suite. Verify SOS remains keyboard reachable and an allowed acknowledgement submits once. A denied user gains no action. Retry restores only the failed panel. |

Close this phase with a real field submission, lost receipt, duplicate replay, dispatch acknowledgement and resolution. Compare m5 and w6 against one persisted alert and its events. Repeat with revoked scope. Follow the backend offline flow in `backend/tests/api/test_flow_three.py`.

## Phase 3 · Bound and restore the interface

| PR | Files and behavior | Failing test and exit gate |
|---|---|---|
| 8 · FR-05 | Replace the signed ScrollView in `apps/mobile/app/index.tsx` and `src/features/auth/staff.tsx` with one virtualized owner. Adapt `missions/mine.tsx`, `inbox/list.tsx`, `sos/panel.tsx` and the mobile queries in `packages/api/src/{mine,inbox,rows}.ts`. Bound retained pages and support returning to earlier results. | Load beyond the retention limit and assert bounded mounted rows and cache, stable selection and reachable pending SOS. Test invalid cursors, restart and sign-out. Require a 30-minute development-build run with large Arabic text. |
| 9 · FR-06 | Extend `apps/web/src/features/incidents/{search.ts,incidents.tsx,missions.tsx,roads.tsx}` with validated mission, segment and closure filter state. Keep coordinates, drafts and personal data out of URLs. | Parser and browser tests for malformed IDs, direct links, reload, history navigation and incident changes. Reject unauthorized or unavailable selections without rendering stale detail. |
| 10 · FR-07 | Check existing token pairs in `packages/ui/{controls,native}.tsx`. Use a shared compliant variant. If no pair qualifies, request an owner token change before adopting it. | Add contrast checks in UI tests. Require 4.5 to 1 for normal text in both themes, axe and keyboard checks on sign-in and dispatch, and native visual verification. |

## Closing each slice · FR-08

The register and dependency corrections are part of this documentation PR. At each contract merge compare every method/path and key header in `01-operations.md` with merged OpenAPI. Update the pinned revision and affected rows together. In `07-roadmap.md` keep pending platform and integration evidence visible. The closing PR must cite both allowed and denied runs, name outstanding device checks and link the end-to-end result. An export alone cannot close a workflow.

### Verification status on 16 December 2026

| Finding | Merged PRs | Implementation |
|---|---|---|
| FR-01 | #135, #136 | Regenerated clients, problem responses and live event fixtures |
| FR-02 | #141 | Child refresh failures leave the incident stream available. Confirmed scope loss clears data. |
| FR-03 | #143 | Mobile SOS and route views share the incident stream. |
| FR-04 | #142 | Dispatch panels recover independently. |
| FR-05 | #144, #172 | Bounded mobile pages and signed-list paging regression |
| FR-06 | #145 | Validated mission and road links with fresh detail reads |
| FR-08 | #134, #137, #213 | Corrected dependencies, refreshed the register and added a contract drift test |
| FR-09 | #138, #139, #140, #165, #166 | Shared challenge handling, web and mobile enrollment, profile refresh and test cleanup |

FR-07/TB-01 remains with the owner. [Release evidence](07-roadmap.md#frontend-verification-on-16-december-2026) lists pending Caddy, field and device checks separately from these merges.

For FR-08, run `pnpm --filter @rescuevision/contracts test register.test.ts` from frontend. The register test compares the operation set and Idempotency-Key headers with OpenAPI and checks the source line references. Confirm the merged revision independently. Preserve the distinction between a published operation, an authorized decision and an end-to-end result.
