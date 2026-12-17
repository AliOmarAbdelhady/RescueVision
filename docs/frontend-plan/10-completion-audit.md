# Console and mobile completion audit

This source review compares dev `3d1601f` with [the screen register](02-screens.md), [section 3.3, tables 3-45 and 3-46](../documentation/chapter5/section_3_3.md), and [the diagram sources](../documentation/chapter5/figures/src/). Figures 5-12 and 5-16a–e define navigation and actors. Figures 5-17–21 and 5-24 describe the sequences. Figures 5-22–23 define the state transitions below. The reserved illustrations add no separate destinations.

PRs identify implementation evidence, not a live acceptance run. Web modules are under [web features](../../frontend/apps/web/src/features/) and field and citizen modules under [mobile features](../../frontend/apps/mobile/src/features/). “No” permits client work subject to the merged contract. A named dependency still needs a producer, API, deployment or device. “Yes” applies only to the action named in [the refusal register](05-gaps.md).

| Screen | Documented flow | Built (PR) | Missing or partial | Owner-blocked? |
|---|---|---|---|---|
| w0 Account | Staff entry, UC-16, UC-18 → w1 | account, invite, recovery and MFA #55, #138–139, #165 | Verify live delivery and cookie flow | No |
| w1 Incidents | UC-01, UC-12 declare, respond, select incident and reach reports or admin | incidents, manage and inbox #57, #61, #77, #145 | Invitation only, no join-request API. Support cannot self-withdraw | Yes OD-11 for withdrawal |
| w2 Map | UC-12 zones, layers, legend and shared 2D/3D selection | presets, zone map, independent road, route, hazard, case and building views #62, #78, #106, #113, #124, #149, #164, #201 | Combine layers and selection, add detection overlay, consume PMTiles basemap and orthomosaic, extrude supplied building heights and render prepared OpenDroneMap 3D Tiles in browser per DEC-06. #191–192 downloads are separate. Positions and SOS absent from preset | No, needs assets and preset support |
| w2 Capture | UC-02 upload → register → analyze → refresh or retry (5-21) | captures, multipart, rasters and jobs #186–188, #194–195 | GPS correction/exclusion refused. Verify interrupted recovery and live outputs | Yes OD-25 for correction/exclusion |
| w2 Buildings | UC-03 import, compare evidence, review grade and estimate | building inventory, edit, import, review and ranges #201–207 | Field proposals refused. Live model evidence pending | Yes OD-26 for proposal |
| w2 Roads and assets | UC-07, UC-14 import roads, observe conditions, record hazard and power | roads, import job, hazards and assets #112–115, #117–119, #148–149 | Utility feed absent. Field effects differ from analyst path | Yes OD-37, OD-01, OD-30 |
| w2 History | UC-15 select source and inspect similar scene | similar #212 | Scene vectors only. Building embeddings need a producer | No |
| w3 Detection | UC-05 inspect crop, box, confidence and uncertainty, decide | evidence and authorized original #196–197 | No crop endpoint or uncertainty circle on map. Confirmation and dismissal refused | Yes OD-07 for review |
| w3 Tracks | UC-06 stationary warning → inspect last sighting → check duplicates → create case (5-17) | evidence and manual conversion #196–198 | No stationary event. Never infer it from age. Keep explicit duplicate override | No, producer needed |
| w4 Cases | UC-06, UC-11 verify, assign, follow timeline and enter planner (5-18) | cases, decisions, correction, map #161–164 | Assigned mission ID displayed without a direct planner handoff | No |
| w4 Intake | UC-10 compare citizen photo and nearby cases, link, create, reject or mark duplicate | intake #167–170 | Hazard and road conversion refused | Yes OD-31 |
| w5 Planner | UC-04 vehicle and destination → compare alternatives → confirm or replan (5-19) | routes, planner and route map #121–124 | 3D comparison missing. Verify closure while guidance is open and stale alternatives during refresh | No |
| w6 Dispatch | UC-11, UC-13 assign teams, monitor cases and positions, acknowledge and resolve SOS | missions, assignments, positions and SOS #63–64, #67, #109, #142, #215 | Panels separate. Verify board-to-case navigation and five-minute age changes without fresh fixes | No |
| w7 Alerts | UC-07, UC-14 flood → rule → closures and invalidation → response (5-20, 5-24) | incident alerts, source IDs, conservative power, affected roads and bounds #120, #150 | Banner scrolls away. Outside incident detail needs authorized aggregate API. Show danger geometry when supplied. Overlap and reopening remain server decisions | No for visibility. Yes OD-01/12 for responder flood/photo |
| w8 Reports | UC-08 freeze figures, review, publish, choose recipients, export PDF | reports, actions, share and PDF #208–211 | Analyst edit/submit and some export roles refused. Geographic PDF and global shared discovery need backend support | Yes OD-03, OD-06 for restricted roles |
| w9 Directory | UC-16, UC-18 agencies, staff, teams, vehicles, facilities and audit | admin #59–60, #131–133, #151, #183, #185 | Agency managers perform team writes. Platform writes refused | Yes OD-10 |
| w9 Moderation | UC-10 unmatched requests, UC-17 citizen history and blocking | intake refusal notices #167–170 | No working unmatched queue, moderation or unblock actions | Yes OD-04, OD-05 |
| w9 Configuration | UC-19, UC-20 models, rules and UC-03 cost profiles | rules, model review/activation and prices #184, #190, #205 | Activation accepts ID only. Atomic digest check needs contract support | No |
| m0 Staff | UC-09 sign in, MFA, device and profile → m1 | auth, credentials, device #56, #110, #140, #165 | Verify secure restoration and revoke on device | No |
| m1 Missions | UC-09, UC-11 accept or decline, inbox, enter m2 or m5 | mine, answer and inbox #65, #111, #125–130, #144, #152 | Neutral route-change notice needs current read. Push delivery needs provider | No for UI |
| m2 Mission | UC-04, UC-07, UC-09 view route, shift map, hazards and invalidation | foreground position and ordered route segments #108, #123 | No field map, road/zone/hazard layers or persistent compound alert detail. No shift authority or offline pack API. Recheck invalidation on resume | No |
| m3 Case | UC-06, UC-09 assigned cases, START triage, notes, evidence, outcome | cases, changes, timeline #171–178, #180 | Verify interrupted replay and loss of assignment on hardware | No |
| m4 Field report | UC-03, UC-07, UC-09 queue people, hazard, road or building observations | field case outbox and reports #181–182 | Missing field forms and refusal context for hazard, road and building. Never treat a denied action as sent | No for context. Yes OD-01, OD-12, OD-30, OD-26 for effects |
| m5 SOS | UC-13 send directly from m1, see unsent status and receipt | queue, panel and optional accepted photo #66, #107, #143, #146–147, #166 | Cold offline start lacks incident authority. Add aggregate pending count and verify restart between save, send and receipt. SQLite sandbox lacks encryption | No, needs device evidence |
| c0 Citizen entry | UC-10 phone proof, language, separate session and logout | citizen auth #154–155, #157 | Existing accounts only. SMS delivery depends on provider | Yes OD-09 for registration |
| c1 Help | UC-10 type, location and photo → submit | help, outbox and media #156, #159–160, storage fix #216 | Browser adapters covered uploads. Native picker and interrupted send pending | No |
| c2 Status | UC-10 own requests, pending verification and rejection reason | history #158 | Check on-device account switch and refresh | No |

## State transitions and implementation differences

| Diagram and surface | Documented transitions | Implementation and remaining constraints |
|---|---|---|
| 5-22 cases, w3/w4/m3 | DETECTED → VERIFIED or FALSE_ALARM. Verified requests and field reports enter VERIFIED. VERIFIED → ASSIGNED → EN_ROUTE → ON_SCENE → DECEASED or RESCUED → TRANSPORTED | #162, #176–177, #198 separate conversion, verification and assignment. Follow returned status over the direct VERIFIED insert in 5-17. Record receiving facility on transport, even though 5-18 shows it at rescue. |
| 5-22 missions, w6/m1/m2 | PLANNED → ASSIGNED → IN_PROGRESS → COMPLETED. Cancel from PLANNED or ASSIGNED | #63–65, #125–130 also allow reasoned cancellation from IN_PROGRESS per INC-18. Assignment response is separate. Remove actions on release or denial. |
| 5-23 alerts, w7/m2 | ACTIVE → ACKNOWLEDGED. Either open state → RESOLVED or FALSE_ALARM | #120 separates acknowledgment and closure. Refresh affected routes and roads after resolution. A second alert may still block a road. Field visibility remains partial. |
| 5-23 reports, w8 | DRAFT → PENDING_APPROVAL → APPROVED → PUBLISHED. Return PENDING_APPROVAL → DRAFT with note | #208–211 separate review, publication and sharing. OD-03 restricts draft changes. Job completion cannot approve a report. |

## Verification order

1. Keep selected incident warnings visible. Use a paginated authorized summary once available for other screens. Avoid one request per incident.
2. Exercise stale route suppression and offline replay, then close the navigation, map and field gaps above. Check every changed read in English and Arabic across allowed, denied, loading, empty, failed and stale responses.
3. Record axe, keyboard, RTL, W7 frame and W9 bundle and interaction measurements against [the roadmap](07-roadmap.md). FR-07/TB-01 remains owner-only. Keep native restart, large Arabic text and the 30-minute device shift separate from browser results.
