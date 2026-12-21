# 01 · Operation register

Every path below follows `/api/v1`. IDs are shorthand for these exact operations throughout the plan. ID-A and ID-B are local aliases for two additional operations. Ranges include both ends.

- **Merged** means the exact method and path exist in the checked-in OpenAPI document. The register covers 222 operations across 184 paths. 43 operations declare an Idempotency-Key header. Recheck request variants, roles and event versions independently after each rebase.
- **#** cites an introducing PR where recorded. **R** denotes a refusal for the action or a subset of callers. See [05](05-gaps.md) for owner decisions including OD-43.
- **O** and **Key** point to the method and Idempotency-Key in merged OpenAPI. A dash excludes automatic replay. Human decisions always require explicit interaction.

| ID | Method and path | Availability | O line | Key |
|---|---|---|---:|---:|
| ID-01 | `POST /auth/login` | Merged #28 66d05a3:456 | 18378 | – |
| ID-02 | `POST /auth/mfa/verify` | Merged | 18488 | – |
| ID-03 | `POST /auth/refresh` | Merged #28 66d05a3:611 | 18627 | – |
| ID-04 | `POST /auth/logout` | Merged #28 66d05a3:497 | 18437 | – |
| ID-05 | `POST /auth/invitations/accept` | Merged #28 66d05a3:422 | 18334 | – |
| ID-06 | `POST /auth/password-reset/request` | Merged #28 66d05a3:572 | 18583 | – |
| ID-07 | `POST /auth/password-reset/confirm` | Merged #28 66d05a3:538 | 18539 | – |
| ID-08 | `GET /me` | Merged #28 66d05a3:652 | 33012 | – |
| ID-09 | `PATCH /me` | Merged #28 66d05a3:671 | 33041 | – |
| ID-10 | `POST /me/mfa/enroll` | Merged | 33548 | – |
| ID-11 | `POST /me/mfa/confirm` | Merged | 33497 | – |
| ID-12 | `POST /me/devices` | Merged #42 ba00baa:7403 | 33209 | 33215 |
| ID-13 | `DELETE /me/devices/{device_id}` | Merged #42 ba00baa:7474 | 33290 | – |
| ID-14 | `GET /view-presets/current` | Merged #40 c63126c:8365 | 35630 | – |
| ID-15 | `GET /roles` | Merged #34 76edc34:2264 | 34296 | – |
| ID-16 | `GET /agencies` | Merged #34 76edc34:1652 | 17906 | – |
| ID-17 | `POST /admin/agencies` | Merged #34 76edc34:1440 | 16991 | – |
| ID-18 | `PATCH /agencies/{agency_id}` | Merged #34 76edc34:1808 | 18082 | – |
| ID-19 | `GET /users` | Merged #34 76edc34:2285 | 34882 | – |
| ID-20 | `GET /users/{user_id}` | Merged #34 76edc34:2458 | 35093 | – |
| ID-21 | `POST /users` | Merged #34 76edc34:2417 | 35042 | – |
| ID-22 | `PATCH /users/{user_id}` | Merged #34 76edc34:2499 | 35144 | – |
| ID-23 | `POST /users/{user_id}/suspend` | Merged #34 76edc34:2638 | 35313 | – |
| ID-24 | `POST /users/{user_id}/reactivate` | Merged #34 76edc34:2595 | 35260 | – |
| ID-25 | `GET /teams` | Merged #35 5263257:2893 | 34327 | – |
| ID-26 | `POST /teams` | Merged #35 5263257:3016 (6287c1a) | 34460 | – |
| ID-27 | `PATCH /teams/{team_id}` | Merged #35 5263257:3057 (6287c1a) | 34511 | – |
| ID-28 | `GET /teams/{team_id}/members` | Merged #35 5263257:3110 | 34574 | – |
| ID-29 | `POST /teams/{team_id}/members` | Merged #35 5263257:3191 (6287c1a) | 34665 | – |
| ID-30 | `PATCH /teams/{team_id}/members/{user_id}` | Merged #35 5263257:3255 (6287c1a) | 34746 | – |
| ID-31 | `POST /teams/{team_id}/members/{user_id}/remove` | Merged #35 5263257:3318 (6287c1a) | 34819 | – |
| ID-32 | `GET /vehicles` | Merged #35 5263257:3767 | 35366 | – |
| ID-33 | `POST /vehicles` | Merged #35 5263257:3907 (6287c1a) | 35516 | – |
| ID-34 | `PATCH /vehicles/{vehicle_id}` | Merged #35 5263257:3948 (6287c1a) | 35567 | – |
| ID-35 | `GET /admin/audit-log` | Merged #34 76edc34:1481 | 17226 | – |
| INC-01 | `GET /incidents` | Merged #36 ce9177e:3391 | 19945 | – |
| INC-02 | `POST /incidents` | Merged #36 ce9177e:3536 | 20118 | – |
| INC-03 | `GET /incidents/{incident_id}` | Merged #36 ce9177e:3577 | 20169 | – |
| INC-04 | `PATCH /incidents/{incident_id}` | Merged #36 ce9177e:3648 | 20250 | – |
| INC-05 | `POST /incidents/{incident_id}/status` | Merged #36 ce9177e:3973 | 32274 | – |
| INC-06 | `POST /incidents/{incident_id}/agencies` | Merged #36 ce9177e:3701 | 20313 | – |
| INC-07 | `POST /incidents/{incident_id}/invitations/respond` | Merged #36 ce9177e:3920 | 28236 | – |
| INC-08 | `POST /incidents/{incident_id}/agencies/{agency_id}/withdraw` | Merged #36 ce9177e:3754 (6287c1a) | 20376 | – |
| INC-09 | `GET /incidents/{incident_id}/zones` | Merged #36 ce9177e:4026 | 32622 | – |
| INC-10 | `POST /incidents/{incident_id}/zones` | Merged #36 ce9177e:4137 | 32743 | – |
| INC-11 | `PATCH /incidents/{incident_id}/zones/{zone_id}` | Merged #36 ce9177e:4241 | 32867 | – |
| INC-12 | `DELETE /incidents/{incident_id}/zones/{zone_id}` | Merged #36 ce9177e:4190 | 32806 | – |
| INC-13 | `GET /incidents/{incident_id}/missions` | Merged #37 b8a5f0a:4768 | 28776 | – |
| INC-14 | `GET /me/missions` | Merged #37 b8a5f0a:5901 | 33579 | – |
| INC-15 | `POST /incidents/{incident_id}/missions` | Merged #37 b8a5f0a:4932 | 28950 | – |
| INC-16 | `GET /incidents/{incident_id}/missions/{mission_id}` | Merged #37 b8a5f0a:4985 | 29013 | – |
| INC-17 | `PATCH /incidents/{incident_id}/missions/{mission_id}` | Merged #37 b8a5f0a:5066 | 29104 | – |
| INC-18 | `POST /incidents/{incident_id}/missions/{mission_id}/status` | Merged #37 b8a5f0a:5429 | 29517 | 29543 |
| INC-19 | `GET /incidents/{incident_id}/missions/{mission_id}/history` | Merged #37 b8a5f0a:5346 | 29424 | – |
| INC-20 | `POST /incidents/{incident_id}/missions/{mission_id}/assignments` | Merged #37 b8a5f0a:5129 | 29177 | – |
| INC-21 | `POST /incidents/{incident_id}/missions/{mission_id}/assignments/{assignment_id}/respond` | Merged #37 b8a5f0a:5255 | 29323 | 29359 |
| INC-22 | `POST /incidents/{incident_id}/missions/{mission_id}/assignments/{assignment_id}/release` | Merged #37 b8a5f0a:5192 | 29250 | – |
| INC-23 | `POST /incidents/{incident_id}/positions` | Merged #39 9efc924:6038 | 29608 | 29624 |
| INC-24 | `GET /incidents/{incident_id}/positions/latest` | Merged #39 9efc924:6236 | 29826 | – |
| INC-25 | `GET /incidents/{incident_id}/positions/history` | Merged #39 9efc924:6109 | 29689 | – |
| INC-26 | `POST /incidents/{incident_id}/sos` | Merged #39 9efc924:6445 | 32057 | 32073 |
| INC-27 | `GET /incidents/{incident_id}/sos` | Merged #39 9efc924:6353 | 31955 | – |
| INC-28 | `POST /incidents/{incident_id}/sos/{sos_id}/acknowledge` | Merged #39 9efc924:6516 | 32138 | – |
| INC-29 | `POST /incidents/{incident_id}/sos/{sos_id}/resolve` | Merged #39 9efc924:6569 | 32201 | – |
| INC-30 | `GET /me/notifications` | Merged #42 ba00baa:7620 | 33745 | – |
| INC-31 | `POST /me/notifications/read` | Merged #42 ba00baa:7734 | 33869 | – |
| IMG-01 | `GET /incidents/{incident_id}/capture-sessions` | Merged | 22180 | – |
| IMG-02 | `POST /incidents/{incident_id}/capture-sessions` | Merged | 22325 | – |
| IMG-03 | `GET /incidents/{incident_id}/capture-sessions/{session_id}` | Merged | 22388 | – |
| IMG-04 | `POST /incidents/{incident_id}/capture-sessions/{session_id}/upload-intents` | Merged #43 42be92c:5858 | 22701 | 22727 |
| IMG-05 | `POST /incidents/{incident_id}/capture-sessions/{session_id}/upload-intents/{intent_id}/complete` | Merged #43 42be92c:6002 | 22865 | 22901 |
| IMG-06 | `GET /incidents/{incident_id}/capture-sessions/{session_id}/images` | Merged | 22451 | – |
| IMG-07 | `GET /incidents/{incident_id}/images/{image_id}` | Merged | 25508 | – |
| IMG-08 | `PATCH /incidents/{incident_id}/images/{image_id}/location` | Merged 6287c1a | 25581 | – |
| IMG-09 | `DELETE /incidents/{incident_id}/images/{image_id}` | Merged 6287c1a | 25447 | – |
| IMG-10 | `GET /incidents/{incident_id}/rasters` | Merged | 29953 | – |
| IMG-11 | `POST /incidents/{incident_id}/capture-sessions/{session_id}/rasters/register` | Merged | 22610 | 22636 |
| IMG-12 | `POST /incidents/{incident_id}/jobs` | Merged | 28445 | 28461 |
| IMG-13 | `GET /incidents/{incident_id}/jobs` | Merged | 28299 | – |
| IMG-14 | `GET /incidents/{incident_id}/jobs/{job_id}` | Merged | 28526 | – |
| IMG-15 | `POST /incidents/{incident_id}/jobs/{job_id}/retry` | Merged | 28589 | 28615 |
| IMG-16 | `GET /ai-models` | Merged | 18145 | – |
| IMG-17 | `POST /admin/ai-models` | Merged | 17042 | – |
| IMG-18 | `PATCH /admin/ai-models/{model_id}` | Merged | 17093 | – |
| IMG-19 | `POST /admin/ai-models/{model_id}/activate` | Merged | 17156 | – |
| IMG-20 | `GET /incidents/{incident_id}/capture-sessions/{session_id}/upload-intents/{intent_id}` | Merged #43 42be92c:5939 | 22792 | – |
| IMG-21 | `POST /incidents/{incident_id}/import-upload-intents` | Merged #43 42be92c:6206 | 25654 | 25670 |
| IMG-22 | `POST /incidents/{incident_id}/import-upload-intents/{intent_id}/complete` | Merged #43 42be92c:6330 | 25798 | 25824 |
| IMG-23 | `GET /incidents/{incident_id}/import-upload-intents/{intent_id}` | Merged #43 42be92c:6277 | 25735 | – |
| IMG-24 | `GET /incidents/{incident_id}/layers` | Merged | 28670 | – |
| IMG-25 | `GET /incidents/{incident_id}/map` | Merged #292 | 28723 | – |
| CIT-01 | `POST /citizen/auth/otp/request` | Merged | 18709 | – |
| CIT-02 | `POST /citizen/auth/otp/verify` | Merged 6287c1a | 18760 | – |
| CIT-03 | `POST /citizen/auth/logout` | Merged | 18678 | – |
| CIT-04 | `GET /citizen/me` | Merged | 18811 | – |
| CIT-05 | `PATCH /citizen/me` | Merged | 18840 | – |
| CIT-06 | `POST /citizen/media/upload-intents` | Merged | 18891 | 18897 |
| CIT-07 | `POST /citizen/media/upload-intents/{intent_id}/complete` | Merged | 19015 | 19031 |
| CIT-08 | `POST /citizen/requests` | Merged | 19191 | 19197 |
| CIT-09 | `GET /citizen/requests` | Merged | 19096 | – |
| CIT-10 | `GET /citizen/requests/{request_id}` | Merged | 19262 | – |
| CIT-11 | `POST /media/upload-intents` | Merged #43 42be92c:8563 | 33920 | 33926 |
| CIT-12 | `POST /media/upload-intents/{intent_id}/complete` | Merged #43 42be92c:8667 | 34044 | 34060 |
| CIT-13 | `GET /media/{media_id}/download-url` | Merged | 34125 | – |
| CIT-14 | `GET /incidents/{incident_id}/citizen-requests` | Merged | 23946 | – |
| CIT-15 | `GET /incidents/{incident_id}/citizen-requests/{request_id}` | Merged | 24099 | – |
| CIT-16 | `POST /incidents/{incident_id}/citizen-requests/{request_id}/verify` | Merged 6287c1a | 24308 | – |
| CIT-17 | `POST /incidents/{incident_id}/citizen-requests/{request_id}/reject` | Merged | 24235 | – |
| CIT-18 | `POST /incidents/{incident_id}/citizen-requests/{request_id}/duplicate` | Merged | 24162 | – |
| CIT-19 | `GET /admin/citizen-requests/unmatched` | Merged 6287c1a | 17407 | – |
| CIT-20 | `POST /admin/citizen-requests/{request_id}/triage` | Merged 6287c1a | 17505 | – |
| CIT-21 | `GET /admin/citizens/{citizen_id}/requests` | Merged 6287c1a | 17646 | – |
| CIT-22 | `POST /admin/citizens/{citizen_id}/block` | Merged 6287c1a | 17583 | – |
| CIT-23 | `POST /admin/citizens/{citizen_id}/unblock` | Merged 6287c1a | 17729 | – |
| CIT-24 | `GET /citizen/media/upload-intents/{intent_id}` | Merged | 18962 | – |
| CIT-25 | `GET /media/upload-intents/{intent_id}` | Merged #43 42be92c:8624 | 33991 | – |
| BLD-01 | `GET /incidents/{incident_id}/buildings` | Merged | 21211 | – |
| BLD-02 | `POST /incidents/{incident_id}/buildings` | Merged | 21404 | – |
| BLD-03 | `POST /incidents/{incident_id}/buildings/import` | Merged | 21467 | 21483 |
| BLD-04 | `GET /incidents/{incident_id}/buildings/{building_id}` | Merged | 21548 | – |
| BLD-05 | `PATCH /incidents/{incident_id}/buildings/{building_id}` | Merged | 21609 | – |
| BLD-06 | `GET /incidents/{incident_id}/buildings/{building_id}/imagery` | Merged | 22113 | – |
| BLD-07 | `GET /incidents/{incident_id}/buildings/{building_id}/assessments` | Merged | 21682 | – |
| BLD-08 | `POST /incidents/{incident_id}/buildings/{building_id}/assessments/{assessment_id}/review` | Merged | 21866 | – |
| BLD-09 | `POST /incidents/{incident_id}/buildings/{building_id}/assessments/propose` | Merged 6287c1a | 21775 | 21801 |
| BLD-10 | `GET /incidents/{incident_id}/buildings/{building_id}/cost-estimates` | Merged | 21949 | – |
| BLD-11 | `POST /incidents/{incident_id}/buildings/{building_id}/cost-estimates` | Merged | 22040 | – |
| BLD-12 | `GET /incidents/{incident_id}/damage-summary` | Merged | 24404 | – |
| BLD-13 | `GET /cost-profiles` | Merged | 19315 | – |
| BLD-14 | `GET /cost-profiles/{profile_id}` | Merged | 19473 | – |
| BLD-15 | `POST /cost-profiles` | Merged | 19422 | – |
| BLD-16 | `PATCH /cost-profiles/{profile_id}` | Merged | 19524 | – |
| RD-01 | `GET /incidents/{incident_id}/roads` | Merged | 31044 | – |
| RD-02 | `GET /incidents/{incident_id}/roads/{segment_id}` | Merged | 31315 | – |
| RD-03 | `GET /incidents/{incident_id}/roads/{segment_id}/observations` | Merged | 31379 | – |
| RD-04 | `POST /incidents/{incident_id}/roads/{segment_id}/observations` | Merged 6287c1a | 31471 | 31498 |
| RD-05 | `POST /incidents/{incident_id}/roads/import` | Merged | 31234 | 31250 |
| CS-01 | `GET /incidents/{incident_id}/detections` | Merged | 24478 | – |
| CS-02 | `GET /incidents/{incident_id}/detections/{detection_id}` | Merged | 24693 | – |
| CS-03 | `POST /incidents/{incident_id}/detections/{detection_id}/review` | Merged 6287c1a | 24757 | – |
| CS-04 | `GET /incidents/{incident_id}/tracks` | Merged | 32337 | – |
| CS-05 | `GET /incidents/{incident_id}/tracks/{track_id}` | Merged | 32486 | – |
| CS-06 | `POST /incidents/{incident_id}/tracks/{track_id}/convert-to-case` | Merged | 32549 | – |
| CS-07 | `GET /incidents/{incident_id}/cases` | Merged | 22966 | – |
| CS-08 | `GET /me/cases` | Merged | 33092 | – |
| CS-09 | `POST /incidents/{incident_id}/cases` | Merged | 23169 | 23185 |
| CS-10 | `GET /incidents/{incident_id}/cases/{case_id}` | Merged | 23250 | – |
| CS-11 | `PATCH /incidents/{incident_id}/cases/{case_id}` | Merged | 23311 | 23337 |
| CS-12 | `POST /incidents/{incident_id}/cases/{case_id}/verify` | Merged | 23873 | – |
| CS-13 | `POST /incidents/{incident_id}/cases/{case_id}/assign` | Merged | 23402 | – |
| CS-14 | `POST /incidents/{incident_id}/cases/{case_id}/triage` | Merged | 23782 | 23808 |
| CS-15 | `POST /incidents/{incident_id}/cases/{case_id}/status` | Merged | 23691 | 23717 |
| CS-16 | `GET /incidents/{incident_id}/cases/{case_id}/events` | Merged | 23475 | – |
| CS-17 | `POST /incidents/{incident_id}/cases/{case_id}/events` | Merged | 23589 | 23615 |
| CS-18 | `GET /facilities` | Merged | 19587 | – |
| CS-19 | `POST /facilities` | Merged | 19715 | – |
| CS-20 | `PATCH /facilities/{facility_id}` | Merged | 19766 | – |
| HZ-01 | `GET /incidents/{incident_id}/hazards` | Merged | 25046 | – |
| HZ-02 | `POST /incidents/{incident_id}/hazards` | Merged 6287c1a | 25230 | 25246 |
| HZ-03 | `GET /incidents/{incident_id}/hazards/{hazard_id}` | Merged | 25311 | – |
| HZ-04 | `POST /incidents/{incident_id}/hazards/{hazard_id}/status` | Merged | 25374 | – |
| HZ-05 | `GET /incidents/{incident_id}/infrastructure-assets` | Merged | 25889 | – |
| HZ-06 | `POST /incidents/{incident_id}/infrastructure-assets` | Merged | 26035 | – |
| HZ-07 | `PATCH /incidents/{incident_id}/infrastructure-assets/{asset_id}` | Merged | 26098 | – |
| HZ-08 | `POST /incidents/{incident_id}/infrastructure-assets/{asset_id}/power-state` | Merged | 26171 | – |
| HZ-09 | `POST /integrations/utility/power-states` | Merged 6287c1a | 32940 | – |
| HZ-17 | `GET /alerts/active` | Merged | 18261 | – |
| HZ-10 | `GET /incidents/{incident_id}/alerts` | Merged | 20439 | – |
| HZ-11 | `GET /incidents/{incident_id}/alerts/{alert_id}` | Merged | 20577 | – |
| HZ-12 | `POST /incidents/{incident_id}/alerts/{alert_id}/acknowledge` | Merged | 20640 | – |
| HZ-13 | `POST /incidents/{incident_id}/alerts/{alert_id}/resolve` | Merged | 20703 | – |
| HZ-14 | `GET /hazard-rules` | Merged | 19829 | – |
| HZ-15 | `POST /admin/hazard-rules` | Merged | 17792 | – |
| HZ-16 | `PATCH /admin/hazard-rules/{rule_id}` | Merged | 17843 | – |
| RT-01 | `POST /incidents/{incident_id}/routes/plan` | Merged | 31762 | – |
| RT-02 | `POST /incidents/{incident_id}/routes` | Merged | 31699 | – |
| RT-03 | `GET /incidents/{incident_id}/routes` | Merged | 31563 | – |
| RT-04 | `GET /incidents/{incident_id}/routes/{route_id}` | Merged | 31825 | – |
| RT-05 | `GET /me/missions/{mission_id}/route` | Merged | 33692 | – |
| RP-01 | `GET /incidents/{incident_id}/reports` | Merged | 30120 | – |
| RP-02 | `POST /incidents/{incident_id}/reports` | Merged | 30246 | – |
| RP-03 | `GET /incidents/{incident_id}/reports/{report_id}` | Merged | 30309 | – |
| RP-04 | `PATCH /incidents/{incident_id}/reports/{report_id}` | Merged 6287c1a | 30370 | – |
| RP-05 | `POST /incidents/{incident_id}/reports/{report_id}/submit` | Merged 6287c1a | 30964 | – |
| RP-06 | `POST /incidents/{incident_id}/reports/{report_id}/return` | Merged | 30784 | – |
| RP-07 | `POST /incidents/{incident_id}/reports/{report_id}/approve` | Merged | 30460 | – |
| RP-08 | `POST /incidents/{incident_id}/reports/{report_id}/publish` | Merged | 30704 | – |
| RP-09 | `POST /incidents/{incident_id}/reports/{report_id}/shares` | Merged | 30874 | – |
| RP-10 | `POST /incidents/{incident_id}/reports/{report_id}/export-pdf` | Merged 6287c1a | 30550 | 30576 |
| RP-11 | `GET /incidents/{incident_id}/reports/{report_id}/pdf` | Merged | 30641 | – |
| RP-12 | `POST /incidents/{incident_id}/similar-incidents` | Merged | 31888 | – |
| RP-13 | `GET /incidents/{incident_id}/exports/geojson` | Merged | 24954 | – |
| RP-14 | `GET /reports/shared` | Merged | 34178 | – |
| EV-01 | `GET /incidents/{incident_id}/events` | Merged #33 cc9a864:740 | 24831 | – |
| ID-A | `GET /agencies/{agency_id}` | Merged #34 76edc34:1767 | 18031 | – |
| ID-B | `POST /users/{user_id}/invitation` | Merged #34 76edc34:2552 | 35207 | – |
| ACC-01 | `GET /incidents/{incident_id}/assignment-candidates` | Merged f92dee4 | 20776 | – |
| ACC-02 | `GET /incidents/{incident_id}/assignments` | Merged f92dee4 | 20935 | – |
| ACC-03 | `POST /incidents/{incident_id}/assignments` | Merged f92dee4 | 21039 | 21055 |
| ACC-04 | `POST /incidents/{incident_id}/assignments/{assignment_id}/revoke` | Merged f92dee4 | 21120 | 21146 |
| ACC-05 | `GET /me/invitations` | Merged f92dee4 | 33343 | – |
| ACC-06 | `POST /me/invitations/{invitation_id}/response` | Merged f92dee4 | 33416 | 33432 |
| ING-01 | `GET /incidents/{incident_id}/ingest-batches` | Merged 06ed93e | 26244 | – |
| ING-02 | `POST /incidents/{incident_id}/ingest-batches` | Merged 06ed93e | 26352 | 26368 |
| ING-03 | `GET /incidents/{incident_id}/ingest-batches/{batch_id}` | Merged 06ed93e | 26433 | – |
| ING-04 | `PATCH /incidents/{incident_id}/ingest-batches/{batch_id}` | Merged 06ed93e | 26494 | 26520 |
| ING-05 | `POST /incidents/{incident_id}/ingest-batches/{batch_id}/analyze` | Merged 06ed93e | 26585 | 26611 |
| ING-06 | `GET /incidents/{incident_id}/ingest-batches/{batch_id}/artifacts` | Merged 06ed93e | 26676 | – |
| ING-07 | `POST /incidents/{incident_id}/ingest-batches/{batch_id}/cancel` | Merged 06ed93e | 26792 | 26818 |
| ING-08 | `GET /incidents/{incident_id}/ingest-batches/{batch_id}/files` | Merged 06ed93e | 26883 | – |
| ING-09 | `POST /incidents/{incident_id}/ingest-batches/{batch_id}/files` | Merged 06ed93e | 27035 | 27061 |
| ING-10 | `PATCH /incidents/{incident_id}/ingest-batches/{batch_id}/files/{file_id}` | Merged 06ed93e | 27126 | 27162 |
| ING-11 | `POST /incidents/{incident_id}/ingest-batches/{batch_id}/files/{file_id}/complete` | Merged 06ed93e | 27227 | 27263 |
| ING-12 | `GET /incidents/{incident_id}/ingest-batches/{batch_id}/files/{file_id}/parts` | Merged 06ed93e | 27401 | – |
| ING-13 | `POST /incidents/{incident_id}/ingest-batches/{batch_id}/files/{file_id}/sign` | Merged 06ed93e | 27474 | 27510 |
| ING-14 | `POST /incidents/{incident_id}/ingest-batches/{batch_id}/preflight` | Merged 06ed93e | 27575 | 27601 |
| ING-15 | `POST /incidents/{incident_id}/ingest-batches/{batch_id}/proposals/{proposal_id}/review` | Merged 06ed93e | 27799 | 27835 |
| ING-16 | `POST /incidents/{incident_id}/ingest-batches/{batch_id}/resume` | Merged 06ed93e | 27900 | 27926 |
| ING-17 | `GET /incidents/{incident_id}/ingest-batches/{batch_id}/steps` | Merged 06ed93e | 27991 | – |
| ING-18 | `POST /incidents/{incident_id}/ingest-batches/{batch_id}/steps/{step_id}/retry` | Merged 06ed93e | 28135 | 28171 |
| ING-19 | `GET /incidents/{incident_id}/ingest-batches/{batch_id}/proposals` | Merged 1eea67e | 27666 | – |
| ING-20 | `GET /incidents/{incident_id}/ingest-batches/{batch_id}/files/{file_id}/download` | Merged 9f44014 | 27328 | – |
