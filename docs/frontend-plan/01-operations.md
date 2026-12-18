# 01 · Operation register

Every path below follows `/api/v1`. IDs are shorthand for these exact operations throughout the plan. ID-A and ID-B are local aliases for two additional operations. Ranges include both ends.

- **Merged** means the exact method and path exist in the checked-in OpenAPI document. The register covers 201 operations across 166 paths. 31 operations declare an Idempotency-Key header. Recheck request variants, roles and event versions independently after each rebase.
- **#** cites an introducing PR where recorded. **R** denotes a refusal for the action or a subset of callers. See [05](05-gaps.md) for owner decisions including OD-43.
- **O** and **Key** point to the method and Idempotency-Key in merged OpenAPI. A dash excludes automatic replay. Human decisions always require explicit interaction.

| ID | Method and path | Availability | O line | Key |
|---|---|---|---:|---:|
| ID-01 | `POST /auth/login` | Merged #28 66d05a3:456 | 15792 | – |
| ID-02 | `POST /auth/mfa/verify` | Merged | 15902 | – |
| ID-03 | `POST /auth/refresh` | Merged #28 66d05a3:611 | 16041 | – |
| ID-04 | `POST /auth/logout` | Merged #28 66d05a3:497 | 15851 | – |
| ID-05 | `POST /auth/invitations/accept` | Merged #28 66d05a3:422 | 15748 | – |
| ID-06 | `POST /auth/password-reset/request` | Merged #28 66d05a3:572 | 15997 | – |
| ID-07 | `POST /auth/password-reset/confirm` | Merged #28 66d05a3:538 | 15953 | – |
| ID-08 | `GET /me` | Merged #28 66d05a3:652 | 28328 | – |
| ID-09 | `PATCH /me` | Merged #28 66d05a3:671 | 28357 | – |
| ID-10 | `POST /me/mfa/enroll` | Merged | 28864 | – |
| ID-11 | `POST /me/mfa/confirm` | Merged | 28813 | – |
| ID-12 | `POST /me/devices` | Merged #42 ba00baa:7403 | 28525 | 28531 |
| ID-13 | `DELETE /me/devices/{device_id}` | Merged #42 ba00baa:7474 | 28606 | – |
| ID-14 | `GET /view-presets/current` | Merged #40 c63126c:8365 | 30946 | – |
| ID-15 | `GET /roles` | Merged #34 76edc34:2264 | 29612 | – |
| ID-16 | `GET /agencies` | Merged #34 76edc34:1652 | 15320 | – |
| ID-17 | `POST /admin/agencies` | Merged #34 76edc34:1440 | 14517 | – |
| ID-18 | `PATCH /agencies/{agency_id}` | Merged #34 76edc34:1808 | 15496 | – |
| ID-19 | `GET /users` | Merged #34 76edc34:2285 | 30198 | – |
| ID-20 | `GET /users/{user_id}` | Merged #34 76edc34:2458 | 30409 | – |
| ID-21 | `POST /users` | Merged #34 76edc34:2417 | 30358 | – |
| ID-22 | `PATCH /users/{user_id}` | Merged #34 76edc34:2499 | 30460 | – |
| ID-23 | `POST /users/{user_id}/suspend` | Merged #34 76edc34:2638 | 30629 | – |
| ID-24 | `POST /users/{user_id}/reactivate` | Merged #34 76edc34:2595 | 30576 | – |
| ID-25 | `GET /teams` | Merged #35 5263257:2893 | 29643 | – |
| ID-26 | `POST /teams` | Merged #35 5263257:3016 / R 10 | 29776 | – |
| ID-27 | `PATCH /teams/{team_id}` | Merged #35 5263257:3057 / R 10 | 29827 | – |
| ID-28 | `GET /teams/{team_id}/members` | Merged #35 5263257:3110 | 29890 | – |
| ID-29 | `POST /teams/{team_id}/members` | Merged #35 5263257:3191 / R 10 | 29981 | – |
| ID-30 | `PATCH /teams/{team_id}/members/{user_id}` | Merged #35 5263257:3255 / R 10 | 30062 | – |
| ID-31 | `POST /teams/{team_id}/members/{user_id}/remove` | Merged #35 5263257:3318 / R 10 | 30135 | – |
| ID-32 | `GET /vehicles` | Merged #35 5263257:3767 | 30682 | – |
| ID-33 | `POST /vehicles` | Merged #35 5263257:3907 / R 10 | 30832 | – |
| ID-34 | `PATCH /vehicles/{vehicle_id}` | Merged #35 5263257:3948 / R 10 | 30883 | – |
| ID-35 | `GET /admin/audit-log` | Merged #34 76edc34:1481 | 14752 | – |
| INC-01 | `GET /incidents` | Merged #36 ce9177e:3391 | 17359 | – |
| INC-02 | `POST /incidents` | Merged #36 ce9177e:3536 | 17532 | – |
| INC-03 | `GET /incidents/{incident_id}` | Merged #36 ce9177e:3577 | 17583 | – |
| INC-04 | `PATCH /incidents/{incident_id}` | Merged #36 ce9177e:3648 | 17664 | – |
| INC-05 | `POST /incidents/{incident_id}/status` | Merged #36 ce9177e:3973 | 27631 | – |
| INC-06 | `POST /incidents/{incident_id}/agencies` | Merged #36 ce9177e:3701 | 17727 | – |
| INC-07 | `POST /incidents/{incident_id}/invitations/respond` | Merged #36 ce9177e:3920 | 23646 | – |
| INC-08 | `POST /incidents/{incident_id}/agencies/{agency_id}/withdraw` | Merged #36 ce9177e:3754 / R 11 | 17790 | – |
| INC-09 | `GET /incidents/{incident_id}/zones` | Merged #36 ce9177e:4026 | 27979 | – |
| INC-10 | `POST /incidents/{incident_id}/zones` | Merged #36 ce9177e:4137 | 28100 | – |
| INC-11 | `PATCH /incidents/{incident_id}/zones/{zone_id}` | Merged #36 ce9177e:4241 | 28224 | – |
| INC-12 | `DELETE /incidents/{incident_id}/zones/{zone_id}` | Merged #36 ce9177e:4190 | 28163 | – |
| INC-13 | `GET /incidents/{incident_id}/missions` | Merged #37 b8a5f0a:4768 | 24133 | – |
| INC-14 | `GET /me/missions` | Merged #37 b8a5f0a:5901 | 28895 | – |
| INC-15 | `POST /incidents/{incident_id}/missions` | Merged #37 b8a5f0a:4932 | 24307 | – |
| INC-16 | `GET /incidents/{incident_id}/missions/{mission_id}` | Merged #37 b8a5f0a:4985 | 24370 | – |
| INC-17 | `PATCH /incidents/{incident_id}/missions/{mission_id}` | Merged #37 b8a5f0a:5066 | 24461 | – |
| INC-18 | `POST /incidents/{incident_id}/missions/{mission_id}/status` | Merged #37 b8a5f0a:5429 | 24874 | 24900 |
| INC-19 | `GET /incidents/{incident_id}/missions/{mission_id}/history` | Merged #37 b8a5f0a:5346 | 24781 | – |
| INC-20 | `POST /incidents/{incident_id}/missions/{mission_id}/assignments` | Merged #37 b8a5f0a:5129 | 24534 | – |
| INC-21 | `POST /incidents/{incident_id}/missions/{mission_id}/assignments/{assignment_id}/respond` | Merged #37 b8a5f0a:5255 | 24680 | 24716 |
| INC-22 | `POST /incidents/{incident_id}/missions/{mission_id}/assignments/{assignment_id}/release` | Merged #37 b8a5f0a:5192 | 24607 | – |
| INC-23 | `POST /incidents/{incident_id}/positions` | Merged #39 9efc924:6038 | 24965 | 24981 |
| INC-24 | `GET /incidents/{incident_id}/positions/latest` | Merged #39 9efc924:6236 | 25183 | – |
| INC-25 | `GET /incidents/{incident_id}/positions/history` | Merged #39 9efc924:6109 | 25046 | – |
| INC-26 | `POST /incidents/{incident_id}/sos` | Merged #39 9efc924:6445 | 27414 | 27430 |
| INC-27 | `GET /incidents/{incident_id}/sos` | Merged #39 9efc924:6353 | 27312 | – |
| INC-28 | `POST /incidents/{incident_id}/sos/{sos_id}/acknowledge` | Merged #39 9efc924:6516 | 27495 | – |
| INC-29 | `POST /incidents/{incident_id}/sos/{sos_id}/resolve` | Merged #39 9efc924:6569 | 27558 | – |
| INC-30 | `GET /me/notifications` | Merged #42 ba00baa:7620 | 29061 | – |
| INC-31 | `POST /me/notifications/read` | Merged #42 ba00baa:7734 | 29185 | – |
| IMG-01 | `GET /incidents/{incident_id}/capture-sessions` | Merged | 19594 | – |
| IMG-02 | `POST /incidents/{incident_id}/capture-sessions` | Merged | 19739 | – |
| IMG-03 | `GET /incidents/{incident_id}/capture-sessions/{session_id}` | Merged | 19802 | – |
| IMG-04 | `POST /incidents/{incident_id}/capture-sessions/{session_id}/upload-intents` | Merged #43 42be92c:5858 | 20115 | 20141 |
| IMG-05 | `POST /incidents/{incident_id}/capture-sessions/{session_id}/upload-intents/{intent_id}/complete` | Merged #43 42be92c:6002 | 20279 | 20315 |
| IMG-06 | `GET /incidents/{incident_id}/capture-sessions/{session_id}/images` | Merged | 19865 | – |
| IMG-07 | `GET /incidents/{incident_id}/images/{image_id}` | Merged | 22910 | – |
| IMG-08 | `PATCH /incidents/{incident_id}/images/{image_id}/location` | Merged R 25 | 22983 | – |
| IMG-09 | `DELETE /incidents/{incident_id}/images/{image_id}` | Merged R 25 | 22849 | – |
| IMG-10 | `GET /incidents/{incident_id}/rasters` | Merged | 25310 | – |
| IMG-11 | `POST /incidents/{incident_id}/capture-sessions/{session_id}/rasters/register` | Merged | 20024 | 20050 |
| IMG-12 | `POST /incidents/{incident_id}/jobs` | Merged | 23855 | 23871 |
| IMG-13 | `GET /incidents/{incident_id}/jobs` | Merged | 23709 | – |
| IMG-14 | `GET /incidents/{incident_id}/jobs/{job_id}` | Merged | 23936 | – |
| IMG-15 | `POST /incidents/{incident_id}/jobs/{job_id}/retry` | Merged | 23999 | 24025 |
| IMG-16 | `GET /ai-models` | Merged | 15559 | – |
| IMG-17 | `POST /admin/ai-models` | Merged | 14568 | – |
| IMG-18 | `PATCH /admin/ai-models/{model_id}` | Merged | 14619 | – |
| IMG-19 | `POST /admin/ai-models/{model_id}/activate` | Merged | 14682 | – |
| IMG-20 | `GET /incidents/{incident_id}/capture-sessions/{session_id}/upload-intents/{intent_id}` | Merged #43 42be92c:5939 | 20206 | – |
| IMG-21 | `POST /incidents/{incident_id}/import-upload-intents` | Merged #43 42be92c:6206 | 23056 | 23072 |
| IMG-22 | `POST /incidents/{incident_id}/import-upload-intents/{intent_id}/complete` | Merged #43 42be92c:6330 | 23200 | 23226 |
| IMG-23 | `GET /incidents/{incident_id}/import-upload-intents/{intent_id}` | Merged #43 42be92c:6277 | 23137 | – |
| IMG-24 | `GET /incidents/{incident_id}/layers` | Merged | 24080 | – |
| CIT-01 | `POST /citizen/auth/otp/request` | Merged | 16123 | – |
| CIT-02 | `POST /citizen/auth/otp/verify` | Merged R 09 | 16174 | – |
| CIT-03 | `POST /citizen/auth/logout` | Merged | 16092 | – |
| CIT-04 | `GET /citizen/me` | Merged | 16225 | – |
| CIT-05 | `PATCH /citizen/me` | Merged | 16254 | – |
| CIT-06 | `POST /citizen/media/upload-intents` | Merged | 16305 | 16311 |
| CIT-07 | `POST /citizen/media/upload-intents/{intent_id}/complete` | Merged | 16429 | 16445 |
| CIT-08 | `POST /citizen/requests` | Merged | 16605 | 16611 |
| CIT-09 | `GET /citizen/requests` | Merged | 16510 | – |
| CIT-10 | `GET /citizen/requests/{request_id}` | Merged | 16676 | – |
| CIT-11 | `POST /media/upload-intents` | Merged #43 42be92c:8563 | 29236 | 29242 |
| CIT-12 | `POST /media/upload-intents/{intent_id}/complete` | Merged #43 42be92c:8667 | 29360 | 29376 |
| CIT-13 | `GET /media/{media_id}/download-url` | Merged | 29441 | – |
| CIT-14 | `GET /incidents/{incident_id}/citizen-requests` | Merged | 21360 | – |
| CIT-15 | `GET /incidents/{incident_id}/citizen-requests/{request_id}` | Merged | 21513 | – |
| CIT-16 | `POST /incidents/{incident_id}/citizen-requests/{request_id}/verify` | Merged R 31 | 21722 | – |
| CIT-17 | `POST /incidents/{incident_id}/citizen-requests/{request_id}/reject` | Merged | 21649 | – |
| CIT-18 | `POST /incidents/{incident_id}/citizen-requests/{request_id}/duplicate` | Merged | 21576 | – |
| CIT-19 | `GET /admin/citizen-requests/unmatched` | Merged R 04 | 14933 | – |
| CIT-20 | `POST /admin/citizen-requests/{request_id}/triage` | Merged R 04 | 14964 | – |
| CIT-21 | `GET /admin/citizens/{citizen_id}/requests` | Merged R 05 | 15090 | – |
| CIT-22 | `POST /admin/citizens/{citizen_id}/block` | Merged R 05 | 15027 | – |
| CIT-23 | `POST /admin/citizens/{citizen_id}/unblock` | Merged R 05 | 15143 | – |
| CIT-24 | `GET /citizen/media/upload-intents/{intent_id}` | Merged | 16376 | – |
| CIT-25 | `GET /media/upload-intents/{intent_id}` | Merged #43 42be92c:8624 | 29307 | – |
| BLD-01 | `GET /incidents/{incident_id}/buildings` | Merged | 18625 | – |
| BLD-02 | `POST /incidents/{incident_id}/buildings` | Merged | 18818 | – |
| BLD-03 | `POST /incidents/{incident_id}/buildings/import` | Merged | 18881 | 18897 |
| BLD-04 | `GET /incidents/{incident_id}/buildings/{building_id}` | Merged | 18962 | – |
| BLD-05 | `PATCH /incidents/{incident_id}/buildings/{building_id}` | Merged | 19023 | – |
| BLD-06 | `GET /incidents/{incident_id}/buildings/{building_id}/imagery` | Merged | 19527 | – |
| BLD-07 | `GET /incidents/{incident_id}/buildings/{building_id}/assessments` | Merged | 19096 | – |
| BLD-08 | `POST /incidents/{incident_id}/buildings/{building_id}/assessments/{assessment_id}/review` | Merged | 19280 | – |
| BLD-09 | `POST /incidents/{incident_id}/buildings/{building_id}/assessments/propose` | Merged R 26 | 19189 | 19215 |
| BLD-10 | `GET /incidents/{incident_id}/buildings/{building_id}/cost-estimates` | Merged | 19363 | – |
| BLD-11 | `POST /incidents/{incident_id}/buildings/{building_id}/cost-estimates` | Merged | 19454 | – |
| BLD-12 | `GET /incidents/{incident_id}/damage-summary` | Merged | 21806 | – |
| BLD-13 | `GET /cost-profiles` | Merged | 16729 | – |
| BLD-14 | `GET /cost-profiles/{profile_id}` | Merged | 16887 | – |
| BLD-15 | `POST /cost-profiles` | Merged | 16836 | – |
| BLD-16 | `PATCH /cost-profiles/{profile_id}` | Merged | 16938 | – |
| RD-01 | `GET /incidents/{incident_id}/roads` | Merged | 26401 | – |
| RD-02 | `GET /incidents/{incident_id}/roads/{segment_id}` | Merged | 26672 | – |
| RD-03 | `GET /incidents/{incident_id}/roads/{segment_id}/observations` | Merged | 26736 | – |
| RD-04 | `POST /incidents/{incident_id}/roads/{segment_id}/observations` | Merged R 30 | 26828 | 26855 |
| RD-05 | `POST /incidents/{incident_id}/roads/import` | Merged | 26591 | 26607 |
| CS-01 | `GET /incidents/{incident_id}/detections` | Merged | 21880 | – |
| CS-02 | `GET /incidents/{incident_id}/detections/{detection_id}` | Merged | 22095 | – |
| CS-03 | `POST /incidents/{incident_id}/detections/{detection_id}/review` | Merged R 07 | 22159 | – |
| CS-04 | `GET /incidents/{incident_id}/tracks` | Merged | 27694 | – |
| CS-05 | `GET /incidents/{incident_id}/tracks/{track_id}` | Merged | 27843 | – |
| CS-06 | `POST /incidents/{incident_id}/tracks/{track_id}/convert-to-case` | Merged | 27906 | – |
| CS-07 | `GET /incidents/{incident_id}/cases` | Merged | 20380 | – |
| CS-08 | `GET /me/cases` | Merged | 28408 | – |
| CS-09 | `POST /incidents/{incident_id}/cases` | Merged | 20583 | 20599 |
| CS-10 | `GET /incidents/{incident_id}/cases/{case_id}` | Merged | 20664 | – |
| CS-11 | `PATCH /incidents/{incident_id}/cases/{case_id}` | Merged | 20725 | 20751 |
| CS-12 | `POST /incidents/{incident_id}/cases/{case_id}/verify` | Merged | 21287 | – |
| CS-13 | `POST /incidents/{incident_id}/cases/{case_id}/assign` | Merged | 20816 | – |
| CS-14 | `POST /incidents/{incident_id}/cases/{case_id}/triage` | Merged | 21196 | 21222 |
| CS-15 | `POST /incidents/{incident_id}/cases/{case_id}/status` | Merged | 21105 | 21131 |
| CS-16 | `GET /incidents/{incident_id}/cases/{case_id}/events` | Merged | 20889 | – |
| CS-17 | `POST /incidents/{incident_id}/cases/{case_id}/events` | Merged | 21003 | 21029 |
| CS-18 | `GET /facilities` | Merged | 17001 | – |
| CS-19 | `POST /facilities` | Merged | 17129 | – |
| CS-20 | `PATCH /facilities/{facility_id}` | Merged | 17180 | – |
| HZ-01 | `GET /incidents/{incident_id}/hazards` | Merged | 22448 | – |
| HZ-02 | `POST /incidents/{incident_id}/hazards` | Merged R 01/12 | 22632 | 22648 |
| HZ-03 | `GET /incidents/{incident_id}/hazards/{hazard_id}` | Merged | 22713 | – |
| HZ-04 | `POST /incidents/{incident_id}/hazards/{hazard_id}/status` | Merged | 22776 | – |
| HZ-05 | `GET /incidents/{incident_id}/infrastructure-assets` | Merged | 23291 | – |
| HZ-06 | `POST /incidents/{incident_id}/infrastructure-assets` | Merged | 23437 | – |
| HZ-07 | `PATCH /incidents/{incident_id}/infrastructure-assets/{asset_id}` | Merged | 23500 | – |
| HZ-08 | `POST /incidents/{incident_id}/infrastructure-assets/{asset_id}/power-state` | Merged | 23573 | – |
| HZ-09 | `POST /integrations/utility/power-states` | Merged R 37 | 28297 | – |
| HZ-17 | `GET /alerts/active` | Merged | 15675 | – |
| HZ-10 | `GET /incidents/{incident_id}/alerts` | Merged | 17853 | – |
| HZ-11 | `GET /incidents/{incident_id}/alerts/{alert_id}` | Merged | 17991 | – |
| HZ-12 | `POST /incidents/{incident_id}/alerts/{alert_id}/acknowledge` | Merged | 18054 | – |
| HZ-13 | `POST /incidents/{incident_id}/alerts/{alert_id}/resolve` | Merged | 18117 | – |
| HZ-14 | `GET /hazard-rules` | Merged | 17243 | – |
| HZ-15 | `POST /admin/hazard-rules` | Merged | 15206 | – |
| HZ-16 | `PATCH /admin/hazard-rules/{rule_id}` | Merged | 15257 | – |
| RT-01 | `POST /incidents/{incident_id}/routes/plan` | Merged | 27119 | – |
| RT-02 | `POST /incidents/{incident_id}/routes` | Merged | 27056 | – |
| RT-03 | `GET /incidents/{incident_id}/routes` | Merged | 26920 | – |
| RT-04 | `GET /incidents/{incident_id}/routes/{route_id}` | Merged | 27182 | – |
| RT-05 | `GET /me/missions/{mission_id}/route` | Merged | 29008 | – |
| RP-01 | `GET /incidents/{incident_id}/reports` | Merged | 25477 | – |
| RP-02 | `POST /incidents/{incident_id}/reports` | Merged | 25603 | – |
| RP-03 | `GET /incidents/{incident_id}/reports/{report_id}` | Merged | 25666 | – |
| RP-04 | `PATCH /incidents/{incident_id}/reports/{report_id}` | Merged R 03 | 25727 | – |
| RP-05 | `POST /incidents/{incident_id}/reports/{report_id}/submit` | Merged R 03 | 26321 | – |
| RP-06 | `POST /incidents/{incident_id}/reports/{report_id}/return` | Merged | 26141 | – |
| RP-07 | `POST /incidents/{incident_id}/reports/{report_id}/approve` | Merged | 25817 | – |
| RP-08 | `POST /incidents/{incident_id}/reports/{report_id}/publish` | Merged | 26061 | – |
| RP-09 | `POST /incidents/{incident_id}/reports/{report_id}/shares` | Merged | 26231 | – |
| RP-10 | `POST /incidents/{incident_id}/reports/{report_id}/export-pdf` | Merged R 06 | 25907 | 25933 |
| RP-11 | `GET /incidents/{incident_id}/reports/{report_id}/pdf` | Merged | 25998 | – |
| RP-12 | `POST /incidents/{incident_id}/similar-incidents` | Merged | 27245 | – |
| RP-13 | `GET /incidents/{incident_id}/exports/geojson` | Merged | 22356 | – |
| RP-14 | `GET /reports/shared` | Merged | 29494 | – |
| EV-01 | `GET /incidents/{incident_id}/events` | Merged #33 cc9a864:740 | 22233 | – |
| ID-A | `GET /agencies/{agency_id}` | Merged #34 76edc34:1767 | 15445 | – |
| ID-B | `POST /users/{user_id}/invitation` | Merged #34 76edc34:2552 | 30523 | – |
| ACC-01 | `GET /incidents/{incident_id}/assignment-candidates` | Merged f92dee4 | 18190 | – |
| ACC-02 | `GET /incidents/{incident_id}/assignments` | Merged f92dee4 | 18349 | – |
| ACC-03 | `POST /incidents/{incident_id}/assignments` | Merged f92dee4 | 18453 | 18469 |
| ACC-04 | `POST /incidents/{incident_id}/assignments/{assignment_id}/revoke` | Merged f92dee4 | 18534 | 18560 |
| ACC-05 | `GET /me/invitations` | Merged f92dee4 | 28659 | – |
| ACC-06 | `POST /me/invitations/{invitation_id}/response` | Merged f92dee4 | 28732 | 28748 |
