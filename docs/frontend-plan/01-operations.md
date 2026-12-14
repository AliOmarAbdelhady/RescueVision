# 01 · Operation register

Every path below follows `/api/v1`. IDs are shorthand for these exact operations throughout the plan. ID-A and ID-B are local aliases for two additional operations. Ranges include both ends.

- **#** means built and published in the named PR. The commit and line refer to that revision of `contracts/openapi.json`. Publication does not imply merge or deployment.
- **D** means built in the unpublished [M snapshot](README.md). O gives its `contracts/openapi.json` line for each method. **P** means planned only, with a catalogue line instead. No planned-only rows remain in this snapshot.
- **R** means refused pending the numbered owner decision. A second status after a slash applies to a subset of callers or bodies. See [refusal conditions](05-gaps.md), including the cross-cutting OD-43 restriction on incident and assignment scope.
- **Key** gives the O line declaring `Idempotency-Key`. A dash excludes automatic command replay. Even keyed human decisions require explicit interaction.

| ID | Method and path | Availability | O line | Key |
|---|---|---|---:|---:|
| ID-01 | `POST /auth/login` | #28 66d05a3:456 | 14609 | – |
| ID-02 | `POST /auth/mfa/verify` | D | 14699 | – |
| ID-03 | `POST /auth/refresh` | #28 66d05a3:611 | 14813 | – |
| ID-04 | `POST /auth/logout` | #28 66d05a3:497 | 14658 | – |
| ID-05 | `POST /auth/invitations/accept` | #28 66d05a3:422 | 14575 | – |
| ID-06 | `POST /auth/password-reset/request` | #28 66d05a3:572 | 14774 | – |
| ID-07 | `POST /auth/password-reset/confirm` | #28 66d05a3:538 | 14740 | – |
| ID-08 | `GET /me` | #28 66d05a3:652 | 25115 | – |
| ID-09 | `PATCH /me` | #28 66d05a3:671 | 25134 | – |
| ID-10 | `POST /me/mfa/enroll` | D | 25437 | – |
| ID-11 | `POST /me/mfa/confirm` | D | 25396 | – |
| ID-12 | `POST /me/devices` | #42 ba00baa:7403 | 25282 | 25288 |
| ID-13 | `DELETE /me/devices/{device_id}` | #42 ba00baa:7474 | 25353 | – |
| ID-14 | `GET /view-presets/current` | #40 c63126c:8365 | 27106 | – |
| ID-15 | `GET /roles` | #34 76edc34:2264 | 25977 | – |
| ID-16 | `GET /agencies` | #34 76edc34:1652 | 14260 | – |
| ID-17 | `POST /admin/agencies` | #34 76edc34:1440 | 13604 | – |
| ID-18 | `PATCH /agencies/{agency_id}` | #34 76edc34:1808 | 14416 | – |
| ID-19 | `GET /users` | #34 76edc34:2285 | 26476 | – |
| ID-20 | `GET /users/{user_id}` | #34 76edc34:2458 | 26649 | – |
| ID-21 | `POST /users` | #34 76edc34:2417 | 26608 | – |
| ID-22 | `PATCH /users/{user_id}` | #34 76edc34:2499 | 26690 | – |
| ID-23 | `POST /users/{user_id}/suspend` | #34 76edc34:2638 | 26829 | – |
| ID-24 | `POST /users/{user_id}/reactivate` | #34 76edc34:2595 | 26786 | – |
| ID-25 | `GET /teams` | #35 5263257:2893 | 25998 | – |
| ID-26 | `POST /teams` | #35 5263257:3016 / R 10 | 26121 | – |
| ID-27 | `PATCH /teams/{team_id}` | #35 5263257:3057 / R 10 | 26162 | – |
| ID-28 | `GET /teams/{team_id}/members` | #35 5263257:3110 | 26215 | – |
| ID-29 | `POST /teams/{team_id}/members` | #35 5263257:3191 / R 10 | 26296 | – |
| ID-30 | `PATCH /teams/{team_id}/members/{user_id}` | #35 5263257:3255 / R 10 | 26360 | – |
| ID-31 | `POST /teams/{team_id}/members/{user_id}/remove` | #35 5263257:3318 / R 10 | 26423 | – |
| ID-32 | `GET /vehicles` | #35 5263257:3767 | 26872 | – |
| ID-33 | `POST /vehicles` | #35 5263257:3907 / R 10 | 27012 | – |
| ID-34 | `PATCH /vehicles/{vehicle_id}` | #35 5263257:3948 / R 10 | 27053 | – |
| ID-35 | `GET /admin/audit-log` | #34 76edc34:1481 | 13782 | – |
| INC-01 | `GET /incidents` | #36 ce9177e:3391 | 15931 | – |
| INC-02 | `POST /incidents` | #36 ce9177e:3536 | 16076 | – |
| INC-03 | `GET /incidents/{incident_id}` | #36 ce9177e:3577 | 16117 | – |
| INC-04 | `PATCH /incidents/{incident_id}` | #36 ce9177e:3648 | 16188 | – |
| INC-05 | `POST /incidents/{incident_id}/status` | #36 ce9177e:3973 | 24515 | – |
| INC-06 | `POST /incidents/{incident_id}/agencies` | #36 ce9177e:3701 | 16241 | – |
| INC-07 | `POST /incidents/{incident_id}/invitations/respond` | #36 ce9177e:3920 | 21077 | – |
| INC-08 | `POST /incidents/{incident_id}/agencies/{agency_id}/withdraw` | #36 ce9177e:3754 / R 11 | 16294 | – |
| INC-09 | `GET /incidents/{incident_id}/zones` | #36 ce9177e:4026 | 24818 | – |
| INC-10 | `POST /incidents/{incident_id}/zones` | #36 ce9177e:4137 | 24929 | – |
| INC-11 | `PATCH /incidents/{incident_id}/zones/{zone_id}` | #36 ce9177e:4241 | 25033 | – |
| INC-12 | `DELETE /incidents/{incident_id}/zones/{zone_id}` | #36 ce9177e:4190 | 24982 | – |
| INC-13 | `GET /incidents/{incident_id}/missions` | #37 b8a5f0a:4768 | 21504 | – |
| INC-14 | `GET /me/missions` | #37 b8a5f0a:5901 | 25458 | – |
| INC-15 | `POST /incidents/{incident_id}/missions` | #37 b8a5f0a:4932 | 21668 | – |
| INC-16 | `GET /incidents/{incident_id}/missions/{mission_id}` | #37 b8a5f0a:4985 | 21721 | – |
| INC-17 | `PATCH /incidents/{incident_id}/missions/{mission_id}` | #37 b8a5f0a:5066 | 21802 | – |
| INC-18 | `POST /incidents/{incident_id}/missions/{mission_id}/status` | #37 b8a5f0a:5429 | 22165 | 22191 |
| INC-19 | `GET /incidents/{incident_id}/missions/{mission_id}/history` | #37 b8a5f0a:5346 | 22082 | – |
| INC-20 | `POST /incidents/{incident_id}/missions/{mission_id}/assignments` | #37 b8a5f0a:5129 | 21865 | – |
| INC-21 | `POST /incidents/{incident_id}/missions/{mission_id}/assignments/{assignment_id}/respond` | #37 b8a5f0a:5255 | 21991 | 22027 |
| INC-22 | `POST /incidents/{incident_id}/missions/{mission_id}/assignments/{assignment_id}/release` | #37 b8a5f0a:5192 | 21928 | – |
| INC-23 | `POST /incidents/{incident_id}/positions` | #39 9efc924:6038 | 22246 | 22262 |
| INC-24 | `GET /incidents/{incident_id}/positions/latest` | #39 9efc924:6236 | 22444 | – |
| INC-25 | `GET /incidents/{incident_id}/positions/history` | #39 9efc924:6109 | 22317 | – |
| INC-26 | `POST /incidents/{incident_id}/sos` | #39 9efc924:6445 | 24328 | 24344 |
| INC-27 | `GET /incidents/{incident_id}/sos` | #39 9efc924:6353 | 24236 | – |
| INC-28 | `POST /incidents/{incident_id}/sos/{sos_id}/acknowledge` | #39 9efc924:6516 | 24399 | – |
| INC-29 | `POST /incidents/{incident_id}/sos/{sos_id}/resolve` | #39 9efc924:6569 | 24452 | – |
| INC-30 | `GET /me/notifications` | #42 ba00baa:7620 | 25604 | – |
| INC-31 | `POST /me/notifications/read` | #42 ba00baa:7734 | 25718 | – |
| IMG-01 | `GET /incidents/{incident_id}/capture-sessions` | D | 17491 | – |
| IMG-02 | `POST /incidents/{incident_id}/capture-sessions` | D | 17626 | – |
| IMG-03 | `GET /incidents/{incident_id}/capture-sessions/{session_id}` | D | 17679 | – |
| IMG-04 | `POST /incidents/{incident_id}/capture-sessions/{session_id}/upload-intents` | #43 42be92c:5858 | 17962 | 17988 |
| IMG-05 | `POST /incidents/{incident_id}/capture-sessions/{session_id}/upload-intents/{intent_id}/complete` | #43 42be92c:6002 | 18106 | 18142 |
| IMG-06 | `GET /incidents/{incident_id}/capture-sessions/{session_id}/images` | D | 17732 | – |
| IMG-07 | `GET /incidents/{incident_id}/images/{image_id}` | D | 20438 | – |
| IMG-08 | `PATCH /incidents/{incident_id}/images/{image_id}/location` | R 25 | 20501 | – |
| IMG-09 | `DELETE /incidents/{incident_id}/images/{image_id}` | R 25 | 20389 | – |
| IMG-10 | `GET /incidents/{incident_id}/rasters` | D | 22561 | – |
| IMG-11 | `POST /incidents/{incident_id}/capture-sessions/{session_id}/rasters/register` | D | 17881 | 17907 |
| IMG-12 | `POST /incidents/{incident_id}/jobs` | D | 21266 | 21282 |
| IMG-13 | `GET /incidents/{incident_id}/jobs` | D | 21130 | – |
| IMG-14 | `GET /incidents/{incident_id}/jobs/{job_id}` | D | 21337 | – |
| IMG-15 | `POST /incidents/{incident_id}/jobs/{job_id}/retry` | D | 21390 | 21416 |
| IMG-16 | `GET /ai-models` | D | 14469 | – |
| IMG-17 | `POST /admin/ai-models` | D | 13645 | – |
| IMG-18 | `PATCH /admin/ai-models/{model_id}` | D | 13686 | – |
| IMG-19 | `POST /admin/ai-models/{model_id}/activate` | D | 13739 | – |
| IMG-20 | `GET /incidents/{incident_id}/capture-sessions/{session_id}/upload-intents/{intent_id}` | #43 42be92c:5939 | 18043 | – |
| IMG-21 | `POST /incidents/{incident_id}/import-upload-intents` | #43 42be92c:6206 | 20562 | 20578 |
| IMG-22 | `POST /incidents/{incident_id}/import-upload-intents/{intent_id}/complete` | #43 42be92c:6330 | 20686 | 20712 |
| IMG-23 | `GET /incidents/{incident_id}/import-upload-intents/{intent_id}` | #43 42be92c:6277 | 20633 | – |
| IMG-24 | `GET /incidents/{incident_id}/layers` | D | 21461 | – |
| CIT-01 | `POST /citizen/auth/otp/request` | D | 14875 | – |
| CIT-02 | `POST /citizen/auth/otp/verify` | D / R 09 | 14916 | – |
| CIT-03 | `POST /citizen/auth/logout` | D | 14854 | – |
| CIT-04 | `GET /citizen/me` | D | 14957 | – |
| CIT-05 | `PATCH /citizen/me` | D | 14976 | – |
| CIT-06 | `POST /citizen/media/upload-intents` | D | 15017 | 15023 |
| CIT-07 | `POST /citizen/media/upload-intents/{intent_id}/complete` | D | 15121 | 15137 |
| CIT-08 | `POST /citizen/requests` | D | 15277 | 15283 |
| CIT-09 | `GET /citizen/requests` | D | 15192 | – |
| CIT-10 | `GET /citizen/requests/{request_id}` | D | 15338 | – |
| CIT-11 | `POST /media/upload-intents` | #43 42be92c:8563 | 25759 | 25765 |
| CIT-12 | `POST /media/upload-intents/{intent_id}/complete` | #43 42be92c:8667 | 25863 | 25879 |
| CIT-13 | `GET /media/{media_id}/download-url` | D | 25934 | – |
| CIT-14 | `GET /incidents/{incident_id}/citizen-requests` | D | 19072 | – |
| CIT-15 | `GET /incidents/{incident_id}/citizen-requests/{request_id}` | D | 19210 | – |
| CIT-16 | `POST /incidents/{incident_id}/citizen-requests/{request_id}/verify` | D / R 31 | 19389 | – |
| CIT-17 | `POST /incidents/{incident_id}/citizen-requests/{request_id}/reject` | D | 19326 | – |
| CIT-18 | `POST /incidents/{incident_id}/citizen-requests/{request_id}/duplicate` | D | 19263 | – |
| CIT-19 | `GET /admin/citizen-requests/unmatched` | R 04 | 13953 | – |
| CIT-20 | `POST /admin/citizen-requests/{request_id}/triage` | R 04 | 13972 | – |
| CIT-21 | `GET /admin/citizens/{citizen_id}/requests` | R 05 | 14074 | – |
| CIT-22 | `POST /admin/citizens/{citizen_id}/block` | R 05 | 14023 | – |
| CIT-23 | `POST /admin/citizens/{citizen_id}/unblock` | R 05 | 14115 | – |
| CIT-24 | `GET /citizen/media/upload-intents/{intent_id}` | D | 15078 | – |
| CIT-25 | `GET /media/upload-intents/{intent_id}` | #43 42be92c:8624 | 25820 | – |
| BLD-01 | `GET /incidents/{incident_id}/buildings` | D | 16639 | – |
| BLD-02 | `POST /incidents/{incident_id}/buildings` | D | 16817 | – |
| BLD-03 | `POST /incidents/{incident_id}/buildings/import` | D | 16870 | 16886 |
| BLD-04 | `GET /incidents/{incident_id}/buildings/{building_id}` | D | 16941 | – |
| BLD-05 | `PATCH /incidents/{incident_id}/buildings/{building_id}` | D | 16992 | – |
| BLD-06 | `GET /incidents/{incident_id}/buildings/{building_id}/imagery` | D | 17434 | – |
| BLD-07 | `GET /incidents/{incident_id}/buildings/{building_id}/assessments` | D | 17055 | – |
| BLD-08 | `POST /incidents/{incident_id}/buildings/{building_id}/assessments/{assessment_id}/review` | D | 17217 | – |
| BLD-09 | `POST /incidents/{incident_id}/buildings/{building_id}/assessments/propose` | R 26 | 17138 | 17164 |
| BLD-10 | `GET /incidents/{incident_id}/buildings/{building_id}/cost-estimates` | D | 17290 | – |
| BLD-11 | `POST /incidents/{incident_id}/buildings/{building_id}/cost-estimates` | D | 17371 | – |
| BLD-12 | `GET /incidents/{incident_id}/damage-summary` | D | 19463 | – |
| BLD-13 | `GET /cost-profiles` | D | 15381 | – |
| BLD-14 | `GET /cost-profiles/{profile_id}` | D | 15519 | – |
| BLD-15 | `POST /cost-profiles` | D | 15478 | – |
| BLD-16 | `PATCH /cost-profiles/{profile_id}` | D | 15560 | – |
| RD-01 | `GET /incidents/{incident_id}/roads` | D | 23425 | – |
| RD-02 | `GET /incidents/{incident_id}/roads/{segment_id}` | D | 23676 | – |
| RD-03 | `GET /incidents/{incident_id}/roads/{segment_id}/observations` | D | 23730 | – |
| RD-04 | `POST /incidents/{incident_id}/roads/{segment_id}/observations` | D / R 30 | 23812 | 23839 |
| RD-05 | `POST /incidents/{incident_id}/roads/import` | D | 23605 | 23621 |
| CS-01 | `GET /incidents/{incident_id}/detections` | D | 19527 | – |
| CS-02 | `GET /incidents/{incident_id}/detections/{detection_id}` | D | 19727 | – |
| CS-03 | `POST /incidents/{incident_id}/detections/{detection_id}/review` | R 07 | 19781 | – |
| CS-04 | `GET /incidents/{incident_id}/tracks` | D | 24568 | – |
| CS-05 | `GET /incidents/{incident_id}/tracks/{track_id}` | D | 24702 | – |
| CS-06 | `POST /incidents/{incident_id}/tracks/{track_id}/convert-to-case` | D | 24755 | – |
| CS-07 | `GET /incidents/{incident_id}/cases` | D | 18197 | – |
| CS-08 | `GET /me/cases` | D | 25175 | – |
| CS-09 | `POST /incidents/{incident_id}/cases` | D | 18385 | 18401 |
| CS-10 | `GET /incidents/{incident_id}/cases/{case_id}` | D | 18456 | – |
| CS-11 | `PATCH /incidents/{incident_id}/cases/{case_id}` | D | 18507 | 18533 |
| CS-12 | `POST /incidents/{incident_id}/cases/{case_id}/verify` | D | 19009 | – |
| CS-13 | `POST /incidents/{incident_id}/cases/{case_id}/assign` | D | 18588 | – |
| CS-14 | `POST /incidents/{incident_id}/cases/{case_id}/triage` | D | 18928 | 18954 |
| CS-15 | `POST /incidents/{incident_id}/cases/{case_id}/status` | D | 18847 | 18873 |
| CS-16 | `GET /incidents/{incident_id}/cases/{case_id}/events` | D | 18651 | – |
| CS-17 | `POST /incidents/{incident_id}/cases/{case_id}/events` | D | 18755 | 18781 |
| CS-18 | `GET /facilities` | D | 15613 | – |
| CS-19 | `POST /facilities` | D | 15731 | – |
| CS-20 | `PATCH /facilities/{facility_id}` | D | 15772 | – |
| HZ-01 | `GET /incidents/{incident_id}/hazards` | D | 20033 | – |
| HZ-02 | `POST /incidents/{incident_id}/hazards` | D / R 01/12 | 20202 | 20218 |
| HZ-03 | `GET /incidents/{incident_id}/hazards/{hazard_id}` | D | 20273 | – |
| HZ-04 | `POST /incidents/{incident_id}/hazards/{hazard_id}/status` | D | 20326 | – |
| HZ-05 | `GET /incidents/{incident_id}/infrastructure-assets` | D | 20767 | – |
| HZ-06 | `POST /incidents/{incident_id}/infrastructure-assets` | D | 20898 | – |
| HZ-07 | `PATCH /incidents/{incident_id}/infrastructure-assets/{asset_id}` | D | 20951 | – |
| HZ-08 | `POST /incidents/{incident_id}/infrastructure-assets/{asset_id}/power-state` | D | 21014 | – |
| HZ-09 | `POST /integrations/utility/power-states` | R 37 | 25096 | – |
| HZ-10 | `GET /incidents/{incident_id}/alerts` | D | 16347 | – |
| HZ-11 | `GET /incidents/{incident_id}/alerts/{alert_id}` | D | 16470 | – |
| HZ-12 | `POST /incidents/{incident_id}/alerts/{alert_id}/acknowledge` | D | 16523 | – |
| HZ-13 | `POST /incidents/{incident_id}/alerts/{alert_id}/resolve` | D | 16576 | – |
| HZ-14 | `GET /hazard-rules` | D | 15825 | – |
| HZ-15 | `POST /admin/hazard-rules` | D | 14166 | – |
| HZ-16 | `PATCH /admin/hazard-rules/{rule_id}` | D | 14207 | – |
| RT-01 | `POST /incidents/{incident_id}/routes/plan` | D | 24073 | – |
| RT-02 | `POST /incidents/{incident_id}/routes` | D | 24020 | – |
| RT-03 | `GET /incidents/{incident_id}/routes` | D | 23894 | – |
| RT-04 | `GET /incidents/{incident_id}/routes/{route_id}` | D | 24126 | – |
| RT-05 | `GET /me/missions/{mission_id}/route` | D | 25561 | – |
| RP-01 | `GET /incidents/{incident_id}/reports` | D | 22713 | – |
| RP-02 | `POST /incidents/{incident_id}/reports` | D | 22829 | – |
| RP-03 | `GET /incidents/{incident_id}/reports/{report_id}` | D | 22882 | – |
| RP-04 | `PATCH /incidents/{incident_id}/reports/{report_id}` | D / R 03 | 22933 | – |
| RP-05 | `POST /incidents/{incident_id}/reports/{report_id}/submit` | D / R 03 | 23372 | – |
| RP-06 | `POST /incidents/{incident_id}/reports/{report_id}/return` | D | 23246 | – |
| RP-07 | `POST /incidents/{incident_id}/reports/{report_id}/approve` | D | 22996 | – |
| RP-08 | `POST /incidents/{incident_id}/reports/{report_id}/publish` | D | 23193 | – |
| RP-09 | `POST /incidents/{incident_id}/reports/{report_id}/shares` | D | 23309 | – |
| RP-10 | `POST /incidents/{incident_id}/reports/{report_id}/export-pdf` | D / R 06 | 23059 | 23085 |
| RP-11 | `GET /incidents/{incident_id}/reports/{report_id}/pdf` | D | 23140 | – |
| RP-12 | `POST /incidents/{incident_id}/similar-incidents` | D | 24179 | – |
| RP-13 | `GET /incidents/{incident_id}/exports/geojson` | D | 19956 | – |
| EV-01 | `GET /incidents/{incident_id}/events` | #33 cc9a864:740 | 19843 | – |
| ID-A | `GET /agencies/{agency_id}` | #34 76edc34:1767 | 14375 | – |
| ID-B | `POST /users/{user_id}/invitation` | #34 76edc34:2552 | 26743 | – |
