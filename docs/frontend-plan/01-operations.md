# 01 · Operation register

Every path below follows `/api/v1`. IDs are shorthand for these exact operations throughout the plan. ID-A and ID-B are local aliases for two additional operations. Ranges include both ends.

- **Merged** means the exact method and path exist in the checked-in OpenAPI document. The register covers 194 operations across 160 paths. 28 operations declare an Idempotency-Key header. Recheck request variants, roles and event versions independently after each rebase.
- **#** cites an introducing PR where recorded. **R** denotes a refusal for the action or a subset of callers. See [05](05-gaps.md) for owner decisions including OD-43.
- **O** and **Key** point to the method and Idempotency-Key in merged OpenAPI. A dash excludes automatic replay. Human decisions always require explicit interaction.

| ID | Method and path | Availability | O line | Key |
|---|---|---|---:|---:|
| ID-01 | `POST /auth/login` | Merged #28 66d05a3:456 | 15108 | – |
| ID-02 | `POST /auth/mfa/verify` | Merged | 15218 | – |
| ID-03 | `POST /auth/refresh` | Merged #28 66d05a3:611 | 15357 | – |
| ID-04 | `POST /auth/logout` | Merged #28 66d05a3:497 | 15167 | – |
| ID-05 | `POST /auth/invitations/accept` | Merged #28 66d05a3:422 | 15064 | – |
| ID-06 | `POST /auth/password-reset/request` | Merged #28 66d05a3:572 | 15313 | – |
| ID-07 | `POST /auth/password-reset/confirm` | Merged #28 66d05a3:538 | 15269 | – |
| ID-08 | `GET /me` | Merged #28 66d05a3:652 | 27191 | – |
| ID-09 | `PATCH /me` | Merged #28 66d05a3:671 | 27220 | – |
| ID-10 | `POST /me/mfa/enroll` | Merged | 27573 | – |
| ID-11 | `POST /me/mfa/confirm` | Merged | 27522 | – |
| ID-12 | `POST /me/devices` | Merged #42 ba00baa:7403 | 27388 | 27394 |
| ID-13 | `DELETE /me/devices/{device_id}` | Merged #42 ba00baa:7474 | 27469 | – |
| ID-14 | `GET /view-presets/current` | Merged #40 c63126c:8365 | 29537 | – |
| ID-15 | `GET /roles` | Merged #34 76edc34:2264 | 28203 | – |
| ID-16 | `GET /agencies` | Merged #34 76edc34:1652 | 14636 | – |
| ID-17 | `POST /admin/agencies` | Merged #34 76edc34:1440 | 13833 | – |
| ID-18 | `PATCH /agencies/{agency_id}` | Merged #34 76edc34:1808 | 14812 | – |
| ID-19 | `GET /users` | Merged #34 76edc34:2285 | 28789 | – |
| ID-20 | `GET /users/{user_id}` | Merged #34 76edc34:2458 | 29000 | – |
| ID-21 | `POST /users` | Merged #34 76edc34:2417 | 28949 | – |
| ID-22 | `PATCH /users/{user_id}` | Merged #34 76edc34:2499 | 29051 | – |
| ID-23 | `POST /users/{user_id}/suspend` | Merged #34 76edc34:2638 | 29220 | – |
| ID-24 | `POST /users/{user_id}/reactivate` | Merged #34 76edc34:2595 | 29167 | – |
| ID-25 | `GET /teams` | Merged #35 5263257:2893 | 28234 | – |
| ID-26 | `POST /teams` | Merged #35 5263257:3016 / R 10 | 28367 | – |
| ID-27 | `PATCH /teams/{team_id}` | Merged #35 5263257:3057 / R 10 | 28418 | – |
| ID-28 | `GET /teams/{team_id}/members` | Merged #35 5263257:3110 | 28481 | – |
| ID-29 | `POST /teams/{team_id}/members` | Merged #35 5263257:3191 / R 10 | 28572 | – |
| ID-30 | `PATCH /teams/{team_id}/members/{user_id}` | Merged #35 5263257:3255 / R 10 | 28653 | – |
| ID-31 | `POST /teams/{team_id}/members/{user_id}/remove` | Merged #35 5263257:3318 / R 10 | 28726 | – |
| ID-32 | `GET /vehicles` | Merged #35 5263257:3767 | 29273 | – |
| ID-33 | `POST /vehicles` | Merged #35 5263257:3907 / R 10 | 29423 | – |
| ID-34 | `PATCH /vehicles/{vehicle_id}` | Merged #35 5263257:3948 / R 10 | 29474 | – |
| ID-35 | `GET /admin/audit-log` | Merged #34 76edc34:1481 | 14068 | – |
| INC-01 | `GET /incidents` | Merged #36 ce9177e:3391 | 16675 | – |
| INC-02 | `POST /incidents` | Merged #36 ce9177e:3536 | 16830 | – |
| INC-03 | `GET /incidents/{incident_id}` | Merged #36 ce9177e:3577 | 16881 | – |
| INC-04 | `PATCH /incidents/{incident_id}` | Merged #36 ce9177e:3648 | 16962 | – |
| INC-05 | `POST /incidents/{incident_id}/status` | Merged #36 ce9177e:3973 | 26494 | – |
| INC-06 | `POST /incidents/{incident_id}/agencies` | Merged #36 ce9177e:3701 | 17025 | – |
| INC-07 | `POST /incidents/{incident_id}/invitations/respond` | Merged #36 ce9177e:3920 | 22509 | – |
| INC-08 | `POST /incidents/{incident_id}/agencies/{agency_id}/withdraw` | Merged #36 ce9177e:3754 / R 11 | 17088 | – |
| INC-09 | `GET /incidents/{incident_id}/zones` | Merged #36 ce9177e:4026 | 26842 | – |
| INC-10 | `POST /incidents/{incident_id}/zones` | Merged #36 ce9177e:4137 | 26963 | – |
| INC-11 | `PATCH /incidents/{incident_id}/zones/{zone_id}` | Merged #36 ce9177e:4241 | 27087 | – |
| INC-12 | `DELETE /incidents/{incident_id}/zones/{zone_id}` | Merged #36 ce9177e:4190 | 27026 | – |
| INC-13 | `GET /incidents/{incident_id}/missions` | Merged #37 b8a5f0a:4768 | 22996 | – |
| INC-14 | `GET /me/missions` | Merged #37 b8a5f0a:5901 | 27604 | – |
| INC-15 | `POST /incidents/{incident_id}/missions` | Merged #37 b8a5f0a:4932 | 23170 | – |
| INC-16 | `GET /incidents/{incident_id}/missions/{mission_id}` | Merged #37 b8a5f0a:4985 | 23233 | – |
| INC-17 | `PATCH /incidents/{incident_id}/missions/{mission_id}` | Merged #37 b8a5f0a:5066 | 23324 | – |
| INC-18 | `POST /incidents/{incident_id}/missions/{mission_id}/status` | Merged #37 b8a5f0a:5429 | 23737 | 23763 |
| INC-19 | `GET /incidents/{incident_id}/missions/{mission_id}/history` | Merged #37 b8a5f0a:5346 | 23644 | – |
| INC-20 | `POST /incidents/{incident_id}/missions/{mission_id}/assignments` | Merged #37 b8a5f0a:5129 | 23397 | – |
| INC-21 | `POST /incidents/{incident_id}/missions/{mission_id}/assignments/{assignment_id}/respond` | Merged #37 b8a5f0a:5255 | 23543 | 23579 |
| INC-22 | `POST /incidents/{incident_id}/missions/{mission_id}/assignments/{assignment_id}/release` | Merged #37 b8a5f0a:5192 | 23470 | – |
| INC-23 | `POST /incidents/{incident_id}/positions` | Merged #39 9efc924:6038 | 23828 | 23844 |
| INC-24 | `GET /incidents/{incident_id}/positions/latest` | Merged #39 9efc924:6236 | 24046 | – |
| INC-25 | `GET /incidents/{incident_id}/positions/history` | Merged #39 9efc924:6109 | 23909 | – |
| INC-26 | `POST /incidents/{incident_id}/sos` | Merged #39 9efc924:6445 | 26277 | 26293 |
| INC-27 | `GET /incidents/{incident_id}/sos` | Merged #39 9efc924:6353 | 26175 | – |
| INC-28 | `POST /incidents/{incident_id}/sos/{sos_id}/acknowledge` | Merged #39 9efc924:6516 | 26358 | – |
| INC-29 | `POST /incidents/{incident_id}/sos/{sos_id}/resolve` | Merged #39 9efc924:6569 | 26421 | – |
| INC-30 | `GET /me/notifications` | Merged #42 ba00baa:7620 | 27770 | – |
| INC-31 | `POST /me/notifications/read` | Merged #42 ba00baa:7734 | 27894 | – |
| IMG-01 | `GET /incidents/{incident_id}/capture-sessions` | Merged | 18457 | – |
| IMG-02 | `POST /incidents/{incident_id}/capture-sessions` | Merged | 18602 | – |
| IMG-03 | `GET /incidents/{incident_id}/capture-sessions/{session_id}` | Merged | 18665 | – |
| IMG-04 | `POST /incidents/{incident_id}/capture-sessions/{session_id}/upload-intents` | Merged #43 42be92c:5858 | 18978 | 19004 |
| IMG-05 | `POST /incidents/{incident_id}/capture-sessions/{session_id}/upload-intents/{intent_id}/complete` | Merged #43 42be92c:6002 | 19142 | 19178 |
| IMG-06 | `GET /incidents/{incident_id}/capture-sessions/{session_id}/images` | Merged | 18728 | – |
| IMG-07 | `GET /incidents/{incident_id}/images/{image_id}` | Merged | 21773 | – |
| IMG-08 | `PATCH /incidents/{incident_id}/images/{image_id}/location` | Merged R 25 | 21846 | – |
| IMG-09 | `DELETE /incidents/{incident_id}/images/{image_id}` | Merged R 25 | 21712 | – |
| IMG-10 | `GET /incidents/{incident_id}/rasters` | Merged | 24173 | – |
| IMG-11 | `POST /incidents/{incident_id}/capture-sessions/{session_id}/rasters/register` | Merged | 18887 | 18913 |
| IMG-12 | `POST /incidents/{incident_id}/jobs` | Merged | 22718 | 22734 |
| IMG-13 | `GET /incidents/{incident_id}/jobs` | Merged | 22572 | – |
| IMG-14 | `GET /incidents/{incident_id}/jobs/{job_id}` | Merged | 22799 | – |
| IMG-15 | `POST /incidents/{incident_id}/jobs/{job_id}/retry` | Merged | 22862 | 22888 |
| IMG-16 | `GET /ai-models` | Merged | 14875 | – |
| IMG-17 | `POST /admin/ai-models` | Merged | 13884 | – |
| IMG-18 | `PATCH /admin/ai-models/{model_id}` | Merged | 13935 | – |
| IMG-19 | `POST /admin/ai-models/{model_id}/activate` | Merged | 13998 | – |
| IMG-20 | `GET /incidents/{incident_id}/capture-sessions/{session_id}/upload-intents/{intent_id}` | Merged #43 42be92c:5939 | 19069 | – |
| IMG-21 | `POST /incidents/{incident_id}/import-upload-intents` | Merged #43 42be92c:6206 | 21919 | 21935 |
| IMG-22 | `POST /incidents/{incident_id}/import-upload-intents/{intent_id}/complete` | Merged #43 42be92c:6330 | 22063 | 22089 |
| IMG-23 | `GET /incidents/{incident_id}/import-upload-intents/{intent_id}` | Merged #43 42be92c:6277 | 22000 | – |
| IMG-24 | `GET /incidents/{incident_id}/layers` | Merged | 22943 | – |
| CIT-01 | `POST /citizen/auth/otp/request` | Merged | 15439 | – |
| CIT-02 | `POST /citizen/auth/otp/verify` | Merged R 09 | 15490 | – |
| CIT-03 | `POST /citizen/auth/logout` | Merged | 15408 | – |
| CIT-04 | `GET /citizen/me` | Merged | 15541 | – |
| CIT-05 | `PATCH /citizen/me` | Merged | 15570 | – |
| CIT-06 | `POST /citizen/media/upload-intents` | Merged | 15621 | 15627 |
| CIT-07 | `POST /citizen/media/upload-intents/{intent_id}/complete` | Merged | 15745 | 15761 |
| CIT-08 | `POST /citizen/requests` | Merged | 15921 | 15927 |
| CIT-09 | `GET /citizen/requests` | Merged | 15826 | – |
| CIT-10 | `GET /citizen/requests/{request_id}` | Merged | 15992 | – |
| CIT-11 | `POST /media/upload-intents` | Merged #43 42be92c:8563 | 27945 | 27951 |
| CIT-12 | `POST /media/upload-intents/{intent_id}/complete` | Merged #43 42be92c:8667 | 28069 | 28085 |
| CIT-13 | `GET /media/{media_id}/download-url` | Merged | 28150 | – |
| CIT-14 | `GET /incidents/{incident_id}/citizen-requests` | Merged | 20223 | – |
| CIT-15 | `GET /incidents/{incident_id}/citizen-requests/{request_id}` | Merged | 20376 | – |
| CIT-16 | `POST /incidents/{incident_id}/citizen-requests/{request_id}/verify` | Merged R 31 | 20585 | – |
| CIT-17 | `POST /incidents/{incident_id}/citizen-requests/{request_id}/reject` | Merged | 20512 | – |
| CIT-18 | `POST /incidents/{incident_id}/citizen-requests/{request_id}/duplicate` | Merged | 20439 | – |
| CIT-19 | `GET /admin/citizen-requests/unmatched` | Merged R 04 | 14249 | – |
| CIT-20 | `POST /admin/citizen-requests/{request_id}/triage` | Merged R 04 | 14280 | – |
| CIT-21 | `GET /admin/citizens/{citizen_id}/requests` | Merged R 05 | 14406 | – |
| CIT-22 | `POST /admin/citizens/{citizen_id}/block` | Merged R 05 | 14343 | – |
| CIT-23 | `POST /admin/citizens/{citizen_id}/unblock` | Merged R 05 | 14459 | – |
| CIT-24 | `GET /citizen/media/upload-intents/{intent_id}` | Merged | 15692 | – |
| CIT-25 | `GET /media/upload-intents/{intent_id}` | Merged #43 42be92c:8624 | 28016 | – |
| BLD-01 | `GET /incidents/{incident_id}/buildings` | Merged | 17488 | – |
| BLD-02 | `POST /incidents/{incident_id}/buildings` | Merged | 17681 | – |
| BLD-03 | `POST /incidents/{incident_id}/buildings/import` | Merged | 17744 | 17760 |
| BLD-04 | `GET /incidents/{incident_id}/buildings/{building_id}` | Merged | 17825 | – |
| BLD-05 | `PATCH /incidents/{incident_id}/buildings/{building_id}` | Merged | 17886 | – |
| BLD-06 | `GET /incidents/{incident_id}/buildings/{building_id}/imagery` | Merged | 18390 | – |
| BLD-07 | `GET /incidents/{incident_id}/buildings/{building_id}/assessments` | Merged | 17959 | – |
| BLD-08 | `POST /incidents/{incident_id}/buildings/{building_id}/assessments/{assessment_id}/review` | Merged | 18143 | – |
| BLD-09 | `POST /incidents/{incident_id}/buildings/{building_id}/assessments/propose` | Merged R 26 | 18052 | 18078 |
| BLD-10 | `GET /incidents/{incident_id}/buildings/{building_id}/cost-estimates` | Merged | 18226 | – |
| BLD-11 | `POST /incidents/{incident_id}/buildings/{building_id}/cost-estimates` | Merged | 18317 | – |
| BLD-12 | `GET /incidents/{incident_id}/damage-summary` | Merged | 20669 | – |
| BLD-13 | `GET /cost-profiles` | Merged | 16045 | – |
| BLD-14 | `GET /cost-profiles/{profile_id}` | Merged | 16203 | – |
| BLD-15 | `POST /cost-profiles` | Merged | 16152 | – |
| BLD-16 | `PATCH /cost-profiles/{profile_id}` | Merged | 16254 | – |
| RD-01 | `GET /incidents/{incident_id}/roads` | Merged | 25264 | – |
| RD-02 | `GET /incidents/{incident_id}/roads/{segment_id}` | Merged | 25535 | – |
| RD-03 | `GET /incidents/{incident_id}/roads/{segment_id}/observations` | Merged | 25599 | – |
| RD-04 | `POST /incidents/{incident_id}/roads/{segment_id}/observations` | Merged R 30 | 25691 | 25718 |
| RD-05 | `POST /incidents/{incident_id}/roads/import` | Merged | 25454 | 25470 |
| CS-01 | `GET /incidents/{incident_id}/detections` | Merged | 20743 | – |
| CS-02 | `GET /incidents/{incident_id}/detections/{detection_id}` | Merged | 20958 | – |
| CS-03 | `POST /incidents/{incident_id}/detections/{detection_id}/review` | Merged R 07 | 21022 | – |
| CS-04 | `GET /incidents/{incident_id}/tracks` | Merged | 26557 | – |
| CS-05 | `GET /incidents/{incident_id}/tracks/{track_id}` | Merged | 26706 | – |
| CS-06 | `POST /incidents/{incident_id}/tracks/{track_id}/convert-to-case` | Merged | 26769 | – |
| CS-07 | `GET /incidents/{incident_id}/cases` | Merged | 19243 | – |
| CS-08 | `GET /me/cases` | Merged | 27271 | – |
| CS-09 | `POST /incidents/{incident_id}/cases` | Merged | 19446 | 19462 |
| CS-10 | `GET /incidents/{incident_id}/cases/{case_id}` | Merged | 19527 | – |
| CS-11 | `PATCH /incidents/{incident_id}/cases/{case_id}` | Merged | 19588 | 19614 |
| CS-12 | `POST /incidents/{incident_id}/cases/{case_id}/verify` | Merged | 20150 | – |
| CS-13 | `POST /incidents/{incident_id}/cases/{case_id}/assign` | Merged | 19679 | – |
| CS-14 | `POST /incidents/{incident_id}/cases/{case_id}/triage` | Merged | 20059 | 20085 |
| CS-15 | `POST /incidents/{incident_id}/cases/{case_id}/status` | Merged | 19968 | 19994 |
| CS-16 | `GET /incidents/{incident_id}/cases/{case_id}/events` | Merged | 19752 | – |
| CS-17 | `POST /incidents/{incident_id}/cases/{case_id}/events` | Merged | 19866 | 19892 |
| CS-18 | `GET /facilities` | Merged | 16317 | – |
| CS-19 | `POST /facilities` | Merged | 16445 | – |
| CS-20 | `PATCH /facilities/{facility_id}` | Merged | 16496 | – |
| HZ-01 | `GET /incidents/{incident_id}/hazards` | Merged | 21311 | – |
| HZ-02 | `POST /incidents/{incident_id}/hazards` | Merged R 01/12 | 21495 | 21511 |
| HZ-03 | `GET /incidents/{incident_id}/hazards/{hazard_id}` | Merged | 21576 | – |
| HZ-04 | `POST /incidents/{incident_id}/hazards/{hazard_id}/status` | Merged | 21639 | – |
| HZ-05 | `GET /incidents/{incident_id}/infrastructure-assets` | Merged | 22154 | – |
| HZ-06 | `POST /incidents/{incident_id}/infrastructure-assets` | Merged | 22300 | – |
| HZ-07 | `PATCH /incidents/{incident_id}/infrastructure-assets/{asset_id}` | Merged | 22363 | – |
| HZ-08 | `POST /incidents/{incident_id}/infrastructure-assets/{asset_id}/power-state` | Merged | 22436 | – |
| HZ-09 | `POST /integrations/utility/power-states` | Merged R 37 | 27160 | – |
| HZ-17 | `GET /alerts/active` | Merged | 14991 | – |
| HZ-10 | `GET /incidents/{incident_id}/alerts` | Merged | 17151 | – |
| HZ-11 | `GET /incidents/{incident_id}/alerts/{alert_id}` | Merged | 17289 | – |
| HZ-12 | `POST /incidents/{incident_id}/alerts/{alert_id}/acknowledge` | Merged | 17352 | – |
| HZ-13 | `POST /incidents/{incident_id}/alerts/{alert_id}/resolve` | Merged | 17415 | – |
| HZ-14 | `GET /hazard-rules` | Merged | 16559 | – |
| HZ-15 | `POST /admin/hazard-rules` | Merged | 14522 | – |
| HZ-16 | `PATCH /admin/hazard-rules/{rule_id}` | Merged | 14573 | – |
| RT-01 | `POST /incidents/{incident_id}/routes/plan` | Merged | 25982 | – |
| RT-02 | `POST /incidents/{incident_id}/routes` | Merged | 25919 | – |
| RT-03 | `GET /incidents/{incident_id}/routes` | Merged | 25783 | – |
| RT-04 | `GET /incidents/{incident_id}/routes/{route_id}` | Merged | 26045 | – |
| RT-05 | `GET /me/missions/{mission_id}/route` | Merged | 27717 | – |
| RP-01 | `GET /incidents/{incident_id}/reports` | Merged | 24340 | – |
| RP-02 | `POST /incidents/{incident_id}/reports` | Merged | 24466 | – |
| RP-03 | `GET /incidents/{incident_id}/reports/{report_id}` | Merged | 24529 | – |
| RP-04 | `PATCH /incidents/{incident_id}/reports/{report_id}` | Merged R 03 | 24590 | – |
| RP-05 | `POST /incidents/{incident_id}/reports/{report_id}/submit` | Merged R 03 | 25184 | – |
| RP-06 | `POST /incidents/{incident_id}/reports/{report_id}/return` | Merged | 25004 | – |
| RP-07 | `POST /incidents/{incident_id}/reports/{report_id}/approve` | Merged | 24680 | – |
| RP-08 | `POST /incidents/{incident_id}/reports/{report_id}/publish` | Merged | 24924 | – |
| RP-09 | `POST /incidents/{incident_id}/reports/{report_id}/shares` | Merged | 25094 | – |
| RP-10 | `POST /incidents/{incident_id}/reports/{report_id}/export-pdf` | Merged R 06 | 24770 | 24796 |
| RP-11 | `GET /incidents/{incident_id}/reports/{report_id}/pdf` | Merged | 24861 | – |
| RP-12 | `POST /incidents/{incident_id}/similar-incidents` | Merged | 26108 | – |
| RP-13 | `GET /incidents/{incident_id}/exports/geojson` | Merged | 21219 | – |
| EV-01 | `GET /incidents/{incident_id}/events` | Merged #33 cc9a864:740 | 21096 | – |
| ID-A | `GET /agencies/{agency_id}` | Merged #34 76edc34:1767 | 14761 | – |
| ID-B | `POST /users/{user_id}/invitation` | Merged #34 76edc34:2552 | 29114 | – |
