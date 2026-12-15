# 08 · Frontend review

Review the [repair sequence](09-fix-roadmap.md) before closing a slice. Paths below start in `frontend/` unless otherwise stated. The findings describe the reviewed commits. Reproduce them against current dev before assigning a fix.

## Evidence and scope

- At `68cf452` the branch search `gh pr list --state merged --base dev --search "fe-" --limit 100` returned nothing. Filtering the merged PR inventory by changed paths found 45 frontend PRs through #131. #132 subsequently added jurisdiction editing. Open #133 addresses duplicate jurisdiction landmarks and is excluded from merged evidence. The history shows narrow changes, including separate API, UI and recovery work. The issue is how completion is measured across them.
- At `68cf452`, `TURBO_FORCE=true make check-ui` passed lint, types and tests with zero cached tasks. Web 115, mobile 41, API 59, UI 6, contracts 2 and i18n 2 totalled 225. Both export tasks completed uncached during the rebase window. Vite reported 231.86 kB gzip for the entry and 307.83 kB for lazy MapLibre, with chunk and ignored directive warnings. Expo emitted CSS warnings. These runs cannot certify later merges.
- At `771ab59`, `make check-ui` stopped in lint with two errors and zero warnings. Separate generation and tooling checks failed as detailed below. No Docker, Caddy, live role matrix, device or browser run was performed in this review. Static evidence establishes the code paths below. The proposed reproductions are tests to add.
- At `68cf452`, 90 distinct literal method/path pairs in production source matched merged OpenAPI. EV-01 uses a path constant and matches the dual JSON/SSE router in `backend/src/rescuevision_api/events/router.py:92–106`. No absent method was established. This comparison cannot prove runtime payload compatibility. The gateway and problem parser centralize status handling, and the live tests exercise cursor precision and reconnect. No direct browser storage of credentials, raw HTML rendering, fixture-backed screen or automatic AI approval surfaced in the reviewed sources. Unbuilt review screens still require A6 tests.

## FR-01 · High · Generated contracts lag merged dev

**C1, C2, W4, T1.** At `771ab59`, `pnpm exec tsc -p tooling` in frontend reports TS2339 at `tooling/scripts/generate-api.ts:46,72` for schemas.Report and schemas.Request. Both also fail lint. `pnpm generate:api --check` stops at directory.gen.ts. The type errors persist at `8e2d292`. At `5430dfe` the same two lint errors still stop `make check-ui`. After #96 stabilized schema names, tooling types passed at `9d15832`, but `make check-ui` still stopped at directory.gen.ts drift. The case and citizen merges introduced new event versions such as case.created@1 and citizen_request.received@1 absent from the older generated catalogue. `packages/api/src/frames.ts:8–16` rejects unknown payloads. A newly delivered event can therefore interrupt reconciliation even on an existing screen. Retain the stable names, regenerate all outputs and verify affected consumers together. Never bypass drift detection.

## FR-02 · High · A child read can terminate the incident stream

**W4, W10, C2.** `packages/api/src/use-live.ts:13–28` invalidates every active query under the incident with throwOnError. `live.ts:28,35–36,62–64,77–82` handles an exception from refresh like one from EV-01. A child 403 or a removed resource's 404 can therefore remove incident and list queries and stop reconnecting. `apps/web/src/features/incidents/incidents.tsx:86–111` hides the entire detail including SOS on denial. The existing `live.test.ts:47–70` supplies a successful refresh and a denied stream. Separate child failures from verified scope loss and retain strict denial for the latter.

## FR-03 · High · Field SOS can miss acknowledgement while open

**W4, M2, C2.** `apps/mobile/src/features/sos/panel.tsx:23–43` reads INC-27 and refetches on foreground. The receipt remounts Alerts, but the only mobile live consumer is the optional route in `missions/route.tsx:32,55–61`. Without that route, an operator staying on m5 can keep seeing TRIGGERED after dispatch acknowledges or resolves it. See [03 Field events](03-client.md) and `backend/src/rescuevision_api/events/schemas.py:180–185`. Share the scoped subscription and expose stale response state independently of the saved receipt.

## FR-04 · High · A rendering failure can hide dispatch SOS

**W10.** In `apps/web/src/features/incidents/incidents.tsx:93–122`, Manage, Zones and MissionsPanel share the enclosing dispatch recovery boundary with SosPanel. A throw in one of these siblings replaces all four. The alert and map already have local boundaries. Isolate the remaining panels and test that SOS stays operable when an unrelated panel fails.

## FR-05 · Medium · Mobile pages accumulate mounted rows

**M5, B3.** `apps/mobile/app/index.tsx:11–16` wraps the signed shell in ScrollView. `src/features/missions/mine.tsx:86–97` flattens all pages and maps every mission. `packages/api/src/rows.ts:30–39` bounds each page but sets no retention limit. Repeated More actions grow both the active cache and native view tree. Use a virtualized list with bounded page retention, preserving access to SOS and pending work.

## FR-06 · Medium · Console selections disappear on reload

**DEC-03, W6.** `apps/web/src/features/incidents/search.ts:4–8` accepts status, incident and zone only. `missions.tsx:91` and `roads.tsx:56–57` hold the selected mission, closed filter and segment locally. Back, forward and reload cannot restore these choices. Validate non-sensitive selection in Router, clear incompatible descendants and resolve each ID within authorized data.

## FR-07 · Medium · Primary action fails light contrast

**W1, W8.** `packages/ui/controls.tsx:5` pairs text-surface with bg-accent. Relative luminance from `packages/config/tailwind/theme.css:30,88–94` gives 4.08 to 1 in light mode, below 4.5 for normal text. PR #106 also recorded light contrast failures. Use a compliant semantic pair and check both themes. **Owner question** — which approved foreground should primary actions use if the existing palette cannot meet both themes? Only the owner may change locked tokens.

## FR-08 · Medium · Partial delivery obscures dependencies

**C1, T1, P3.** The original register marked HZ-02 as draft even after its web caller merged in #118. Roadmap 19 tied general media to an optional SOS body extension, making 28 and 30 wait for unrelated support. #67 shipped dispatch before the #107 field form. #123 shipped route display before #125–130 finished progress and answer recovery. These are useful independent increments. Closing the whole flow on the first merge would miss the handoffs. [01](01-operations.md) now records method availability separately from refusal, and [07](07-roadmap.md) separates the dependencies and integration evidence.

## FR-09 · High · Staff cannot finish MFA

**W4, W5, W12, roadmap 06.** #90 merged after the initial review. At `5430dfe`, `backend/src/rescuevision_api/identity/router/__init__.py:235–236,335–360` returns a challenge and exposes verification and enrollment. `core/auth.py:183–194` limits unenrolled privileged users. Web `packages/api/src/account.ts:38–44` throws on a challenge. Mobile `staff.ts:73,146–155` requires a credential pair. The account and staff tests correctly prevent premature entry, but neither app calls ID-02, ID-10 or ID-11. A challenged user cannot finish login and a restricted user cannot complete setup. Implement [03](03-client.md) on both platforms, retaining the existing negative tests.

## Report reconciliation

Figure 5-12 links m1 to m5 independently of m2, which matters for FR-03. Figure 5-22 omits cancellation from IN_PROGRESS. The web form at `missions.tsx:52–68` and server in `backend/src/rescuevision_api/incidents/service/missions.py:76–85` both require a reason. Keep that behavior. Ask the report author to reconcile the diagram when revising Chapter 5. This discrepancy does not justify changing the client.
