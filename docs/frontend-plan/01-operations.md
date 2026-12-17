# 01 · Operation register

Every path below follows `/api/v1`. IDs are shorthand for these exact operations throughout the plan. ID-A and ID-B are local aliases for two additional operations. Ranges include both ends.

- **Merged** means the exact method and path exist in the checked-in OpenAPI document. The register covers 194 operations across 160 paths. 28 operations declare an Idempotency-Key header. Recheck request variants, roles and event versions independently after each rebase.
- **#** cites an introducing PR where recorded. **R** denotes a refusal for the action or a subset of callers. See [05](05-gaps.md) for owner decisions including OD-43.
- **O** and **Key** point to the method and Idempotency-Key in merged OpenAPI. A dash excludes automatic replay. Human decisions always require explicit interaction.

| ID | Method and path | Availability | O line | Key |
|---|---|---|---:|---:|
| ID-01 | `POST /auth/login` | Merged #28 66d05a3:456 | 15079 | – |
| ID-02 | `POST /auth/mfa/verify` | Merged | 15189 | – |
| ID-03 | `POST /auth/refresh` | Merged #28 66d05a3:611 | 15328 | – |
| ID-04 | `POST /auth/logout` | Merged #28 66d05a3:497 | 15138 | – |
| ID-05 | `POST /auth/invitations/accept` | Merged #28 66d05a3:422 | 15035 | – |
| ID-06 | `POST /auth/password-reset/request` | Merged #28 66d05a3:572 | 15284 | – |
| ID-07 | `POST /auth/password-reset/confirm` | Merged #28 66d05a3:538 | 15240 | – |
| ID-08 | `GET /me` | Merged #28 66d05a3:652 | 27060 | – |
| ID-09 | `PATCH /me` | Merged #28 66d05a3:671 | 27089 | – |
| ID-10 | `POST /me/mfa/enroll` | Merged | 27442 | – |
| ID-11 | `POST /me/mfa/confirm` | Merged | 27391 | – |
| ID-12 | `POST /me/devices` | Merged #42 ba00baa:7403 | 27257 | 27263 |
| ID-13 | `DELETE /me/devices/{device_id}` | Merged #42 ba00baa:7474 | 27338 | – |
| ID-14 | `GET /view-presets/current` | Merged #40 c63126c:8365 | 29406 | – |
| ID-15 | `GET /roles` | Merged #34 76edc34:2264 | 28072 | – |
| ID-16 | `GET /agencies` | Merged #34 76edc34:1652 | 14607 | – |
| ID-17 | `POST /admin/agencies` | Merged #34 76edc34:1440 | 13821 | – |
| ID-18 | `PATCH /agencies/{agency_id}` | Merged #34 76edc34:1808 | 14783 | – |
| ID-19 | `GET /users` | Merged #34 76edc34:2285 | 28658 | – |
| ID-20 | `GET /users/{user_id}` | Merged #34 76edc34:2458 | 28869 | – |
| ID-21 | `POST /users` | Merged #34 76edc34:2417 | 28818 | – |
| ID-22 | `PATCH /users/{user_id}` | Merged #34 76edc34:2499 | 28920 | – |
| ID-23 | `POST /users/{user_id}/suspend` | Merged #34 76edc34:2638 | 29089 | – |
| ID-24 | `POST /users/{user_id}/reactivate` | Merged #34 76edc34:2595 | 29036 | – |
| ID-25 | `GET /teams` | Merged #35 5263257:2893 | 28103 | – |
| ID-26 | `POST /teams` | Merged #35 5263257:3016 / R 10 | 28236 | – |
| ID-27 | `PATCH /teams/{team_id}` | Merged #35 5263257:3057 / R 10 | 28287 | – |
| ID-28 | `GET /teams/{team_id}/members` | Merged #35 5263257:3110 | 28350 | – |
| ID-29 | `POST /teams/{team_id}/members` | Merged #35 5263257:3191 / R 10 | 28441 | – |
| ID-30 | `PATCH /teams/{team_id}/members/{user_id}` | Merged #35 5263257:3255 / R 10 | 28522 | – |
| ID-31 | `POST /teams/{team_id}/members/{user_id}/remove` | Merged #35 5263257:3318 / R 10 | 28595 | – |
| ID-32 | `GET /vehicles` | Merged #35 5263257:3767 | 29142 | – |
| ID-33 | `POST /vehicles` | Merged #35 5263257:3907 / R 10 | 29292 | – |
| ID-34 | `PATCH /vehicles/{vehicle_id}` | Merged #35 5263257:3948 / R 10 | 29343 | – |
| ID-35 | `GET /admin/audit-log` | Merged #34 76edc34:1481 | 14039 | – |
| INC-01 | `GET /incidents` | Merged #36 ce9177e:3391 | 16646 | – |
| INC-02 | `POST /incidents` | Merged #36 ce9177e:3536 | 16801 | – |
| INC-03 | `GET /incidents/{incident_id}` | Merged #36 ce9177e:3577 | 16852 | – |
| INC-04 | `PATCH /incidents/{incident_id}` | Merged #36 ce9177e:3648 | 16933 | – |
| INC-05 | `POST /incidents/{incident_id}/status` | Merged #36 ce9177e:3973 | 26363 | – |
| INC-06 | `POST /incidents/{incident_id}/agencies` | Merged #36 ce9177e:3701 | 16996 | – |
| INC-07 | `POST /incidents/{incident_id}/invitations/respond` | Merged #36 ce9177e:3920 | 22480 | – |
| INC-08 | `POST /incidents/{incident_id}/agencies/{agency_id}/withdraw` | Merged #36 ce9177e:3754 / R 11 | 17059 | – |
| INC-09 | `GET /incidents/{incident_id}/zones` | Merged #36 ce9177e:4026 | 26711 | – |
| INC-10 | `POST /incidents/{incident_id}/zones` | Merged #36 ce9177e:4137 | 26832 | – |
| INC-11 | `PATCH /incidents/{incident_id}/zones/{zone_id}` | Merged #36 ce9177e:4241 | 26956 | – |
| INC-12 | `DELETE /incidents/{incident_id}/zones/{zone_id}` | Merged #36 ce9177e:4190 | 26895 | – |
| INC-13 | `GET /incidents/{incident_id}/missions` | Merged #37 b8a5f0a:4768 | 22967 | – |
| INC-14 | `GET /me/missions` | Merged #37 b8a5f0a:5901 | 27473 | – |
| INC-15 | `POST /incidents/{incident_id}/missions` | Merged #37 b8a5f0a:4932 | 23141 | – |
| INC-16 | `GET /incidents/{incident_id}/missions/{mission_id}` | Merged #37 b8a5f0a:4985 | 23204 | – |
| INC-17 | `PATCH /incidents/{incident_id}/missions/{mission_id}` | Merged #37 b8a5f0a:5066 | 23295 | – |
| INC-18 | `POST /incidents/{incident_id}/missions/{mission_id}/status` | Merged #37 b8a5f0a:5429 | 23708 | 23734 |
| INC-19 | `GET /incidents/{incident_id}/missions/{mission_id}/history` | Merged #37 b8a5f0a:5346 | 23615 | – |
| INC-20 | `POST /incidents/{incident_id}/missions/{mission_id}/assignments` | Merged #37 b8a5f0a:5129 | 23368 | – |
| INC-21 | `POST /incidents/{incident_id}/missions/{mission_id}/assignments/{assignment_id}/respond` | Merged #37 b8a5f0a:5255 | 23514 | 23550 |
| INC-22 | `POST /incidents/{incident_id}/missions/{mission_id}/assignments/{assignment_id}/release` | Merged #37 b8a5f0a:5192 | 23441 | – |
| INC-23 | `POST /incidents/{incident_id}/positions` | Merged #39 9efc924:6038 | 23799 | 23815 |
| INC-24 | `GET /incidents/{incident_id}/positions/latest` | Merged #39 9efc924:6236 | 24017 | – |
| INC-25 | `GET /incidents/{incident_id}/positions/history` | Merged #39 9efc924:6109 | 23880 | – |
| INC-26 | `POST /incidents/{incident_id}/sos` | Merged #39 9efc924:6445 | 26146 | 26162 |
| INC-27 | `GET /incidents/{incident_id}/sos` | Merged #39 9efc924:6353 | 26044 | – |
| INC-28 | `POST /incidents/{incident_id}/sos/{sos_id}/acknowledge` | Merged #39 9efc924:6516 | 26227 | – |
| INC-29 | `POST /incidents/{incident_id}/sos/{sos_id}/resolve` | Merged #39 9efc924:6569 | 26290 | – |
| INC-30 | `GET /me/notifications` | Merged #42 ba00baa:7620 | 27639 | – |
| INC-31 | `POST /me/notifications/read` | Merged #42 ba00baa:7734 | 27763 | – |
| IMG-01 | `GET /incidents/{incident_id}/capture-sessions` | Merged | 18428 | – |
| IMG-02 | `POST /incidents/{incident_id}/capture-sessions` | Merged | 18573 | – |
| IMG-03 | `GET /incidents/{incident_id}/capture-sessions/{session_id}` | Merged | 18636 | – |
| IMG-04 | `POST /incidents/{incident_id}/capture-sessions/{session_id}/upload-intents` | Merged #43 42be92c:5858 | 18949 | 18975 |
| IMG-05 | `POST /incidents/{incident_id}/capture-sessions/{session_id}/upload-intents/{intent_id}/complete` | Merged #43 42be92c:6002 | 19113 | 19149 |
| IMG-06 | `GET /incidents/{incident_id}/capture-sessions/{session_id}/images` | Merged | 18699 | – |
| IMG-07 | `GET /incidents/{incident_id}/images/{image_id}` | Merged | 21744 | – |
| IMG-08 | `PATCH /incidents/{incident_id}/images/{image_id}/location` | Merged R 25 | 21817 | – |
| IMG-09 | `DELETE /incidents/{incident_id}/images/{image_id}` | Merged R 25 | 21683 | – |
| IMG-10 | `GET /incidents/{incident_id}/rasters` | Merged | 24144 | – |
| IMG-11 | `POST /incidents/{incident_id}/capture-sessions/{session_id}/rasters/register` | Merged | 18858 | 18884 |
| IMG-12 | `POST /incidents/{incident_id}/jobs` | Merged | 22689 | 22705 |
| IMG-13 | `GET /incidents/{incident_id}/jobs` | Merged | 22543 | – |
| IMG-14 | `GET /incidents/{incident_id}/jobs/{job_id}` | Merged | 22770 | – |
| IMG-15 | `POST /incidents/{incident_id}/jobs/{job_id}/retry` | Merged | 22833 | 22859 |
| IMG-16 | `GET /ai-models` | Merged | 14846 | – |
| IMG-17 | `POST /admin/ai-models` | Merged | 13872 | – |
| IMG-18 | `PATCH /admin/ai-models/{model_id}` | Merged | 13923 | – |
| IMG-19 | `POST /admin/ai-models/{model_id}/activate` | Merged | 13986 | – |
| IMG-20 | `GET /incidents/{incident_id}/capture-sessions/{session_id}/upload-intents/{intent_id}` | Merged #43 42be92c:5939 | 19040 | – |
| IMG-21 | `POST /incidents/{incident_id}/import-upload-intents` | Merged #43 42be92c:6206 | 21890 | 21906 |
| IMG-22 | `POST /incidents/{incident_id}/import-upload-intents/{intent_id}/complete` | Merged #43 42be92c:6330 | 22034 | 22060 |
| IMG-23 | `GET /incidents/{incident_id}/import-upload-intents/{intent_id}` | Merged #43 42be92c:6277 | 21971 | – |
| IMG-24 | `GET /incidents/{incident_id}/layers` | Merged | 22914 | – |
| CIT-01 | `POST /citizen/auth/otp/request` | Merged | 15410 | – |
| CIT-02 | `POST /citizen/auth/otp/verify` | Merged R 09 | 15461 | – |
| CIT-03 | `POST /citizen/auth/logout` | Merged | 15379 | – |
| CIT-04 | `GET /citizen/me` | Merged | 15512 | – |
| CIT-05 | `PATCH /citizen/me` | Merged | 15541 | – |
| CIT-06 | `POST /citizen/media/upload-intents` | Merged | 15592 | 15598 |
| CIT-07 | `POST /citizen/media/upload-intents/{intent_id}/complete` | Merged | 15716 | 15732 |
| CIT-08 | `POST /citizen/requests` | Merged | 15892 | 15898 |
| CIT-09 | `GET /citizen/requests` | Merged | 15797 | – |
| CIT-10 | `GET /citizen/requests/{request_id}` | Merged | 15963 | – |
| CIT-11 | `POST /media/upload-intents` | Merged #43 42be92c:8563 | 27814 | 27820 |
| CIT-12 | `POST /media/upload-intents/{intent_id}/complete` | Merged #43 42be92c:8667 | 27938 | 27954 |
| CIT-13 | `GET /media/{media_id}/download-url` | Merged | 28019 | – |
| CIT-14 | `GET /incidents/{incident_id}/citizen-requests` | Merged | 20194 | – |
| CIT-15 | `GET /incidents/{incident_id}/citizen-requests/{request_id}` | Merged | 20347 | – |
| CIT-16 | `POST /incidents/{incident_id}/citizen-requests/{request_id}/verify` | Merged R 31 | 20556 | – |
| CIT-17 | `POST /incidents/{incident_id}/citizen-requests/{request_id}/reject` | Merged | 20483 | – |
| CIT-18 | `POST /incidents/{incident_id}/citizen-requests/{request_id}/duplicate` | Merged | 20410 | – |
| CIT-19 | `GET /admin/citizen-requests/unmatched` | Merged R 04 | 14220 | – |
| CIT-20 | `POST /admin/citizen-requests/{request_id}/triage` | Merged R 04 | 14251 | – |
| CIT-21 | `GET /admin/citizens/{citizen_id}/requests` | Merged R 05 | 14377 | – |
| CIT-22 | `POST /admin/citizens/{citizen_id}/block` | Merged R 05 | 14314 | – |
| CIT-23 | `POST /admin/citizens/{citizen_id}/unblock` | Merged R 05 | 14430 | – |
| CIT-24 | `GET /citizen/media/upload-intents/{intent_id}` | Merged | 15663 | – |
| CIT-25 | `GET /media/upload-intents/{intent_id}` | Merged #43 42be92c:8624 | 27885 | – |
| BLD-01 | `GET /incidents/{incident_id}/buildings` | Merged | 17459 | – |
| BLD-02 | `POST /incidents/{incident_id}/buildings` | Merged | 17652 | – |
| BLD-03 | `POST /incidents/{incident_id}/buildings/import` | Merged | 17715 | 17731 |
| BLD-04 | `GET /incidents/{incident_id}/buildings/{building_id}` | Merged | 17796 | – |
| BLD-05 | `PATCH /incidents/{incident_id}/buildings/{building_id}` | Merged | 17857 | – |
| BLD-06 | `GET /incidents/{incident_id}/buildings/{building_id}/imagery` | Merged | 18361 | – |
| BLD-07 | `GET /incidents/{incident_id}/buildings/{building_id}/assessments` | Merged | 17930 | – |
| BLD-08 | `POST /incidents/{incident_id}/buildings/{building_id}/assessments/{assessment_id}/review` | Merged | 18114 | – |
| BLD-09 | `POST /incidents/{incident_id}/buildings/{building_id}/assessments/propose` | Merged R 26 | 18023 | 18049 |
| BLD-10 | `GET /incidents/{incident_id}/buildings/{building_id}/cost-estimates` | Merged | 18197 | – |
| BLD-11 | `POST /incidents/{incident_id}/buildings/{building_id}/cost-estimates` | Merged | 18288 | – |
| BLD-12 | `GET /incidents/{incident_id}/damage-summary` | Merged | 20640 | – |
| BLD-13 | `GET /cost-profiles` | Merged | 16016 | – |
| BLD-14 | `GET /cost-profiles/{profile_id}` | Merged | 16174 | – |
| BLD-15 | `POST /cost-profiles` | Merged | 16123 | – |
| BLD-16 | `PATCH /cost-profiles/{profile_id}` | Merged | 16225 | – |
| RD-01 | `GET /incidents/{incident_id}/roads` | Merged | 25133 | – |
| RD-02 | `GET /incidents/{incident_id}/roads/{segment_id}` | Merged | 25404 | – |
| RD-03 | `GET /incidents/{incident_id}/roads/{segment_id}/observations` | Merged | 25468 | – |
| RD-04 | `POST /incidents/{incident_id}/roads/{segment_id}/observations` | Merged R 30 | 25560 | 25587 |
| RD-05 | `POST /incidents/{incident_id}/roads/import` | Merged | 25323 | 25339 |
| CS-01 | `GET /incidents/{incident_id}/detections` | Merged | 20714 | – |
| CS-02 | `GET /incidents/{incident_id}/detections/{detection_id}` | Merged | 20929 | – |
| CS-03 | `POST /incidents/{incident_id}/detections/{detection_id}/review` | Merged R 07 | 20993 | – |
| CS-04 | `GET /incidents/{incident_id}/tracks` | Merged | 26426 | – |
| CS-05 | `GET /incidents/{incident_id}/tracks/{track_id}` | Merged | 26575 | – |
| CS-06 | `POST /incidents/{incident_id}/tracks/{track_id}/convert-to-case` | Merged | 26638 | – |
| CS-07 | `GET /incidents/{incident_id}/cases` | Merged | 19214 | – |
| CS-08 | `GET /me/cases` | Merged | 27140 | – |
| CS-09 | `POST /incidents/{incident_id}/cases` | Merged | 19417 | 19433 |
| CS-10 | `GET /incidents/{incident_id}/cases/{case_id}` | Merged | 19498 | – |
| CS-11 | `PATCH /incidents/{incident_id}/cases/{case_id}` | Merged | 19559 | 19585 |
| CS-12 | `POST /incidents/{incident_id}/cases/{case_id}/verify` | Merged | 20121 | – |
| CS-13 | `POST /incidents/{incident_id}/cases/{case_id}/assign` | Merged | 19650 | – |
| CS-14 | `POST /incidents/{incident_id}/cases/{case_id}/triage` | Merged | 20030 | 20056 |
| CS-15 | `POST /incidents/{incident_id}/cases/{case_id}/status` | Merged | 19939 | 19965 |
| CS-16 | `GET /incidents/{incident_id}/cases/{case_id}/events` | Merged | 19723 | – |
| CS-17 | `POST /incidents/{incident_id}/cases/{case_id}/events` | Merged | 19837 | 19863 |
| CS-18 | `GET /facilities` | Merged | 16288 | – |
| CS-19 | `POST /facilities` | Merged | 16416 | – |
| CS-20 | `PATCH /facilities/{facility_id}` | Merged | 16467 | – |
| HZ-01 | `GET /incidents/{incident_id}/hazards` | Merged | 21282 | – |
| HZ-02 | `POST /incidents/{incident_id}/hazards` | Merged R 01/12 | 21466 | 21482 |
| HZ-03 | `GET /incidents/{incident_id}/hazards/{hazard_id}` | Merged | 21547 | – |
| HZ-04 | `POST /incidents/{incident_id}/hazards/{hazard_id}/status` | Merged | 21610 | – |
| HZ-05 | `GET /incidents/{incident_id}/infrastructure-assets` | Merged | 22125 | – |
| HZ-06 | `POST /incidents/{incident_id}/infrastructure-assets` | Merged | 22271 | – |
| HZ-07 | `PATCH /incidents/{incident_id}/infrastructure-assets/{asset_id}` | Merged | 22334 | – |
| HZ-08 | `POST /incidents/{incident_id}/infrastructure-assets/{asset_id}/power-state` | Merged | 22407 | – |
| HZ-09 | `POST /integrations/utility/power-states` | Merged R 37 | 27029 | – |
| HZ-17 | `GET /alerts/active` | Merged | 14962 | – |
| HZ-10 | `GET /incidents/{incident_id}/alerts` | Merged | 17122 | – |
| HZ-11 | `GET /incidents/{incident_id}/alerts/{alert_id}` | Merged | 17260 | – |
| HZ-12 | `POST /incidents/{incident_id}/alerts/{alert_id}/acknowledge` | Merged | 17323 | – |
| HZ-13 | `POST /incidents/{incident_id}/alerts/{alert_id}/resolve` | Merged | 17386 | – |
| HZ-14 | `GET /hazard-rules` | Merged | 16530 | – |
| HZ-15 | `POST /admin/hazard-rules` | Merged | 14493 | – |
| HZ-16 | `PATCH /admin/hazard-rules/{rule_id}` | Merged | 14544 | – |
| RT-01 | `POST /incidents/{incident_id}/routes/plan` | Merged | 25851 | – |
| RT-02 | `POST /incidents/{incident_id}/routes` | Merged | 25788 | – |
| RT-03 | `GET /incidents/{incident_id}/routes` | Merged | 25652 | – |
| RT-04 | `GET /incidents/{incident_id}/routes/{route_id}` | Merged | 25914 | – |
| RT-05 | `GET /me/missions/{mission_id}/route` | Merged | 27586 | – |
| RP-01 | `GET /incidents/{incident_id}/reports` | Merged | 24311 | – |
| RP-02 | `POST /incidents/{incident_id}/reports` | Merged | 24437 | – |
| RP-03 | `GET /incidents/{incident_id}/reports/{report_id}` | Merged | 24500 | – |
| RP-04 | `PATCH /incidents/{incident_id}/reports/{report_id}` | Merged R 03 | 24561 | – |
| RP-05 | `POST /incidents/{incident_id}/reports/{report_id}/submit` | Merged R 03 | 25070 | – |
| RP-06 | `POST /incidents/{incident_id}/reports/{report_id}/return` | Merged | 24924 | – |
| RP-07 | `POST /incidents/{incident_id}/reports/{report_id}/approve` | Merged | 24634 | – |
| RP-08 | `POST /incidents/{incident_id}/reports/{report_id}/publish` | Merged | 24861 | – |
| RP-09 | `POST /incidents/{incident_id}/reports/{report_id}/shares` | Merged | 24997 | – |
| RP-10 | `POST /incidents/{incident_id}/reports/{report_id}/export-pdf` | Merged R 06 | 24707 | 24733 |
| RP-11 | `GET /incidents/{incident_id}/reports/{report_id}/pdf` | Merged | 24798 | – |
| RP-12 | `POST /incidents/{incident_id}/similar-incidents` | Merged | 25977 | – |
| RP-13 | `GET /incidents/{incident_id}/exports/geojson` | Merged | 21190 | – |
| EV-01 | `GET /incidents/{incident_id}/events` | Merged #33 cc9a864:740 | 21067 | – |
| ID-A | `GET /agencies/{agency_id}` | Merged #34 76edc34:1767 | 14732 | – |
| ID-B | `POST /users/{user_id}/invitation` | Merged #34 76edc34:2552 | 28983 | – |
