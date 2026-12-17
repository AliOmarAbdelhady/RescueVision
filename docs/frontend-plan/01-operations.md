# 01 · Operation register

Every path below follows `/api/v1`. IDs are shorthand for these exact operations throughout the plan. ID-A and ID-B are local aliases for two additional operations. Ranges include both ends.

- **Merged** means the exact method and path exist in the checked-in OpenAPI document. The register covers 194 operations across 160 paths. 28 operations declare an Idempotency-Key header. Recheck request variants, roles and event versions independently after each rebase.
- **#** cites an introducing PR where recorded. **R** denotes a refusal for the action or a subset of callers. See [05](05-gaps.md) for owner decisions including OD-43.
- **O** and **Key** point to the method and Idempotency-Key in merged OpenAPI. A dash excludes automatic replay. Human decisions always require explicit interaction.

| ID | Method and path | Availability | O line | Key |
|---|---|---|---:|---:|
| ID-01 | `POST /auth/login` | Merged #28 66d05a3:456 | 15085 | – |
| ID-02 | `POST /auth/mfa/verify` | Merged | 15195 | – |
| ID-03 | `POST /auth/refresh` | Merged #28 66d05a3:611 | 15334 | – |
| ID-04 | `POST /auth/logout` | Merged #28 66d05a3:497 | 15144 | – |
| ID-05 | `POST /auth/invitations/accept` | Merged #28 66d05a3:422 | 15041 | – |
| ID-06 | `POST /auth/password-reset/request` | Merged #28 66d05a3:572 | 15290 | – |
| ID-07 | `POST /auth/password-reset/confirm` | Merged #28 66d05a3:538 | 15246 | – |
| ID-08 | `GET /me` | Merged #28 66d05a3:652 | 27168 | – |
| ID-09 | `PATCH /me` | Merged #28 66d05a3:671 | 27197 | – |
| ID-10 | `POST /me/mfa/enroll` | Merged | 27550 | – |
| ID-11 | `POST /me/mfa/confirm` | Merged | 27499 | – |
| ID-12 | `POST /me/devices` | Merged #42 ba00baa:7403 | 27365 | 27371 |
| ID-13 | `DELETE /me/devices/{device_id}` | Merged #42 ba00baa:7474 | 27446 | – |
| ID-14 | `GET /view-presets/current` | Merged #40 c63126c:8365 | 29514 | – |
| ID-15 | `GET /roles` | Merged #34 76edc34:2264 | 28180 | – |
| ID-16 | `GET /agencies` | Merged #34 76edc34:1652 | 14613 | – |
| ID-17 | `POST /admin/agencies` | Merged #34 76edc34:1440 | 13827 | – |
| ID-18 | `PATCH /agencies/{agency_id}` | Merged #34 76edc34:1808 | 14789 | – |
| ID-19 | `GET /users` | Merged #34 76edc34:2285 | 28766 | – |
| ID-20 | `GET /users/{user_id}` | Merged #34 76edc34:2458 | 28977 | – |
| ID-21 | `POST /users` | Merged #34 76edc34:2417 | 28926 | – |
| ID-22 | `PATCH /users/{user_id}` | Merged #34 76edc34:2499 | 29028 | – |
| ID-23 | `POST /users/{user_id}/suspend` | Merged #34 76edc34:2638 | 29197 | – |
| ID-24 | `POST /users/{user_id}/reactivate` | Merged #34 76edc34:2595 | 29144 | – |
| ID-25 | `GET /teams` | Merged #35 5263257:2893 | 28211 | – |
| ID-26 | `POST /teams` | Merged #35 5263257:3016 / R 10 | 28344 | – |
| ID-27 | `PATCH /teams/{team_id}` | Merged #35 5263257:3057 / R 10 | 28395 | – |
| ID-28 | `GET /teams/{team_id}/members` | Merged #35 5263257:3110 | 28458 | – |
| ID-29 | `POST /teams/{team_id}/members` | Merged #35 5263257:3191 / R 10 | 28549 | – |
| ID-30 | `PATCH /teams/{team_id}/members/{user_id}` | Merged #35 5263257:3255 / R 10 | 28630 | – |
| ID-31 | `POST /teams/{team_id}/members/{user_id}/remove` | Merged #35 5263257:3318 / R 10 | 28703 | – |
| ID-32 | `GET /vehicles` | Merged #35 5263257:3767 | 29250 | – |
| ID-33 | `POST /vehicles` | Merged #35 5263257:3907 / R 10 | 29400 | – |
| ID-34 | `PATCH /vehicles/{vehicle_id}` | Merged #35 5263257:3948 / R 10 | 29451 | – |
| ID-35 | `GET /admin/audit-log` | Merged #34 76edc34:1481 | 14045 | – |
| INC-01 | `GET /incidents` | Merged #36 ce9177e:3391 | 16652 | – |
| INC-02 | `POST /incidents` | Merged #36 ce9177e:3536 | 16807 | – |
| INC-03 | `GET /incidents/{incident_id}` | Merged #36 ce9177e:3577 | 16858 | – |
| INC-04 | `PATCH /incidents/{incident_id}` | Merged #36 ce9177e:3648 | 16939 | – |
| INC-05 | `POST /incidents/{incident_id}/status` | Merged #36 ce9177e:3973 | 26471 | – |
| INC-06 | `POST /incidents/{incident_id}/agencies` | Merged #36 ce9177e:3701 | 17002 | – |
| INC-07 | `POST /incidents/{incident_id}/invitations/respond` | Merged #36 ce9177e:3920 | 22486 | – |
| INC-08 | `POST /incidents/{incident_id}/agencies/{agency_id}/withdraw` | Merged #36 ce9177e:3754 / R 11 | 17065 | – |
| INC-09 | `GET /incidents/{incident_id}/zones` | Merged #36 ce9177e:4026 | 26819 | – |
| INC-10 | `POST /incidents/{incident_id}/zones` | Merged #36 ce9177e:4137 | 26940 | – |
| INC-11 | `PATCH /incidents/{incident_id}/zones/{zone_id}` | Merged #36 ce9177e:4241 | 27064 | – |
| INC-12 | `DELETE /incidents/{incident_id}/zones/{zone_id}` | Merged #36 ce9177e:4190 | 27003 | – |
| INC-13 | `GET /incidents/{incident_id}/missions` | Merged #37 b8a5f0a:4768 | 22973 | – |
| INC-14 | `GET /me/missions` | Merged #37 b8a5f0a:5901 | 27581 | – |
| INC-15 | `POST /incidents/{incident_id}/missions` | Merged #37 b8a5f0a:4932 | 23147 | – |
| INC-16 | `GET /incidents/{incident_id}/missions/{mission_id}` | Merged #37 b8a5f0a:4985 | 23210 | – |
| INC-17 | `PATCH /incidents/{incident_id}/missions/{mission_id}` | Merged #37 b8a5f0a:5066 | 23301 | – |
| INC-18 | `POST /incidents/{incident_id}/missions/{mission_id}/status` | Merged #37 b8a5f0a:5429 | 23714 | 23740 |
| INC-19 | `GET /incidents/{incident_id}/missions/{mission_id}/history` | Merged #37 b8a5f0a:5346 | 23621 | – |
| INC-20 | `POST /incidents/{incident_id}/missions/{mission_id}/assignments` | Merged #37 b8a5f0a:5129 | 23374 | – |
| INC-21 | `POST /incidents/{incident_id}/missions/{mission_id}/assignments/{assignment_id}/respond` | Merged #37 b8a5f0a:5255 | 23520 | 23556 |
| INC-22 | `POST /incidents/{incident_id}/missions/{mission_id}/assignments/{assignment_id}/release` | Merged #37 b8a5f0a:5192 | 23447 | – |
| INC-23 | `POST /incidents/{incident_id}/positions` | Merged #39 9efc924:6038 | 23805 | 23821 |
| INC-24 | `GET /incidents/{incident_id}/positions/latest` | Merged #39 9efc924:6236 | 24023 | – |
| INC-25 | `GET /incidents/{incident_id}/positions/history` | Merged #39 9efc924:6109 | 23886 | – |
| INC-26 | `POST /incidents/{incident_id}/sos` | Merged #39 9efc924:6445 | 26254 | 26270 |
| INC-27 | `GET /incidents/{incident_id}/sos` | Merged #39 9efc924:6353 | 26152 | – |
| INC-28 | `POST /incidents/{incident_id}/sos/{sos_id}/acknowledge` | Merged #39 9efc924:6516 | 26335 | – |
| INC-29 | `POST /incidents/{incident_id}/sos/{sos_id}/resolve` | Merged #39 9efc924:6569 | 26398 | – |
| INC-30 | `GET /me/notifications` | Merged #42 ba00baa:7620 | 27747 | – |
| INC-31 | `POST /me/notifications/read` | Merged #42 ba00baa:7734 | 27871 | – |
| IMG-01 | `GET /incidents/{incident_id}/capture-sessions` | Merged | 18434 | – |
| IMG-02 | `POST /incidents/{incident_id}/capture-sessions` | Merged | 18579 | – |
| IMG-03 | `GET /incidents/{incident_id}/capture-sessions/{session_id}` | Merged | 18642 | – |
| IMG-04 | `POST /incidents/{incident_id}/capture-sessions/{session_id}/upload-intents` | Merged #43 42be92c:5858 | 18955 | 18981 |
| IMG-05 | `POST /incidents/{incident_id}/capture-sessions/{session_id}/upload-intents/{intent_id}/complete` | Merged #43 42be92c:6002 | 19119 | 19155 |
| IMG-06 | `GET /incidents/{incident_id}/capture-sessions/{session_id}/images` | Merged | 18705 | – |
| IMG-07 | `GET /incidents/{incident_id}/images/{image_id}` | Merged | 21750 | – |
| IMG-08 | `PATCH /incidents/{incident_id}/images/{image_id}/location` | Merged R 25 | 21823 | – |
| IMG-09 | `DELETE /incidents/{incident_id}/images/{image_id}` | Merged R 25 | 21689 | – |
| IMG-10 | `GET /incidents/{incident_id}/rasters` | Merged | 24150 | – |
| IMG-11 | `POST /incidents/{incident_id}/capture-sessions/{session_id}/rasters/register` | Merged | 18864 | 18890 |
| IMG-12 | `POST /incidents/{incident_id}/jobs` | Merged | 22695 | 22711 |
| IMG-13 | `GET /incidents/{incident_id}/jobs` | Merged | 22549 | – |
| IMG-14 | `GET /incidents/{incident_id}/jobs/{job_id}` | Merged | 22776 | – |
| IMG-15 | `POST /incidents/{incident_id}/jobs/{job_id}/retry` | Merged | 22839 | 22865 |
| IMG-16 | `GET /ai-models` | Merged | 14852 | – |
| IMG-17 | `POST /admin/ai-models` | Merged | 13878 | – |
| IMG-18 | `PATCH /admin/ai-models/{model_id}` | Merged | 13929 | – |
| IMG-19 | `POST /admin/ai-models/{model_id}/activate` | Merged | 13992 | – |
| IMG-20 | `GET /incidents/{incident_id}/capture-sessions/{session_id}/upload-intents/{intent_id}` | Merged #43 42be92c:5939 | 19046 | – |
| IMG-21 | `POST /incidents/{incident_id}/import-upload-intents` | Merged #43 42be92c:6206 | 21896 | 21912 |
| IMG-22 | `POST /incidents/{incident_id}/import-upload-intents/{intent_id}/complete` | Merged #43 42be92c:6330 | 22040 | 22066 |
| IMG-23 | `GET /incidents/{incident_id}/import-upload-intents/{intent_id}` | Merged #43 42be92c:6277 | 21977 | – |
| IMG-24 | `GET /incidents/{incident_id}/layers` | Merged | 22920 | – |
| CIT-01 | `POST /citizen/auth/otp/request` | Merged | 15416 | – |
| CIT-02 | `POST /citizen/auth/otp/verify` | Merged R 09 | 15467 | – |
| CIT-03 | `POST /citizen/auth/logout` | Merged | 15385 | – |
| CIT-04 | `GET /citizen/me` | Merged | 15518 | – |
| CIT-05 | `PATCH /citizen/me` | Merged | 15547 | – |
| CIT-06 | `POST /citizen/media/upload-intents` | Merged | 15598 | 15604 |
| CIT-07 | `POST /citizen/media/upload-intents/{intent_id}/complete` | Merged | 15722 | 15738 |
| CIT-08 | `POST /citizen/requests` | Merged | 15898 | 15904 |
| CIT-09 | `GET /citizen/requests` | Merged | 15803 | – |
| CIT-10 | `GET /citizen/requests/{request_id}` | Merged | 15969 | – |
| CIT-11 | `POST /media/upload-intents` | Merged #43 42be92c:8563 | 27922 | 27928 |
| CIT-12 | `POST /media/upload-intents/{intent_id}/complete` | Merged #43 42be92c:8667 | 28046 | 28062 |
| CIT-13 | `GET /media/{media_id}/download-url` | Merged | 28127 | – |
| CIT-14 | `GET /incidents/{incident_id}/citizen-requests` | Merged | 20200 | – |
| CIT-15 | `GET /incidents/{incident_id}/citizen-requests/{request_id}` | Merged | 20353 | – |
| CIT-16 | `POST /incidents/{incident_id}/citizen-requests/{request_id}/verify` | Merged R 31 | 20562 | – |
| CIT-17 | `POST /incidents/{incident_id}/citizen-requests/{request_id}/reject` | Merged | 20489 | – |
| CIT-18 | `POST /incidents/{incident_id}/citizen-requests/{request_id}/duplicate` | Merged | 20416 | – |
| CIT-19 | `GET /admin/citizen-requests/unmatched` | Merged R 04 | 14226 | – |
| CIT-20 | `POST /admin/citizen-requests/{request_id}/triage` | Merged R 04 | 14257 | – |
| CIT-21 | `GET /admin/citizens/{citizen_id}/requests` | Merged R 05 | 14383 | – |
| CIT-22 | `POST /admin/citizens/{citizen_id}/block` | Merged R 05 | 14320 | – |
| CIT-23 | `POST /admin/citizens/{citizen_id}/unblock` | Merged R 05 | 14436 | – |
| CIT-24 | `GET /citizen/media/upload-intents/{intent_id}` | Merged | 15669 | – |
| CIT-25 | `GET /media/upload-intents/{intent_id}` | Merged #43 42be92c:8624 | 27993 | – |
| BLD-01 | `GET /incidents/{incident_id}/buildings` | Merged | 17465 | – |
| BLD-02 | `POST /incidents/{incident_id}/buildings` | Merged | 17658 | – |
| BLD-03 | `POST /incidents/{incident_id}/buildings/import` | Merged | 17721 | 17737 |
| BLD-04 | `GET /incidents/{incident_id}/buildings/{building_id}` | Merged | 17802 | – |
| BLD-05 | `PATCH /incidents/{incident_id}/buildings/{building_id}` | Merged | 17863 | – |
| BLD-06 | `GET /incidents/{incident_id}/buildings/{building_id}/imagery` | Merged | 18367 | – |
| BLD-07 | `GET /incidents/{incident_id}/buildings/{building_id}/assessments` | Merged | 17936 | – |
| BLD-08 | `POST /incidents/{incident_id}/buildings/{building_id}/assessments/{assessment_id}/review` | Merged | 18120 | – |
| BLD-09 | `POST /incidents/{incident_id}/buildings/{building_id}/assessments/propose` | Merged R 26 | 18029 | 18055 |
| BLD-10 | `GET /incidents/{incident_id}/buildings/{building_id}/cost-estimates` | Merged | 18203 | – |
| BLD-11 | `POST /incidents/{incident_id}/buildings/{building_id}/cost-estimates` | Merged | 18294 | – |
| BLD-12 | `GET /incidents/{incident_id}/damage-summary` | Merged | 20646 | – |
| BLD-13 | `GET /cost-profiles` | Merged | 16022 | – |
| BLD-14 | `GET /cost-profiles/{profile_id}` | Merged | 16180 | – |
| BLD-15 | `POST /cost-profiles` | Merged | 16129 | – |
| BLD-16 | `PATCH /cost-profiles/{profile_id}` | Merged | 16231 | – |
| RD-01 | `GET /incidents/{incident_id}/roads` | Merged | 25241 | – |
| RD-02 | `GET /incidents/{incident_id}/roads/{segment_id}` | Merged | 25512 | – |
| RD-03 | `GET /incidents/{incident_id}/roads/{segment_id}/observations` | Merged | 25576 | – |
| RD-04 | `POST /incidents/{incident_id}/roads/{segment_id}/observations` | Merged R 30 | 25668 | 25695 |
| RD-05 | `POST /incidents/{incident_id}/roads/import` | Merged | 25431 | 25447 |
| CS-01 | `GET /incidents/{incident_id}/detections` | Merged | 20720 | – |
| CS-02 | `GET /incidents/{incident_id}/detections/{detection_id}` | Merged | 20935 | – |
| CS-03 | `POST /incidents/{incident_id}/detections/{detection_id}/review` | Merged R 07 | 20999 | – |
| CS-04 | `GET /incidents/{incident_id}/tracks` | Merged | 26534 | – |
| CS-05 | `GET /incidents/{incident_id}/tracks/{track_id}` | Merged | 26683 | – |
| CS-06 | `POST /incidents/{incident_id}/tracks/{track_id}/convert-to-case` | Merged | 26746 | – |
| CS-07 | `GET /incidents/{incident_id}/cases` | Merged | 19220 | – |
| CS-08 | `GET /me/cases` | Merged | 27248 | – |
| CS-09 | `POST /incidents/{incident_id}/cases` | Merged | 19423 | 19439 |
| CS-10 | `GET /incidents/{incident_id}/cases/{case_id}` | Merged | 19504 | – |
| CS-11 | `PATCH /incidents/{incident_id}/cases/{case_id}` | Merged | 19565 | 19591 |
| CS-12 | `POST /incidents/{incident_id}/cases/{case_id}/verify` | Merged | 20127 | – |
| CS-13 | `POST /incidents/{incident_id}/cases/{case_id}/assign` | Merged | 19656 | – |
| CS-14 | `POST /incidents/{incident_id}/cases/{case_id}/triage` | Merged | 20036 | 20062 |
| CS-15 | `POST /incidents/{incident_id}/cases/{case_id}/status` | Merged | 19945 | 19971 |
| CS-16 | `GET /incidents/{incident_id}/cases/{case_id}/events` | Merged | 19729 | – |
| CS-17 | `POST /incidents/{incident_id}/cases/{case_id}/events` | Merged | 19843 | 19869 |
| CS-18 | `GET /facilities` | Merged | 16294 | – |
| CS-19 | `POST /facilities` | Merged | 16422 | – |
| CS-20 | `PATCH /facilities/{facility_id}` | Merged | 16473 | – |
| HZ-01 | `GET /incidents/{incident_id}/hazards` | Merged | 21288 | – |
| HZ-02 | `POST /incidents/{incident_id}/hazards` | Merged R 01/12 | 21472 | 21488 |
| HZ-03 | `GET /incidents/{incident_id}/hazards/{hazard_id}` | Merged | 21553 | – |
| HZ-04 | `POST /incidents/{incident_id}/hazards/{hazard_id}/status` | Merged | 21616 | – |
| HZ-05 | `GET /incidents/{incident_id}/infrastructure-assets` | Merged | 22131 | – |
| HZ-06 | `POST /incidents/{incident_id}/infrastructure-assets` | Merged | 22277 | – |
| HZ-07 | `PATCH /incidents/{incident_id}/infrastructure-assets/{asset_id}` | Merged | 22340 | – |
| HZ-08 | `POST /incidents/{incident_id}/infrastructure-assets/{asset_id}/power-state` | Merged | 22413 | – |
| HZ-09 | `POST /integrations/utility/power-states` | Merged R 37 | 27137 | – |
| HZ-17 | `GET /alerts/active` | Merged | 14968 | – |
| HZ-10 | `GET /incidents/{incident_id}/alerts` | Merged | 17128 | – |
| HZ-11 | `GET /incidents/{incident_id}/alerts/{alert_id}` | Merged | 17266 | – |
| HZ-12 | `POST /incidents/{incident_id}/alerts/{alert_id}/acknowledge` | Merged | 17329 | – |
| HZ-13 | `POST /incidents/{incident_id}/alerts/{alert_id}/resolve` | Merged | 17392 | – |
| HZ-14 | `GET /hazard-rules` | Merged | 16536 | – |
| HZ-15 | `POST /admin/hazard-rules` | Merged | 14499 | – |
| HZ-16 | `PATCH /admin/hazard-rules/{rule_id}` | Merged | 14550 | – |
| RT-01 | `POST /incidents/{incident_id}/routes/plan` | Merged | 25959 | – |
| RT-02 | `POST /incidents/{incident_id}/routes` | Merged | 25896 | – |
| RT-03 | `GET /incidents/{incident_id}/routes` | Merged | 25760 | – |
| RT-04 | `GET /incidents/{incident_id}/routes/{route_id}` | Merged | 26022 | – |
| RT-05 | `GET /me/missions/{mission_id}/route` | Merged | 27694 | – |
| RP-01 | `GET /incidents/{incident_id}/reports` | Merged | 24317 | – |
| RP-02 | `POST /incidents/{incident_id}/reports` | Merged | 24443 | – |
| RP-03 | `GET /incidents/{incident_id}/reports/{report_id}` | Merged | 24506 | – |
| RP-04 | `PATCH /incidents/{incident_id}/reports/{report_id}` | Merged R 03 | 24567 | – |
| RP-05 | `POST /incidents/{incident_id}/reports/{report_id}/submit` | Merged R 03 | 25161 | – |
| RP-06 | `POST /incidents/{incident_id}/reports/{report_id}/return` | Merged | 24981 | – |
| RP-07 | `POST /incidents/{incident_id}/reports/{report_id}/approve` | Merged | 24657 | – |
| RP-08 | `POST /incidents/{incident_id}/reports/{report_id}/publish` | Merged | 24901 | – |
| RP-09 | `POST /incidents/{incident_id}/reports/{report_id}/shares` | Merged | 25071 | – |
| RP-10 | `POST /incidents/{incident_id}/reports/{report_id}/export-pdf` | Merged R 06 | 24747 | 24773 |
| RP-11 | `GET /incidents/{incident_id}/reports/{report_id}/pdf` | Merged | 24838 | – |
| RP-12 | `POST /incidents/{incident_id}/similar-incidents` | Merged | 26085 | – |
| RP-13 | `GET /incidents/{incident_id}/exports/geojson` | Merged | 21196 | – |
| EV-01 | `GET /incidents/{incident_id}/events` | Merged #33 cc9a864:740 | 21073 | – |
| ID-A | `GET /agencies/{agency_id}` | Merged #34 76edc34:1767 | 14738 | – |
| ID-B | `POST /users/{user_id}/invitation` | Merged #34 76edc34:2552 | 29091 | – |
