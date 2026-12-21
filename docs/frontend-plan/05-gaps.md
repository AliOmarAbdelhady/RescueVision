# 05 · Refusals, missing capabilities and backend answers

Updated on 19 December 2026 after Contract 2 (`6287c1a`) implemented the owner-approved decisions (OD-01..07, 09..12, 25, 26, 30, 31, 33, 36, 37, 43) and Contract 3 (`06ed93e`) published the 18 bulk ingest routes. [Source key](README.md) and [operation register](01-operations.md) apply.

The fourteen `*_owner_required` and `agency_team_manager_required` refusals were removed in `6287c1a` and replaced with real client workflows (`8c2284e`, `1890ee2`, `7e583d3`, `7cbe25b`, `2497e15`, `b6b1ed9`):
- **OD-01, OD-12**: `hazard.report` holders report hazards with optional verified `HAZARD_PHOTO` uploads on web and mobile and view hazard photos in web detail.
- **OD-03, OD-06**: `report.generate` holders edit draft commentary (without title when lacking `report.approve`), submit drafts, and queue PDF exports.
- **OD-04, OD-05**: Platform admins with `citizen.block` triage unmatched citizen requests, inspect citizen request history, and block/unblock citizens in the Administration panel.
- **OD-07**: `case.verify` holders review person detections (`CONFIRMED`/`REJECTED` with optional note).
- **OD-09**: Unregistered phones sign in through citizen OTP; blocked accounts remain denied (`citizen_blocked`).
- **OD-10**: Platform admins filter teams and vehicles by `agency_id` and create them with a required `agency_id` picker.
- **OD-11**: Active support commanders withdraw their own agency from an incident; the lead agency cannot withdraw itself (`incident_lead_cannot_withdraw`).
- **OD-25**: `imagery.upload` holders fill missing image positions and exclude images before analysis.
- **OD-26**: `assessment.propose` holders propose building damage grades on web and mobile (pending manual review).
- **OD-30**: `hazard.report` holders submit road observations on non-hazard-closed segments on web and mobile.
- **OD-31**: `case.verify` holders convert citizen requests into `HAZARD` or `ROAD_OBSERVATION` outcomes.

Remaining non-frontend or enforcement-only OD items:

| OD | Status and client rule | Expected code |
|---|---|---|
| 33, 36 | Database enforcement only (`cases` building-incident check, report authorship/sharing guards). Keep building choices incident-scoped and recheck report snapshots before mutations. | — |
| 37 | Utility power feed (`HZ-09`) is server-side only with HMAC-signed operator keys. No utility credentials or simulator in frontend. | `utility_signature_invalid`, `utility_asset_not_owned` |
| 43 | Historical or nonparticipating writes and declined/released assignment access remain refused by database and API scope. Re-read scope and stop queued work. | `incident_read_only` or scoped 404 (`mission_not_found`) |

## Replies on missing operations

The backend worker answered the screen and event questions in `msg_1241e089c7e2` and discovery and media questions in `msg_bb7a367f3860`. Absence checks use the entire M paths section (13602–27127) and E payloads (151–910).

| Screen need | Backend answer and frontend consequence |
|---|---|
| w0 / m0 second factor | Merged #90 added ID-02/10/11 and changed login. #138, #139 and #140 implemented the [challenge flow](03-client.md) (M identity/router/__init__.py:235–236,334–360) |
| w9 model activation | The console rechecks IMG-16 and supplies X-Model-Revision to IMG-19. The server compares the reviewed evidence while holding the task and candidate locks. Stale requests return 409 conflict. |
| w1 overlapping incident | No join request. Use invitation and response only, INC-06/07 (S `incidents/router/__init__.py:66–71`, catalogue:529) |
| w2 / m2 offline packs, tile streaming and shifts | No pack or shift API. IMG-10 signs packaged products including 3D. Use the bounded range reader for a selected prepared tile or small RGB orthomosaic (#260, #262, #265). Keep positions in the foreground until shift authority exists (S `imagery/router/__init__.py:306–315`, catalogue:673) |
| w2 / w7 hazard, asset and alert bounds | #116 and #135 publish CSV bbox. In #149 HZ-01 and HZ-05 share optional bounds on the hazards panel. In #150 HZ-10 offers read-only area results beside incident-wide warnings. |
| w2 road imports | Merged #82 provides IMG-14 and IMG-15. #115 and #148 cover RD-05, scoped job status and the replacement after a confirmed retry. Verify HTTPS storage reachability and cross-origin PUT through Caddy. |
| w4 case notes | CS-16 has no discriminator for system notes. cases/service.py:236 writes case.details_updated as an ordinary NOTE. #161 preserves supplied text to avoid translating an identical authored note. |
| w3 detection crops and stationary event | The console zooms the authorized JPEG or PNG original to the validated CS-02 pixel box. It creates no separate photo. TIFF remains download-only. Configured workers emit track.stationary@1 with track_id for review. Recheck CS-05 freshness before display. #196 and #197 show the authorized original and box. Refetch on layer.available and focus (S catalogue:591–595, `jobs/vision.py:149–150`) |
| m1 / w9 route notifications | The catalogue covers both route creation and invalidation by a road closure. Both publish ROUTE_CHANGED with the same keys. #152 and #153 use neutral guidance. Refresh current mission and route status before travel. |
| w6 / w9 roster and m1 inbox | No dedicated change events. Refresh on focus, command or relevant mission invalidation. Production delivery unconfigured, so no guaranteed push (S `jobs/worker.py:364–369`) |
| c1 offline ownership | CIT-02 returns only a bearer and expiry. CIT-04 returns language and verification time without an opaque citizen ID. #155, #157 and #159 isolate work by proof without using the phone number as an actor ID. Keep cross-proof replay unavailable until a stable identity contract exists. |
| c0 / c2 verification and status | No production SMS adapter or citizen SSE. Production phone proof blocked. #158 refreshes CIT-09/10 on foreground and explicit request. No promised rejection message (S `main.py:78,119`, `citizens/service.py:64–77`, catalogue:606–608) |
| m4 / m5 media | Merged #91 allows an already accepted SOS_PHOTO at creation only. #146 and #147 cover creation. No post-send attachment route. OD-12 still blocks hazard photos (M `incidents/field_models.py:78–83,98–100`, `incidents/repository/field.py:130–146`). Worker corrected initial renewal advice. Replay pending creation, GET status only (`imagery/service/__init__.py:94–119`) |
| w8 recipients and PDF | RP-14 lists published reports shared with the current agency across incidents. Open RP-03 with the returned incident and report IDs. New snapshots include a frozen building coverage grid in PDF exports (S `reports/router.py:18–21,45–63`, `jobs/pdf.py:34–74`, catalogue:679–683) |
| w2 similar results | RP-12 returns matches synchronously. Feature off by default, 409 `task_disabled`. EMBED accepts optional building_id for one crop from a registered orthomosaic. Query RP-12 only after a successful job and require a historical vector corpus for matches (S `reports/router.py:114–116`, `reports/service.py:38–43`, catalogue:687) |

Recheck each dependency when its backend PR merges. Do not translate a permission refusal into a missing feature, implement a client-side workaround for an owner decision, or expose secret-bearing integrations.

## Frontend follow-ups from shipped slices

The remaining work depends on native verification, deployment or new contract support.

| Slice | Gap | Next step |
|---|---|---|
| 14b | In #66 and #107 explicit sign-out warns about pending work and purges the actor’s queue. The disk restart test in #274 checks interrupted field and citizen claims across a reopen. The SQLCipher queue upgrade requires a rebuilt client and device verification. Cold start needs a successful profile and incident read before a new SOS can be queued. | Verify a native build and design a bounded offline incident cache with reauthorization. Run the [native migration and key-loss checks](../../frontend/apps/mobile/src/services/README.md#encrypted-field-and-citizen-queue) before release. |
| 16b | The map supports zones, roads, active routes, hazards, cases and building damage (#106, #113, #124, #149, #164, #201). #272 combines three authorized RP-13 layers. #271 adds selected field context to the native route. ID-14 has no SOS layer. | Caddy serves the optional public raster at `/maps/basemap.pmtiles` when provisioned (DEPLOY.md). Keep SOS in the dispatch panel until the preset supports it. |
| 17 | ID-14 Layout.layers excludes positions and no position seed is planned (identity/router/admin.py lines 401–410). There is no shift authority. | #108 keeps INC-23 user-initiated in the foreground. #109 provides bounded INC-24 and INC-25 reads in the incident panel. Keep map positions and background tracking unavailable. |

### Assigned case discovery

CS-07 has no mission filter. Dispatch #269 matches the selected mission
against loaded pages and keeps pagination available. An empty match on
a partial list cannot establish that the mission has no cases.

### Report decision preconditions

RP-03 omits the authoring agency. The console checks participation, role, grants and a fresh matching snapshot. RP-04–09 also compare X-Report-Revision under the report lock and remain authoritative for agency denial and state conflicts.

### Incident alert visibility

The selected incident keeps the first active warning in view while staff scroll, with a keyboard action back to the full list. It shares the unfiltered HZ-10 query, marks failed refreshes stale and hides denied data. Outside detail the console pins HZ-17 (#230), a paginated feed of active warnings across authorized incidents. It refreshes every 30 seconds in the foreground and on focus. Inside detail the feed remains available above the inbox while HZ-10 owns the sticky position. Only fresh rows open incidents. Decisions stay in incident detail.
