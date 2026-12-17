# 01 · Operation register

Every path below follows `/api/v1`. IDs are shorthand for these exact operations throughout the plan. ID-A and ID-B are local aliases for two additional operations. Ranges include both ends.

- **Merged** means the exact method and path exist in the checked-in OpenAPI document. The register covers 195 operations across 161 paths. 28 operations declare an Idempotency-Key header. Recheck request variants, roles and event versions independently after each rebase.
- **#** cites an introducing PR where recorded. **R** denotes a refusal for the action or a subset of callers. See [05](05-gaps.md) for owner decisions including OD-43.
- **O** and **Key** point to the method and Idempotency-Key in merged OpenAPI. A dash excludes automatic replay. Human decisions always require explicit interaction.

| ID | Method and path | Availability | O line | Key |
|---|---|---|---:|---:|
| ID-01 | `POST /auth/login` | Merged #28 66d05a3:456 | 15170 | – |
| ID-02 | `POST /auth/mfa/verify` | Merged | 15280 | – |
| ID-03 | `POST /auth/refresh` | Merged #28 66d05a3:611 | 15419 | – |
| ID-04 | `POST /auth/logout` | Merged #28 66d05a3:497 | 15229 | – |
| ID-05 | `POST /auth/invitations/accept` | Merged #28 66d05a3:422 | 15126 | – |
| ID-06 | `POST /auth/password-reset/request` | Merged #28 66d05a3:572 | 15375 | – |
| ID-07 | `POST /auth/password-reset/confirm` | Merged #28 66d05a3:538 | 15331 | – |
| ID-08 | `GET /me` | Merged #28 66d05a3:652 | 27253 | – |
| ID-09 | `PATCH /me` | Merged #28 66d05a3:671 | 27282 | – |
| ID-10 | `POST /me/mfa/enroll` | Merged | 27635 | – |
| ID-11 | `POST /me/mfa/confirm` | Merged | 27584 | – |
| ID-12 | `POST /me/devices` | Merged #42 ba00baa:7403 | 27450 | 27456 |
| ID-13 | `DELETE /me/devices/{device_id}` | Merged #42 ba00baa:7474 | 27531 | – |
| ID-14 | `GET /view-presets/current` | Merged #40 c63126c:8365 | 29717 | – |
| ID-15 | `GET /roles` | Merged #34 76edc34:2264 | 28383 | – |
| ID-16 | `GET /agencies` | Merged #34 76edc34:1652 | 14698 | – |
| ID-17 | `POST /admin/agencies` | Merged #34 76edc34:1440 | 13895 | – |
| ID-18 | `PATCH /agencies/{agency_id}` | Merged #34 76edc34:1808 | 14874 | – |
| ID-19 | `GET /users` | Merged #34 76edc34:2285 | 28969 | – |
| ID-20 | `GET /users/{user_id}` | Merged #34 76edc34:2458 | 29180 | – |
| ID-21 | `POST /users` | Merged #34 76edc34:2417 | 29129 | – |
| ID-22 | `PATCH /users/{user_id}` | Merged #34 76edc34:2499 | 29231 | – |
| ID-23 | `POST /users/{user_id}/suspend` | Merged #34 76edc34:2638 | 29400 | – |
| ID-24 | `POST /users/{user_id}/reactivate` | Merged #34 76edc34:2595 | 29347 | – |
| ID-25 | `GET /teams` | Merged #35 5263257:2893 | 28414 | – |
| ID-26 | `POST /teams` | Merged #35 5263257:3016 / R 10 | 28547 | – |
| ID-27 | `PATCH /teams/{team_id}` | Merged #35 5263257:3057 / R 10 | 28598 | – |
| ID-28 | `GET /teams/{team_id}/members` | Merged #35 5263257:3110 | 28661 | – |
| ID-29 | `POST /teams/{team_id}/members` | Merged #35 5263257:3191 / R 10 | 28752 | – |
| ID-30 | `PATCH /teams/{team_id}/members/{user_id}` | Merged #35 5263257:3255 / R 10 | 28833 | – |
| ID-31 | `POST /teams/{team_id}/members/{user_id}/remove` | Merged #35 5263257:3318 / R 10 | 28906 | – |
| ID-32 | `GET /vehicles` | Merged #35 5263257:3767 | 29453 | – |
| ID-33 | `POST /vehicles` | Merged #35 5263257:3907 / R 10 | 29603 | – |
| ID-34 | `PATCH /vehicles/{vehicle_id}` | Merged #35 5263257:3948 / R 10 | 29654 | – |
| ID-35 | `GET /admin/audit-log` | Merged #34 76edc34:1481 | 14130 | – |
| INC-01 | `GET /incidents` | Merged #36 ce9177e:3391 | 16737 | – |
| INC-02 | `POST /incidents` | Merged #36 ce9177e:3536 | 16892 | – |
| INC-03 | `GET /incidents/{incident_id}` | Merged #36 ce9177e:3577 | 16943 | – |
| INC-04 | `PATCH /incidents/{incident_id}` | Merged #36 ce9177e:3648 | 17024 | – |
| INC-05 | `POST /incidents/{incident_id}/status` | Merged #36 ce9177e:3973 | 26556 | – |
| INC-06 | `POST /incidents/{incident_id}/agencies` | Merged #36 ce9177e:3701 | 17087 | – |
| INC-07 | `POST /incidents/{incident_id}/invitations/respond` | Merged #36 ce9177e:3920 | 22571 | – |
| INC-08 | `POST /incidents/{incident_id}/agencies/{agency_id}/withdraw` | Merged #36 ce9177e:3754 / R 11 | 17150 | – |
| INC-09 | `GET /incidents/{incident_id}/zones` | Merged #36 ce9177e:4026 | 26904 | – |
| INC-10 | `POST /incidents/{incident_id}/zones` | Merged #36 ce9177e:4137 | 27025 | – |
| INC-11 | `PATCH /incidents/{incident_id}/zones/{zone_id}` | Merged #36 ce9177e:4241 | 27149 | – |
| INC-12 | `DELETE /incidents/{incident_id}/zones/{zone_id}` | Merged #36 ce9177e:4190 | 27088 | – |
| INC-13 | `GET /incidents/{incident_id}/missions` | Merged #37 b8a5f0a:4768 | 23058 | – |
| INC-14 | `GET /me/missions` | Merged #37 b8a5f0a:5901 | 27666 | – |
| INC-15 | `POST /incidents/{incident_id}/missions` | Merged #37 b8a5f0a:4932 | 23232 | – |
| INC-16 | `GET /incidents/{incident_id}/missions/{mission_id}` | Merged #37 b8a5f0a:4985 | 23295 | – |
| INC-17 | `PATCH /incidents/{incident_id}/missions/{mission_id}` | Merged #37 b8a5f0a:5066 | 23386 | – |
| INC-18 | `POST /incidents/{incident_id}/missions/{mission_id}/status` | Merged #37 b8a5f0a:5429 | 23799 | 23825 |
| INC-19 | `GET /incidents/{incident_id}/missions/{mission_id}/history` | Merged #37 b8a5f0a:5346 | 23706 | – |
| INC-20 | `POST /incidents/{incident_id}/missions/{mission_id}/assignments` | Merged #37 b8a5f0a:5129 | 23459 | – |
| INC-21 | `POST /incidents/{incident_id}/missions/{mission_id}/assignments/{assignment_id}/respond` | Merged #37 b8a5f0a:5255 | 23605 | 23641 |
| INC-22 | `POST /incidents/{incident_id}/missions/{mission_id}/assignments/{assignment_id}/release` | Merged #37 b8a5f0a:5192 | 23532 | – |
| INC-23 | `POST /incidents/{incident_id}/positions` | Merged #39 9efc924:6038 | 23890 | 23906 |
| INC-24 | `GET /incidents/{incident_id}/positions/latest` | Merged #39 9efc924:6236 | 24108 | – |
| INC-25 | `GET /incidents/{incident_id}/positions/history` | Merged #39 9efc924:6109 | 23971 | – |
| INC-26 | `POST /incidents/{incident_id}/sos` | Merged #39 9efc924:6445 | 26339 | 26355 |
| INC-27 | `GET /incidents/{incident_id}/sos` | Merged #39 9efc924:6353 | 26237 | – |
| INC-28 | `POST /incidents/{incident_id}/sos/{sos_id}/acknowledge` | Merged #39 9efc924:6516 | 26420 | – |
| INC-29 | `POST /incidents/{incident_id}/sos/{sos_id}/resolve` | Merged #39 9efc924:6569 | 26483 | – |
| INC-30 | `GET /me/notifications` | Merged #42 ba00baa:7620 | 27832 | – |
| INC-31 | `POST /me/notifications/read` | Merged #42 ba00baa:7734 | 27956 | – |
| IMG-01 | `GET /incidents/{incident_id}/capture-sessions` | Merged | 18519 | – |
| IMG-02 | `POST /incidents/{incident_id}/capture-sessions` | Merged | 18664 | – |
| IMG-03 | `GET /incidents/{incident_id}/capture-sessions/{session_id}` | Merged | 18727 | – |
| IMG-04 | `POST /incidents/{incident_id}/capture-sessions/{session_id}/upload-intents` | Merged #43 42be92c:5858 | 19040 | 19066 |
| IMG-05 | `POST /incidents/{incident_id}/capture-sessions/{session_id}/upload-intents/{intent_id}/complete` | Merged #43 42be92c:6002 | 19204 | 19240 |
| IMG-06 | `GET /incidents/{incident_id}/capture-sessions/{session_id}/images` | Merged | 18790 | – |
| IMG-07 | `GET /incidents/{incident_id}/images/{image_id}` | Merged | 21835 | – |
| IMG-08 | `PATCH /incidents/{incident_id}/images/{image_id}/location` | Merged R 25 | 21908 | – |
| IMG-09 | `DELETE /incidents/{incident_id}/images/{image_id}` | Merged R 25 | 21774 | – |
| IMG-10 | `GET /incidents/{incident_id}/rasters` | Merged | 24235 | – |
| IMG-11 | `POST /incidents/{incident_id}/capture-sessions/{session_id}/rasters/register` | Merged | 18949 | 18975 |
| IMG-12 | `POST /incidents/{incident_id}/jobs` | Merged | 22780 | 22796 |
| IMG-13 | `GET /incidents/{incident_id}/jobs` | Merged | 22634 | – |
| IMG-14 | `GET /incidents/{incident_id}/jobs/{job_id}` | Merged | 22861 | – |
| IMG-15 | `POST /incidents/{incident_id}/jobs/{job_id}/retry` | Merged | 22924 | 22950 |
| IMG-16 | `GET /ai-models` | Merged | 14937 | – |
| IMG-17 | `POST /admin/ai-models` | Merged | 13946 | – |
| IMG-18 | `PATCH /admin/ai-models/{model_id}` | Merged | 13997 | – |
| IMG-19 | `POST /admin/ai-models/{model_id}/activate` | Merged | 14060 | – |
| IMG-20 | `GET /incidents/{incident_id}/capture-sessions/{session_id}/upload-intents/{intent_id}` | Merged #43 42be92c:5939 | 19131 | – |
| IMG-21 | `POST /incidents/{incident_id}/import-upload-intents` | Merged #43 42be92c:6206 | 21981 | 21997 |
| IMG-22 | `POST /incidents/{incident_id}/import-upload-intents/{intent_id}/complete` | Merged #43 42be92c:6330 | 22125 | 22151 |
| IMG-23 | `GET /incidents/{incident_id}/import-upload-intents/{intent_id}` | Merged #43 42be92c:6277 | 22062 | – |
| IMG-24 | `GET /incidents/{incident_id}/layers` | Merged | 23005 | – |
| CIT-01 | `POST /citizen/auth/otp/request` | Merged | 15501 | – |
| CIT-02 | `POST /citizen/auth/otp/verify` | Merged R 09 | 15552 | – |
| CIT-03 | `POST /citizen/auth/logout` | Merged | 15470 | – |
| CIT-04 | `GET /citizen/me` | Merged | 15603 | – |
| CIT-05 | `PATCH /citizen/me` | Merged | 15632 | – |
| CIT-06 | `POST /citizen/media/upload-intents` | Merged | 15683 | 15689 |
| CIT-07 | `POST /citizen/media/upload-intents/{intent_id}/complete` | Merged | 15807 | 15823 |
| CIT-08 | `POST /citizen/requests` | Merged | 15983 | 15989 |
| CIT-09 | `GET /citizen/requests` | Merged | 15888 | – |
| CIT-10 | `GET /citizen/requests/{request_id}` | Merged | 16054 | – |
| CIT-11 | `POST /media/upload-intents` | Merged #43 42be92c:8563 | 28007 | 28013 |
| CIT-12 | `POST /media/upload-intents/{intent_id}/complete` | Merged #43 42be92c:8667 | 28131 | 28147 |
| CIT-13 | `GET /media/{media_id}/download-url` | Merged | 28212 | – |
| CIT-14 | `GET /incidents/{incident_id}/citizen-requests` | Merged | 20285 | – |
| CIT-15 | `GET /incidents/{incident_id}/citizen-requests/{request_id}` | Merged | 20438 | – |
| CIT-16 | `POST /incidents/{incident_id}/citizen-requests/{request_id}/verify` | Merged R 31 | 20647 | – |
| CIT-17 | `POST /incidents/{incident_id}/citizen-requests/{request_id}/reject` | Merged | 20574 | – |
| CIT-18 | `POST /incidents/{incident_id}/citizen-requests/{request_id}/duplicate` | Merged | 20501 | – |
| CIT-19 | `GET /admin/citizen-requests/unmatched` | Merged R 04 | 14311 | – |
| CIT-20 | `POST /admin/citizen-requests/{request_id}/triage` | Merged R 04 | 14342 | – |
| CIT-21 | `GET /admin/citizens/{citizen_id}/requests` | Merged R 05 | 14468 | – |
| CIT-22 | `POST /admin/citizens/{citizen_id}/block` | Merged R 05 | 14405 | – |
| CIT-23 | `POST /admin/citizens/{citizen_id}/unblock` | Merged R 05 | 14521 | – |
| CIT-24 | `GET /citizen/media/upload-intents/{intent_id}` | Merged | 15754 | – |
| CIT-25 | `GET /media/upload-intents/{intent_id}` | Merged #43 42be92c:8624 | 28078 | – |
| BLD-01 | `GET /incidents/{incident_id}/buildings` | Merged | 17550 | – |
| BLD-02 | `POST /incidents/{incident_id}/buildings` | Merged | 17743 | – |
| BLD-03 | `POST /incidents/{incident_id}/buildings/import` | Merged | 17806 | 17822 |
| BLD-04 | `GET /incidents/{incident_id}/buildings/{building_id}` | Merged | 17887 | – |
| BLD-05 | `PATCH /incidents/{incident_id}/buildings/{building_id}` | Merged | 17948 | – |
| BLD-06 | `GET /incidents/{incident_id}/buildings/{building_id}/imagery` | Merged | 18452 | – |
| BLD-07 | `GET /incidents/{incident_id}/buildings/{building_id}/assessments` | Merged | 18021 | – |
| BLD-08 | `POST /incidents/{incident_id}/buildings/{building_id}/assessments/{assessment_id}/review` | Merged | 18205 | – |
| BLD-09 | `POST /incidents/{incident_id}/buildings/{building_id}/assessments/propose` | Merged R 26 | 18114 | 18140 |
| BLD-10 | `GET /incidents/{incident_id}/buildings/{building_id}/cost-estimates` | Merged | 18288 | – |
| BLD-11 | `POST /incidents/{incident_id}/buildings/{building_id}/cost-estimates` | Merged | 18379 | – |
| BLD-12 | `GET /incidents/{incident_id}/damage-summary` | Merged | 20731 | – |
| BLD-13 | `GET /cost-profiles` | Merged | 16107 | – |
| BLD-14 | `GET /cost-profiles/{profile_id}` | Merged | 16265 | – |
| BLD-15 | `POST /cost-profiles` | Merged | 16214 | – |
| BLD-16 | `PATCH /cost-profiles/{profile_id}` | Merged | 16316 | – |
| RD-01 | `GET /incidents/{incident_id}/roads` | Merged | 25326 | – |
| RD-02 | `GET /incidents/{incident_id}/roads/{segment_id}` | Merged | 25597 | – |
| RD-03 | `GET /incidents/{incident_id}/roads/{segment_id}/observations` | Merged | 25661 | – |
| RD-04 | `POST /incidents/{incident_id}/roads/{segment_id}/observations` | Merged R 30 | 25753 | 25780 |
| RD-05 | `POST /incidents/{incident_id}/roads/import` | Merged | 25516 | 25532 |
| CS-01 | `GET /incidents/{incident_id}/detections` | Merged | 20805 | – |
| CS-02 | `GET /incidents/{incident_id}/detections/{detection_id}` | Merged | 21020 | – |
| CS-03 | `POST /incidents/{incident_id}/detections/{detection_id}/review` | Merged R 07 | 21084 | – |
| CS-04 | `GET /incidents/{incident_id}/tracks` | Merged | 26619 | – |
| CS-05 | `GET /incidents/{incident_id}/tracks/{track_id}` | Merged | 26768 | – |
| CS-06 | `POST /incidents/{incident_id}/tracks/{track_id}/convert-to-case` | Merged | 26831 | – |
| CS-07 | `GET /incidents/{incident_id}/cases` | Merged | 19305 | – |
| CS-08 | `GET /me/cases` | Merged | 27333 | – |
| CS-09 | `POST /incidents/{incident_id}/cases` | Merged | 19508 | 19524 |
| CS-10 | `GET /incidents/{incident_id}/cases/{case_id}` | Merged | 19589 | – |
| CS-11 | `PATCH /incidents/{incident_id}/cases/{case_id}` | Merged | 19650 | 19676 |
| CS-12 | `POST /incidents/{incident_id}/cases/{case_id}/verify` | Merged | 20212 | – |
| CS-13 | `POST /incidents/{incident_id}/cases/{case_id}/assign` | Merged | 19741 | – |
| CS-14 | `POST /incidents/{incident_id}/cases/{case_id}/triage` | Merged | 20121 | 20147 |
| CS-15 | `POST /incidents/{incident_id}/cases/{case_id}/status` | Merged | 20030 | 20056 |
| CS-16 | `GET /incidents/{incident_id}/cases/{case_id}/events` | Merged | 19814 | – |
| CS-17 | `POST /incidents/{incident_id}/cases/{case_id}/events` | Merged | 19928 | 19954 |
| CS-18 | `GET /facilities` | Merged | 16379 | – |
| CS-19 | `POST /facilities` | Merged | 16507 | – |
| CS-20 | `PATCH /facilities/{facility_id}` | Merged | 16558 | – |
| HZ-01 | `GET /incidents/{incident_id}/hazards` | Merged | 21373 | – |
| HZ-02 | `POST /incidents/{incident_id}/hazards` | Merged R 01/12 | 21557 | 21573 |
| HZ-03 | `GET /incidents/{incident_id}/hazards/{hazard_id}` | Merged | 21638 | – |
| HZ-04 | `POST /incidents/{incident_id}/hazards/{hazard_id}/status` | Merged | 21701 | – |
| HZ-05 | `GET /incidents/{incident_id}/infrastructure-assets` | Merged | 22216 | – |
| HZ-06 | `POST /incidents/{incident_id}/infrastructure-assets` | Merged | 22362 | – |
| HZ-07 | `PATCH /incidents/{incident_id}/infrastructure-assets/{asset_id}` | Merged | 22425 | – |
| HZ-08 | `POST /incidents/{incident_id}/infrastructure-assets/{asset_id}/power-state` | Merged | 22498 | – |
| HZ-09 | `POST /integrations/utility/power-states` | Merged R 37 | 27222 | – |
| HZ-17 | `GET /alerts/active` | Merged | 15053 | – |
| HZ-10 | `GET /incidents/{incident_id}/alerts` | Merged | 17213 | – |
| HZ-11 | `GET /incidents/{incident_id}/alerts/{alert_id}` | Merged | 17351 | – |
| HZ-12 | `POST /incidents/{incident_id}/alerts/{alert_id}/acknowledge` | Merged | 17414 | – |
| HZ-13 | `POST /incidents/{incident_id}/alerts/{alert_id}/resolve` | Merged | 17477 | – |
| HZ-14 | `GET /hazard-rules` | Merged | 16621 | – |
| HZ-15 | `POST /admin/hazard-rules` | Merged | 14584 | – |
| HZ-16 | `PATCH /admin/hazard-rules/{rule_id}` | Merged | 14635 | – |
| RT-01 | `POST /incidents/{incident_id}/routes/plan` | Merged | 26044 | – |
| RT-02 | `POST /incidents/{incident_id}/routes` | Merged | 25981 | – |
| RT-03 | `GET /incidents/{incident_id}/routes` | Merged | 25845 | – |
| RT-04 | `GET /incidents/{incident_id}/routes/{route_id}` | Merged | 26107 | – |
| RT-05 | `GET /me/missions/{mission_id}/route` | Merged | 27779 | – |
| RP-01 | `GET /incidents/{incident_id}/reports` | Merged | 24402 | – |
| RP-02 | `POST /incidents/{incident_id}/reports` | Merged | 24528 | – |
| RP-03 | `GET /incidents/{incident_id}/reports/{report_id}` | Merged | 24591 | – |
| RP-04 | `PATCH /incidents/{incident_id}/reports/{report_id}` | Merged R 03 | 24652 | – |
| RP-05 | `POST /incidents/{incident_id}/reports/{report_id}/submit` | Merged R 03 | 25246 | – |
| RP-06 | `POST /incidents/{incident_id}/reports/{report_id}/return` | Merged | 25066 | – |
| RP-07 | `POST /incidents/{incident_id}/reports/{report_id}/approve` | Merged | 24742 | – |
| RP-08 | `POST /incidents/{incident_id}/reports/{report_id}/publish` | Merged | 24986 | – |
| RP-09 | `POST /incidents/{incident_id}/reports/{report_id}/shares` | Merged | 25156 | – |
| RP-10 | `POST /incidents/{incident_id}/reports/{report_id}/export-pdf` | Merged R 06 | 24832 | 24858 |
| RP-11 | `GET /incidents/{incident_id}/reports/{report_id}/pdf` | Merged | 24923 | – |
| RP-12 | `POST /incidents/{incident_id}/similar-incidents` | Merged | 26170 | – |
| RP-13 | `GET /incidents/{incident_id}/exports/geojson` | Merged | 21281 | – |
| RP-14 | `GET /reports/shared` | Merged | 28265 | – |
| EV-01 | `GET /incidents/{incident_id}/events` | Merged #33 cc9a864:740 | 21158 | – |
| ID-A | `GET /agencies/{agency_id}` | Merged #34 76edc34:1767 | 14823 | – |
| ID-B | `POST /users/{user_id}/invitation` | Merged #34 76edc34:2552 | 29294 | – |
