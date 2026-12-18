# 09 · Delivery order

Each row is a single-engineer work item. Start each behavior change with its acceptance fixture (T1). For every API method, add both outcomes from 02 and 06 to the route matrix, reject unknown fields, exercise pagination and check constant query count where applicable. Keep contracts ahead of consumers. Run gates only during an authorized PR.

| Step | Deliverable and dependency | Acceptance evidence | Rules |
|---|---|---|---|
| 01 | Resolve I1–I3 and map report changes | Owner records decisions on analyst scope, admin reports, history, invitations and initial rosters. Trace UC-01, UC-02, UC-05 and UC-09 to screens. | B4, D2 |
| 02 | Access contract and fixtures | Regenerate clients, compare released schema, replay old invitation payloads and test hidden detail. | C1, C4, B4 |
| 03 | Expand assignments and roster indexes | Reject duplicate current grants, wrong participation and invalid dates. Review roster differences without activating them. | D1–D5 |
| 04 | Owner implements 07 in baseline and forward migration | Fresh and upgraded databases give identical permitted sets under each real login. Pool reuse reveals no prior identity. | D1–D2, B8 |
| 05 | Grant, invitation and revocation services behind rollout flag | Race accept against withdrawal. Verify no resurrected grant on rejoin and one audit record per transition. | B1, B4–B5, D5 |
| 06 | Apply scope to lists, map, reports and similarity | Two of twelve fixture matches exact IDs, totals, bounds, links and search results. Query counts match for 1 and 25. | B3–B4, B9 |
| 07 | Apply scope to SSE, push and job admission | Revoke during live stream, JSON catch-up, push retry and job publication. No later authorized delivery. | B4, B11–B12, C2 |
| 08 | Ship roster and incident switcher, then coordinated cutover | Empty state, overlapping areas, pending offer, deep link and offline replay obey 02 in both languages. Drain legacy paths before activation. | W1–W8, M2, M4 |
| 09 | Agree I5 trial budgets and generate batch contracts | Replay sample receipts and typed events on both clients. Reject conflicting idempotency keys. | C1–C4, B2, B5 |
| 10 | Add batch, file and part ledger with RLS | Concurrent reservations cannot overspend. Reject parent swaps and stale part generations. | D1–D5, B6–B8 |
| 11 | Implement direct resumable upload control | Interrupt single and multipart transfers, expire signatures and reselect files. Verify only missing parts transfer and cancellation releases reservations. | B5–B7, B14 |
| 12 | Build isolated archive and scanning stage | All hostile fixtures in 08 fail closed. Clean sibling files survive ordinary media rejection. | B7, X1–X4 |
| 13 | Normalize metadata and group flights | Replay shuffled inputs, missing GPS, contradictory thermal tags and separate clocks. Verify deterministic reasons and scoped duplicates. | B7, D3, T1 |
| 14 | Store immutable plan, dependencies and attempts | Reject cycles, cross-run edges and stale revisions. Concurrent Analyze produces one parent and one set of ready steps. | B5, B11, D2–D4 |
| 15 | Connect scheduler, cancellation and progress | Kill after claim and after write. Reclaim once, fence late completion and show partial failure with unaffected branches intact. | B10–B12, C2 |
| 16 | Add precomputed import and layer registration | With network dispatch off, verify mosaic, terrain and tiles independently. Reject bad CRS or external tile links. | B7, W7, D5 |
| 17 | Implement video sampling and task input selection | Assert frame order, sample cap and modality-specific subsets. High-altitude test skips person detection. | B7, B11, A5 |
| 18 | Add capability gates and proposal review | Disable all models and observe no inference. With I6 and a test adapter, release only compatible work once. Rejected proposals never affect operations. | C3, A3–A6 |
| 19 | Web folder picker, tray and preflight | Run 03 fixture by keyboard in both languages. Recover after reload and stale summary. | W1–W6, W8–W11 |
| 20 | Pipeline, map and review panels | Replay a cursor gap, inspect provenance, retry one failure and confirm one proposal. Verify viewport limits. | W4, W7–W8, W12, A6 |
| 21 | Mobile status and selected uploads | Reconnect as a different user. Verify no leaked files, stale command replay or blocked SOS. | M1–M5, C4 |
| 22 | Capacity and cleanup rehearsal | Measure memory, disk, queue age, read latency and SOS under load. Require B13 thresholds and deletion evidence before raising limits. | B6, B13, D6 |
| 23 | Optional I4 adapter after default path passes | Reconcile lost submission response, revoke in flight and recover via precomputed products with no duplicate publication. | B10–B11, D6 |

## Release boundaries

- Deploy steps 03–08 as a coordinated access release. Prepare the owner migration at 04 and activate it only with compatible services and clients. Keep a deny-by-default maintenance path for rollback.
- Demonstrate steps 09–22 with the processor disabled, supplied products and no approved models. Record measured ceilings separately. Never use fabricated detections to complete the demonstration.
- Enable step 23 only for approved incidents. On rollback stop new admissions, drain or cancel leases, reconcile external receipts and retain audit history. Keep legacy manual ingest subject to the new access rules.
