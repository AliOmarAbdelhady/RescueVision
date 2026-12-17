# 07 · Implementation order and release checks

One numbered item per PR into dev. Split a row by platform or drawer if needed. Read [01](01-operations.md) for exact methods and [02](02-screens.md) for screen-level dependencies. Each step requires the listed operations **in merged dev**, including their matching event versions and actual authorization. Re-run contract generation before starting. A published stack PR is review evidence only. An unavailable dependency blocks its slice. Never build against a guessed schema or make an unfinished screen appear live.

## Reading partial deliveries

Use [09](09-fix-roadmap.md) for corrections to shipped slices. Keep the current assignment until the lead reschedules it. Track each platform and acceptance test separately. A merged substep proves only its stated scope. For example, #66 delivered persistence before #67 delivered dispatch actions. #107 added the field form later. Verify receipt through resolution together before closing 14–15. Route display #123 preceded progress and answer recovery #125–130. Verify those together before closing m2.

## Foundation and published stack

| PR | Slice | Start after | Acceptance evidence |
|---|---|---|---|
| 01 | Workspace, lockfile, web and Expo development build entrypoints | dev | Both build, check-ui actually discovers packages |
| 02 | Shared fields, actions, error boundaries, i18n and accessibility | 01 and owner tokens | RTL, dark, large text and reduced transparency |
| 03 | Generated client, problem mapping, pagination and drift check | 01, backend #26, #28–32 contracts | Reproducible generation, typed reads, 429 and duplicate tests |
| 04 | w0 account, login, invitation and reset | 02–03, ID-01,04–09 | Cookie and origin tests. Require 06 before enabling entry |
| 05 | m0 staff credentials | 03, ID-01,03–04,08 | Rotation race, revoked session, user switch |
| 06 | MFA setup and verification on both | 04–05, ID-01,02,08,10–11 | No protected navigation during challenge, spent code test |
| 07 | Incident list and detail without dashboard | 04, INC-01,03 | Filter reset and hidden incident |
| 08 | EV-01 stream and JSON catch-up | 03,07, #33 | Resume, filtered gaps, resync, scope loss |
| 09 | Agency and user admin | 04, #34 ID-15–24,35,A,B | Invitation, suspension and denied actor |
| 10 | Team and vehicle administration | 09, #35 ID-25–34 | Own agency and OD-10 |
| 11 | Incident lifecycle, invitations and zones | 07–08, #36 INC-02,04–12 | Overlap, withdrawal, historical denial |
| 12 | w6 mission list, creation, detail, status and history | 08,10–11, #37 INC-13,15–19 | Stale edit and cancellation |
| 13 | Assignments and m1 acceptance | 05,12, INC-14,20–22 | Decline, release and loss of scope |

## Additional backend dependencies

Require prior foundation steps and each listed family. Integrate each extra panel only as its operations land. See [the operation register](01-operations.md) for published revisions. Check merged dev before starting each slice. The optional SOS photo requires separate support beyond the initial SOS operation.

| PR | Slice | Additional dependencies | Acceptance evidence |
|---|---|---|---|
| 14 | Versioned SQLite queue and m5 | 05,08, INC-26–27 | Restart after commit, seven-day boundary, SOS priority |
| 15 | w6 SOS acknowledgement and resolution | 08, 14 persistence, INC-27–29 | Close with 14 field form after live receipt and response tests |
| 16 | Preset registry, w2 map and list | 08,11, ID-14 | Invalid layout and bounded zones |
| 17 | Foreground fixes and position layer | 13,16, INC-23–25 | Stop on revoke, batch and frame budgets |
| 18 | Device registration, notifications and deep links | 05, ID-12–13, INC-30–31 | Unregister, stale link, foreground refresh |
| 19a | Staff media intents and authorized retrieval | 14, CIT-11–13,25 | Expiry and cross-owner rejection |
| 19b | Optional preaccepted SOS photo | 19a and merged INC-26 accepting media_id | Reject foreign media and preserve replay body |
| 20 | Roads, imports and observations | 16, IMG-21–23, RD-01–05 | Blocked observation, no false change |
| 21 | Hazard and asset layers, manual power state | 16, HZ-01–08 | OD-01/12 and permitted analyst |
| 22 | Alert banner and response | 20–21, HZ-10–13 | Acknowledge, overlap and reopen |
| 23 | Planner and m2 assigned route | 13,22, RT-01–05 | No route, changed rank, invalidation |
| 24 | c0 proof and own profile | 03, CIT-01–05 | Existing account, blocked, new and SMS failure |
| 25 | c1 photo and help submission, c2 status | 14,24, CIT-06–10,24 | Duplicate submission and unmatched status |
| 26 | w4 case queue, manual verification and assignment | 13, CS-07,10–13,16 | Role and stale transition |
| 27 | w4 intake comparison | 25–26, CIT-13–18 | Duplicate, link, reject and OD-31 |
| 28 | m3 triage and m4 field case | 14,19a,26, CS-08–11,14–18 | Ordered replay, declined assignment and facility |
| 29 | Facility and rule admin in separate PRs | 10, CS-18–20 or HZ-14–16 respectively | Denied agency and invalid operand |
| 30 | Capture inventory and uploads | 19a, IMG-01–07,20 | Interrupted multipart, duplicates and missing GPS |
| 31 | Models and explicit activation | 09, IMG-16–19 | Digest and metrics confirmation |
| 32 | Precomputed rasters, layers and export | 16,20,30, IMG-10–11,24, RP-13 | Bounds and expired download |
| 33 | Job submission and progress | 31–32, IMG-12–15 | Failure and retry without automatic review |
| 34 | Detection and track evidence, manual conversion | 26,30,33, CS-01–06 | Refused review, duplicate override and stale track |
| 35 | Building inventory, imagery and profile editor | 32, BLD-01–07,12–16 | Polygon and profile limits |
| 36 | Assessment review and estimates | 33,35, BLD-08,10–11 | A6 correction, rejection, unavailable estimate |
| 37 | Report snapshot and review | 36, RP-01–07 | Frozen figures and author restriction |
| 38 | Publication, share and PDF | 37, RP-08–11 | Stale PDF, sharing bound and OD-06 |
| 39 | Optional similarity | 33,35, RP-12 and enabled feature | Disabled, missing source and manual inspection |

Keep positive paths in [05](05-gaps.md) blocked wherever refused. Add their translated failure tests alongside the nearest slice, including CIT-19–23 with 27, BLD-09 with 36 and IMG-08/09 with 30. HZ-09 has no app caller. Hold background shifts, pack delivery, global report discovery, stationary notices, production SMS/push and remaining media features for the specific backend answers. Never turn a refused permission into a client feature flag.

## Frontend verification on 16 December 2026

The merged contract baseline is `efc077e`. Slices 29–34 merged in #183–192 and #194–198. The tested frontend stack at `5ffac1b` includes the following review work.

| Slice | PRs | Allowed and refused cases exercised in component tests |
|---|---|---|
| 35 | #201–205 | Select footprints and imagery, edit attributes, import verified polygons, set rates. Reject malformed rings, wrong image sessions and invalid ranges. |
| 36 | #206–207 | Confirm, correct or reject a grade and calculate a range. Keep OD-26 blocked and preserve reviewed grades on unavailable estimates. |
| 37 | #208–209 | Read frozen figures, create drafts and review. Reject stale snapshots, withdrawn access, OD-03 and foreign authorship. |
| 38 | #210–211 | Publish, select active recipients and request or save a PDF. Block excess recipients, OD-06 and stale downloads. |
| 39 | #212 | Inspect one historical reference. Handle missing embeddings, disabled tasks and denied references. Only scene embeddings have a producer. |

At `5ffac1b`, uncached `make check-ui` passed 515 tests, including 289 web and 90 mobile. The web build and both Expo exports passed with `pnpm run build`. The dispatch entry compressed to 254,800 bytes against the 256,000-byte W9 limit. Vite still warned about large chunks. Headless Chrome at 320 px with fixture responses passed Arabic and English MFA enrollment, keyboard logout, direct mission and segment links, history navigation, reload and malformed selections.

**Release verification remains open.** No end-to-end result exists for this stack through Caddy and a physical development build. Record the run link here before closure. Pending checks include cookie and origin enforcement, storage CORS and multipart recovery, live PDF rendering, real scene embeddings, the three cross-service flows below, keyboard and screen reader verification, Arabic large text for 30 minutes on device, native restart, frame-time and web performance traces. FR-07/TB-01 light-theme contrast requires owner changes to locked tokens.

## Evidence required for each slice

- **T1, W1–W6, X1.** Start bug fixes with a failing test. Under `pnpm run test` add Vitest for pure bounds, keys, parsers and queue transitions, Testing Library for web and native interactions, locale parity, problem-code completeness and generated-client drift. Cover real loading, empty, denied, stale, malformed, failed and successful states. Unit fixtures stay in tests. Never ship mocks.
- **C1–C4, B4.** Compare every operation used by the slice with merged OpenAPI, validate current and previous event and queue fixtures, and verify typed transport against success and real problem bodies. Require allowed and denied role tests plus cross-incident, expired session and revoked assignment checks. For a refused route require a catalogued denial and no effect. Add its allowed case when authority exists.
- **T2, T5, A6.** Use isolated Docker PostGIS, SeaweedFS, API, worker and Caddy. Drive Playwright and an Expo development build through Caddy with real seeded roles. Check browser origin, cookie, SSE reconnect, upload, expiry and media scope. Run analysis → evidence → human correction, flood → closure → replan → overlapping resolution, and offline → lost acknowledgement → duplicate replay → catch-up. Include model outage and OD-01 responder refusal with a separate permitted analyst scenario. Compare persisted effects, timeline and UI. Use S `backend/tests/api/test_flow_one.py:1`, `test_flow_two.py:1` and `test_flow_three.py:1` as backend scenario anchors.
- **W7–W10, M1–M5.** Run axe and keyboard Playwright checks, native screen reader and large Arabic text checks, hardware restart and a 30-minute device shift test. Record 1,000 points at 10 updates/s with p95 frame under 50 ms. Check dispatch initial JS ≤250 KiB gzip, LCP ≤2.5 s, INP ≤200 ms and CLS ≤0.1. Inject widget failure with SOS still reachable.
- **Gates.** On b76bf53 `Makefile:18–58`, `make check-ui` runs frozen install, lint, typecheck and test once the lockfile exists. Wire unit, component, drift and parity into test. Run Playwright, device, Caddy, trace and token checks explicitly with evidence until wired. Run `make check` and record every UNRUN. Use backend check-api, check-auth and check-db when available on merged dev. Gate changes need owner review. Never claim an UNRUN check passed.
