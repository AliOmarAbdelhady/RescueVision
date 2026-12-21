# 02 · Screens and human decisions

Use [operation IDs](01-operations.md) for exact methods, readiness and keys. The last column names [event groups](03-client.md) on EV-01. A dash means refresh by command, focus or explicit reload. Always include **Scope** when an incident is open. Global lists refresh on focus even with a stream. A screen is a navigation destination, and its drawers share the same incident context.

Screen and UC numbers follow [fig5-12](../documentation/chapter5/figures/src/fig5-12_screenmap.puml), figures 5-16a–e and [catalogue coverage](../backend-plan/03-api-catalogue.md#coverage-by-use-case-and-screen). Figures 5-17–21 supply the sequences, 5-22/23 the state diagrams and 5-24 the rule activity. These are design targets as in [team plan](../team-plan/person5_plan.md#334-user-interface-design). When they disagree with implementation, use the register and [gaps](05-gaps.md).

C = commander, A = analyst, F = field responder, G = agency admin, P = platform admin, U = citizen. These are intended audiences. Intersect actions with ID-08 permissions, resource scope and server decisions. Never grant operational access based on P alone (S `database/seed/01_reference_data.sql:42–62`, `identity/router/__init__.py:103–110`, `core/access.py:134–157`).

## Web console

| Screen and audience | UC | Operations | Events |
|---|---|---|---|
| w0 Sign in, invite, reset and account · C A G P | staff entry, 16, 18 | ID-01,04–09. ID-02,10–11 with M | – |
| w1 Incident list and invitations · C A G, C manages | 01,12 | ID-08,14,16, INC-01–08,30–31, ACC-01–06 | Scope when selected |
| w2 Incident map, zone editor and accessible list · C A G | 12 | INC-03,09–13,24–25,27, IMG-10,24, BLD-01,12, RD-01, CS-01,04,07, HZ-01,05,10, RT-03, RP-13 | Scope, Field, Mission, Cases, Danger, Routes, Analysis |
| w2 Capture, imports and jobs · A | 02 | IMG-01–16,20–24, RD-05, BLD-03 | Analysis |
| w2 Building evidence and cost · A C, imports and edits by authorized staff | 03 | BLD-01–08,10–14, IMG-07,10 | Analysis |
| w2 Roads, hazard and utility assets · A C | 07,14 | RD-01–04, HZ-01–08. HZ-09 is integration-only | Danger, Routes |
| w2 Similar history · A | 15 | RP-12, IMG-07,12–14, BLD-04, INC-03 | Analysis |
| w3 Detection and track review · A C | 05,06 | CS-01–07, IMG-07, CIT-14–15 | Analysis, Cases |
| w4 Assistance queue and detail · A C | 06,11 | CS-07,10–18, INC-13,16, CIT-13 | Cases, Mission |
| w4 Citizen intake and duplicate review · A C | 10 | CIT-13–18, CS-07,10 | Cases |
| w5 Route alternatives and confirmation · A C | 04 | ID-32, INC-13,16, RD-01–03, CS-07,18, RT-01–04 | Routes, Danger, Mission |
| w6 Response board, assignments, history and SOS · C, read panels for A | 11,13 | ID-19,25,28,32, INC-13,15–20,22,24–25,27–31, CS-07,13 | Mission, Field, Cases |
| w7 Persistent alert banner and detail · C A, C decides | 07,14 | HZ-03,05,08,10–13, RD-01–02, RT-03–04 | Danger, Routes |
| w8 Reports, review, sharing and PDF · A C G | 08 | RP-01–11, IMG-14, ID-16 | Reports, Analysis |
| w9 Agencies, people, audit, teams and facilities · G own agency, P platform | 16,18 | ID-15–35, ID-A, ID-B, CS-18–20 | – |
| w9 Unmatched intake and moderation · P | 10,17 | CIT-19–23 | – |
| w9 Models and rules · P, cost profiles · A | 19,20,03 | IMG-16–19, HZ-14–16, BLD-13–16 | – |

## Expo development build

Keep separate staff and citizen navigation groups, providers, storage and deep-link guards. Never forward a staff session into the citizen group. The field shell keeps SOS reachable through map, form and connection failures.

| Screen and audience | UC | Operations | Events |
|---|---|---|---|
| m0 Staff sign-in, device, profile · F | 09 | ID-01,03–09,12–14. ID-02,10–11 with M | – |
| m1 My missions, assignment response and inbox · F | 09,11 | INC-14,16,21,30–31, CS-08 | Mission, Cases |
| m2 Mission detail, shift map and route · F | 04,07,09 | INC-03,09,16,18–19,23, CS-08, RT-05, RD-01, HZ-01,10–11 | Mission, Danger, Routes, Cases |
| m3 Assigned case and START triage · F | 06,09 | CS-08,10–11,14–18, CIT-11–13,25 | Cases, Mission |
| m4 Field report and outbox · F | 03,07,09 | CS-09, CIT-11–12,25, HZ-02, RD-01,04, BLD-01,09 | Cases, Danger, Analysis |
| m5 SOS and receipt · F | 13 | INC-26,27, optional previously accepted CIT-11–12,25 | Field |
| c0 Phone proof, language and logout · U | 10 | CIT-01–05 | – |
| c1 Help type, location and photo · U | 10 | CIT-06–08,24 | – |
| c2 Own requests, status and rejection reason · U | 10 | CIT-09–10 | – |

## Decision boundaries and transitions

- **w2 / w3 (A6).** Show model version, provenance when supplied, time, missing evidence and uncertainty. Mark proposals pending. Never infer a grade from a palette. Compare imagery and require an explicit review choice. Corrections and rejections need a reason. Show a missing estimate separately from a committed review. Only show a cost with returned currency, assumptions and range (S catalogue:656–669). A completed job only refreshes evidence.
- On w3 show bounding box, sighting age, path and nearby requests. Never label a person stationary from a stale fix. Keep detection review refusal separate from manual track conversion. Require a human to select the track, check existing cases, enter count and confirm CS-06. Require a second explicit decision for a nearby duplicate override. Keep verification, dismissal and mission assignment separate. Respect rejected-only tracks and existing links (S catalogue:589–595,624–628, `cases/service.py:322–345`).
- **w2 similarity and w9 models (A6).** A human chooses one source and opens a reference. Never transfer assessments or assignments from similarity. Separate registration, metric review and activation with a named version and digest confirmation. Keep unavailable tasks disabled (S catalogue:644–654,685–687).
- **w4 / m3.** Compare incoming reports with open cases before creating, linking, marking duplicate or rejecting with a reason. Show returned status. Track assignment, en route, on scene and outcome in the timeline. Treat RESCUED as closed with only later TRANSPORTED to a receiving facility allowed (S catalogue:606–616,630–636).
- **w5–w7 / m2.** Show blockers when no route exists. A person selects rank and confirms. On conflict discard alternatives and replan. An invalidation immediately suppresses guidance. Display unknown power conservatively, show affected segments, separate acknowledgement from resolution, and reload closures after resolution because alerts overlap. A suspected AI hazard requires human confirmation. Never recompute hazard rules or reopen roads on the device (S catalogue:564–580, `hazards/service.py:118–130,184–205`).
- **w6 / m1.** Keep assignment acceptance and decline separate from mission progression. Refresh history after each decision. INC-18 also permits authorized cancellation from IN_PROGRESS with a reason (merged `incidents/service/missions.py:76–85`). Figure 5-22 omits this edge. Preserve the server rule pending report reconciliation. Reconcile cancellation or release before further work and remove stale actions on denial (S `incidents/service/missions.py:221–266`).
- **w8 (A6).** Review frozen totals, unclassified counts, pending assessments and source gaps. Require separate submit, return with note or approve, publish and recipient confirmation. Discard old PDF links on lifecycle changes. Never auto-publish from job completion (S catalogue:675–683).
