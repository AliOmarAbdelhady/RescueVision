# 01 · Operation register

Every path below follows `/api/v1`. IDs are shorthand for these exact operations throughout the plan. ID-A and ID-B are local aliases for two additional operations. Ranges include both ends.

- **Merged** means the exact method and path exist in the checked-in OpenAPI document. The register covers 219 operations across 181 paths. 43 operations declare an Idempotency-Key header. Recheck request variants, roles and event versions independently after each rebase.
- **#** cites an introducing PR where recorded. **R** denotes a refusal for the action or a subset of callers. See [05](05-gaps.md) for owner decisions including OD-43.
- **O** and **Key** point to the method and Idempotency-Key in merged OpenAPI. A dash excludes automatic replay. Human decisions always require explicit interaction.

| ID | Method and path | Availability | O line | Key |
|---|---|---|---:|---:|
| ID-01 | `POST /auth/login` | Merged #28 66d05a3:456 | 17620 | – |
| ID-02 | `POST /auth/mfa/verify` | Merged | 17730 | – |
| ID-03 | `POST /auth/refresh` | Merged #28 66d05a3:611 | 17869 | – |
| ID-04 | `POST /auth/logout` | Merged #28 66d05a3:497 | 17679 | – |
| ID-05 | `POST /auth/invitations/accept` | Merged #28 66d05a3:422 | 17576 | – |
| ID-06 | `POST /auth/password-reset/request` | Merged #28 66d05a3:572 | 17825 | – |
| ID-07 | `POST /auth/password-reset/confirm` | Merged #28 66d05a3:538 | 17781 | – |
| ID-08 | `GET /me` | Merged #28 66d05a3:652 | 31995 | – |
| ID-09 | `PATCH /me` | Merged #28 66d05a3:671 | 32024 | – |
| ID-10 | `POST /me/mfa/enroll` | Merged | 32531 | – |
| ID-11 | `POST /me/mfa/confirm` | Merged | 32480 | – |
| ID-12 | `POST /me/devices` | Merged #42 ba00baa:7403 | 32192 | 32198 |
| ID-13 | `DELETE /me/devices/{device_id}` | Merged #42 ba00baa:7474 | 32273 | – |
| ID-14 | `GET /view-presets/current` | Merged #40 c63126c:8365 | 34613 | – |
| ID-15 | `GET /roles` | Merged #34 76edc34:2264 | 33279 | – |
| ID-16 | `GET /agencies` | Merged #34 76edc34:1652 | 17148 | – |
| ID-17 | `POST /admin/agencies` | Merged #34 76edc34:1440 | 16233 | – |
| ID-18 | `PATCH /agencies/{agency_id}` | Merged #34 76edc34:1808 | 17324 | – |
| ID-19 | `GET /users` | Merged #34 76edc34:2285 | 33865 | – |
| ID-20 | `GET /users/{user_id}` | Merged #34 76edc34:2458 | 34076 | – |
| ID-21 | `POST /users` | Merged #34 76edc34:2417 | 34025 | – |
| ID-22 | `PATCH /users/{user_id}` | Merged #34 76edc34:2499 | 34127 | – |
| ID-23 | `POST /users/{user_id}/suspend` | Merged #34 76edc34:2638 | 34296 | – |
| ID-24 | `POST /users/{user_id}/reactivate` | Merged #34 76edc34:2595 | 34243 | – |
| ID-25 | `GET /teams` | Merged #35 5263257:2893 | 33310 | – |
| ID-26 | `POST /teams` | Merged #35 5263257:3016 (6287c1a) | 33443 | – |
| ID-27 | `PATCH /teams/{team_id}` | Merged #35 5263257:3057 (6287c1a) | 33494 | – |
| ID-28 | `GET /teams/{team_id}/members` | Merged #35 5263257:3110 | 33557 | – |
| ID-29 | `POST /teams/{team_id}/members` | Merged #35 5263257:3191 (6287c1a) | 33648 | – |
| ID-30 | `PATCH /teams/{team_id}/members/{user_id}` | Merged #35 5263257:3255 (6287c1a) | 33729 | – |
| ID-31 | `POST /teams/{team_id}/members/{user_id}/remove` | Merged #35 5263257:3318 (6287c1a) | 33802 | – |
| ID-32 | `GET /vehicles` | Merged #35 5263257:3767 | 34349 | – |
| ID-33 | `POST /vehicles` | Merged #35 5263257:3907 (6287c1a) | 34499 | – |
| ID-34 | `PATCH /vehicles/{vehicle_id}` | Merged #35 5263257:3948 (6287c1a) | 34550 | – |
| ID-35 | `GET /admin/audit-log` | Merged #34 76edc34:1481 | 16468 | – |
| INC-01 | `GET /incidents` | Merged #36 ce9177e:3391 | 19187 | – |
| INC-02 | `POST /incidents` | Merged #36 ce9177e:3536 | 19360 | – |
| INC-03 | `GET /incidents/{incident_id}` | Merged #36 ce9177e:3577 | 19411 | – |
| INC-04 | `PATCH /incidents/{incident_id}` | Merged #36 ce9177e:3648 | 19492 | – |
| INC-05 | `POST /incidents/{incident_id}/status` | Merged #36 ce9177e:3973 | 31257 | – |
| INC-06 | `POST /incidents/{incident_id}/agencies` | Merged #36 ce9177e:3701 | 19555 | – |
| INC-07 | `POST /incidents/{incident_id}/invitations/respond` | Merged #36 ce9177e:3920 | 27272 | – |
| INC-08 | `POST /incidents/{incident_id}/agencies/{agency_id}/withdraw` | Merged #36 ce9177e:3754 (6287c1a) | 19618 | – |
| INC-09 | `GET /incidents/{incident_id}/zones` | Merged #36 ce9177e:4026 | 31605 | – |
| INC-10 | `POST /incidents/{incident_id}/zones` | Merged #36 ce9177e:4137 | 31726 | – |
| INC-11 | `PATCH /incidents/{incident_id}/zones/{zone_id}` | Merged #36 ce9177e:4241 | 31850 | – |
| INC-12 | `DELETE /incidents/{incident_id}/zones/{zone_id}` | Merged #36 ce9177e:4190 | 31789 | – |
| INC-13 | `GET /incidents/{incident_id}/missions` | Merged #37 b8a5f0a:4768 | 27759 | – |
| INC-14 | `GET /me/missions` | Merged #37 b8a5f0a:5901 | 32562 | – |
| INC-15 | `POST /incidents/{incident_id}/missions` | Merged #37 b8a5f0a:4932 | 27933 | – |
| INC-16 | `GET /incidents/{incident_id}/missions/{mission_id}` | Merged #37 b8a5f0a:4985 | 27996 | – |
| INC-17 | `PATCH /incidents/{incident_id}/missions/{mission_id}` | Merged #37 b8a5f0a:5066 | 28087 | – |
| INC-18 | `POST /incidents/{incident_id}/missions/{mission_id}/status` | Merged #37 b8a5f0a:5429 | 28500 | 28526 |
| INC-19 | `GET /incidents/{incident_id}/missions/{mission_id}/history` | Merged #37 b8a5f0a:5346 | 28407 | – |
| INC-20 | `POST /incidents/{incident_id}/missions/{mission_id}/assignments` | Merged #37 b8a5f0a:5129 | 28160 | – |
| INC-21 | `POST /incidents/{incident_id}/missions/{mission_id}/assignments/{assignment_id}/respond` | Merged #37 b8a5f0a:5255 | 28306 | 28342 |
| INC-22 | `POST /incidents/{incident_id}/missions/{mission_id}/assignments/{assignment_id}/release` | Merged #37 b8a5f0a:5192 | 28233 | – |
| INC-23 | `POST /incidents/{incident_id}/positions` | Merged #39 9efc924:6038 | 28591 | 28607 |
| INC-24 | `GET /incidents/{incident_id}/positions/latest` | Merged #39 9efc924:6236 | 28809 | – |
| INC-25 | `GET /incidents/{incident_id}/positions/history` | Merged #39 9efc924:6109 | 28672 | – |
| INC-26 | `POST /incidents/{incident_id}/sos` | Merged #39 9efc924:6445 | 31040 | 31056 |
| INC-27 | `GET /incidents/{incident_id}/sos` | Merged #39 9efc924:6353 | 30938 | – |
| INC-28 | `POST /incidents/{incident_id}/sos/{sos_id}/acknowledge` | Merged #39 9efc924:6516 | 31121 | – |
| INC-29 | `POST /incidents/{incident_id}/sos/{sos_id}/resolve` | Merged #39 9efc924:6569 | 31184 | – |
| INC-30 | `GET /me/notifications` | Merged #42 ba00baa:7620 | 32728 | – |
| INC-31 | `POST /me/notifications/read` | Merged #42 ba00baa:7734 | 32852 | – |
| IMG-01 | `GET /incidents/{incident_id}/capture-sessions` | Merged | 21422 | – |
| IMG-02 | `POST /incidents/{incident_id}/capture-sessions` | Merged | 21567 | – |
| IMG-03 | `GET /incidents/{incident_id}/capture-sessions/{session_id}` | Merged | 21630 | – |
| IMG-04 | `POST /incidents/{incident_id}/capture-sessions/{session_id}/upload-intents` | Merged #43 42be92c:5858 | 21943 | 21969 |
| IMG-05 | `POST /incidents/{incident_id}/capture-sessions/{session_id}/upload-intents/{intent_id}/complete` | Merged #43 42be92c:6002 | 22107 | 22143 |
| IMG-06 | `GET /incidents/{incident_id}/capture-sessions/{session_id}/images` | Merged | 21693 | – |
| IMG-07 | `GET /incidents/{incident_id}/images/{image_id}` | Merged | 24750 | – |
| IMG-08 | `PATCH /incidents/{incident_id}/images/{image_id}/location` | Merged 6287c1a | 24823 | – |
| IMG-09 | `DELETE /incidents/{incident_id}/images/{image_id}` | Merged 6287c1a | 24689 | – |
| IMG-10 | `GET /incidents/{incident_id}/rasters` | Merged | 28936 | – |
| IMG-11 | `POST /incidents/{incident_id}/capture-sessions/{session_id}/rasters/register` | Merged | 21852 | 21878 |
| IMG-12 | `POST /incidents/{incident_id}/jobs` | Merged | 27481 | 27497 |
| IMG-13 | `GET /incidents/{incident_id}/jobs` | Merged | 27335 | – |
| IMG-14 | `GET /incidents/{incident_id}/jobs/{job_id}` | Merged | 27562 | – |
| IMG-15 | `POST /incidents/{incident_id}/jobs/{job_id}/retry` | Merged | 27625 | 27651 |
| IMG-16 | `GET /ai-models` | Merged | 17387 | – |
| IMG-17 | `POST /admin/ai-models` | Merged | 16284 | – |
| IMG-18 | `PATCH /admin/ai-models/{model_id}` | Merged | 16335 | – |
| IMG-19 | `POST /admin/ai-models/{model_id}/activate` | Merged | 16398 | – |
| IMG-20 | `GET /incidents/{incident_id}/capture-sessions/{session_id}/upload-intents/{intent_id}` | Merged #43 42be92c:5939 | 22034 | – |
| IMG-21 | `POST /incidents/{incident_id}/import-upload-intents` | Merged #43 42be92c:6206 | 24896 | 24912 |
| IMG-22 | `POST /incidents/{incident_id}/import-upload-intents/{intent_id}/complete` | Merged #43 42be92c:6330 | 25040 | 25066 |
| IMG-23 | `GET /incidents/{incident_id}/import-upload-intents/{intent_id}` | Merged #43 42be92c:6277 | 24977 | – |
| IMG-24 | `GET /incidents/{incident_id}/layers` | Merged | 27706 | – |
| CIT-01 | `POST /citizen/auth/otp/request` | Merged | 17951 | – |
| CIT-02 | `POST /citizen/auth/otp/verify` | Merged 6287c1a | 18002 | – |
| CIT-03 | `POST /citizen/auth/logout` | Merged | 17920 | – |
| CIT-04 | `GET /citizen/me` | Merged | 18053 | – |
| CIT-05 | `PATCH /citizen/me` | Merged | 18082 | – |
| CIT-06 | `POST /citizen/media/upload-intents` | Merged | 18133 | 18139 |
| CIT-07 | `POST /citizen/media/upload-intents/{intent_id}/complete` | Merged | 18257 | 18273 |
| CIT-08 | `POST /citizen/requests` | Merged | 18433 | 18439 |
| CIT-09 | `GET /citizen/requests` | Merged | 18338 | – |
| CIT-10 | `GET /citizen/requests/{request_id}` | Merged | 18504 | – |
| CIT-11 | `POST /media/upload-intents` | Merged #43 42be92c:8563 | 32903 | 32909 |
| CIT-12 | `POST /media/upload-intents/{intent_id}/complete` | Merged #43 42be92c:8667 | 33027 | 33043 |
| CIT-13 | `GET /media/{media_id}/download-url` | Merged | 33108 | – |
| CIT-14 | `GET /incidents/{incident_id}/citizen-requests` | Merged | 23188 | – |
| CIT-15 | `GET /incidents/{incident_id}/citizen-requests/{request_id}` | Merged | 23341 | – |
| CIT-16 | `POST /incidents/{incident_id}/citizen-requests/{request_id}/verify` | Merged 6287c1a | 23550 | – |
| CIT-17 | `POST /incidents/{incident_id}/citizen-requests/{request_id}/reject` | Merged | 23477 | – |
| CIT-18 | `POST /incidents/{incident_id}/citizen-requests/{request_id}/duplicate` | Merged | 23404 | – |
| CIT-19 | `GET /admin/citizen-requests/unmatched` | Merged 6287c1a | 16649 | – |
| CIT-20 | `POST /admin/citizen-requests/{request_id}/triage` | Merged 6287c1a | 16747 | – |
| CIT-21 | `GET /admin/citizens/{citizen_id}/requests` | Merged 6287c1a | 16888 | – |
| CIT-22 | `POST /admin/citizens/{citizen_id}/block` | Merged 6287c1a | 16825 | – |
| CIT-23 | `POST /admin/citizens/{citizen_id}/unblock` | Merged 6287c1a | 16971 | – |
| CIT-24 | `GET /citizen/media/upload-intents/{intent_id}` | Merged | 18204 | – |
| CIT-25 | `GET /media/upload-intents/{intent_id}` | Merged #43 42be92c:8624 | 32974 | – |
| BLD-01 | `GET /incidents/{incident_id}/buildings` | Merged | 20453 | – |
| BLD-02 | `POST /incidents/{incident_id}/buildings` | Merged | 20646 | – |
| BLD-03 | `POST /incidents/{incident_id}/buildings/import` | Merged | 20709 | 20725 |
| BLD-04 | `GET /incidents/{incident_id}/buildings/{building_id}` | Merged | 20790 | – |
| BLD-05 | `PATCH /incidents/{incident_id}/buildings/{building_id}` | Merged | 20851 | – |
| BLD-06 | `GET /incidents/{incident_id}/buildings/{building_id}/imagery` | Merged | 21355 | – |
| BLD-07 | `GET /incidents/{incident_id}/buildings/{building_id}/assessments` | Merged | 20924 | – |
| BLD-08 | `POST /incidents/{incident_id}/buildings/{building_id}/assessments/{assessment_id}/review` | Merged | 21108 | – |
| BLD-09 | `POST /incidents/{incident_id}/buildings/{building_id}/assessments/propose` | Merged 6287c1a | 21017 | 21043 |
| BLD-10 | `GET /incidents/{incident_id}/buildings/{building_id}/cost-estimates` | Merged | 21191 | – |
| BLD-11 | `POST /incidents/{incident_id}/buildings/{building_id}/cost-estimates` | Merged | 21282 | – |
| BLD-12 | `GET /incidents/{incident_id}/damage-summary` | Merged | 23646 | – |
| BLD-13 | `GET /cost-profiles` | Merged | 18557 | – |
| BLD-14 | `GET /cost-profiles/{profile_id}` | Merged | 18715 | – |
| BLD-15 | `POST /cost-profiles` | Merged | 18664 | – |
| BLD-16 | `PATCH /cost-profiles/{profile_id}` | Merged | 18766 | – |
| RD-01 | `GET /incidents/{incident_id}/roads` | Merged | 30027 | – |
| RD-02 | `GET /incidents/{incident_id}/roads/{segment_id}` | Merged | 30298 | – |
| RD-03 | `GET /incidents/{incident_id}/roads/{segment_id}/observations` | Merged | 30362 | – |
| RD-04 | `POST /incidents/{incident_id}/roads/{segment_id}/observations` | Merged 6287c1a | 30454 | 30481 |
| RD-05 | `POST /incidents/{incident_id}/roads/import` | Merged | 30217 | 30233 |
| CS-01 | `GET /incidents/{incident_id}/detections` | Merged | 23720 | – |
| CS-02 | `GET /incidents/{incident_id}/detections/{detection_id}` | Merged | 23935 | – |
| CS-03 | `POST /incidents/{incident_id}/detections/{detection_id}/review` | Merged 6287c1a | 23999 | – |
| CS-04 | `GET /incidents/{incident_id}/tracks` | Merged | 31320 | – |
| CS-05 | `GET /incidents/{incident_id}/tracks/{track_id}` | Merged | 31469 | – |
| CS-06 | `POST /incidents/{incident_id}/tracks/{track_id}/convert-to-case` | Merged | 31532 | – |
| CS-07 | `GET /incidents/{incident_id}/cases` | Merged | 22208 | – |
| CS-08 | `GET /me/cases` | Merged | 32075 | – |
| CS-09 | `POST /incidents/{incident_id}/cases` | Merged | 22411 | 22427 |
| CS-10 | `GET /incidents/{incident_id}/cases/{case_id}` | Merged | 22492 | – |
| CS-11 | `PATCH /incidents/{incident_id}/cases/{case_id}` | Merged | 22553 | 22579 |
| CS-12 | `POST /incidents/{incident_id}/cases/{case_id}/verify` | Merged | 23115 | – |
| CS-13 | `POST /incidents/{incident_id}/cases/{case_id}/assign` | Merged | 22644 | – |
| CS-14 | `POST /incidents/{incident_id}/cases/{case_id}/triage` | Merged | 23024 | 23050 |
| CS-15 | `POST /incidents/{incident_id}/cases/{case_id}/status` | Merged | 22933 | 22959 |
| CS-16 | `GET /incidents/{incident_id}/cases/{case_id}/events` | Merged | 22717 | – |
| CS-17 | `POST /incidents/{incident_id}/cases/{case_id}/events` | Merged | 22831 | 22857 |
| CS-18 | `GET /facilities` | Merged | 18829 | – |
| CS-19 | `POST /facilities` | Merged | 18957 | – |
| CS-20 | `PATCH /facilities/{facility_id}` | Merged | 19008 | – |
| HZ-01 | `GET /incidents/{incident_id}/hazards` | Merged | 24288 | – |
| HZ-02 | `POST /incidents/{incident_id}/hazards` | Merged 6287c1a | 24472 | 24488 |
| HZ-03 | `GET /incidents/{incident_id}/hazards/{hazard_id}` | Merged | 24553 | – |
| HZ-04 | `POST /incidents/{incident_id}/hazards/{hazard_id}/status` | Merged | 24616 | – |
| HZ-05 | `GET /incidents/{incident_id}/infrastructure-assets` | Merged | 25131 | – |
| HZ-06 | `POST /incidents/{incident_id}/infrastructure-assets` | Merged | 25277 | – |
| HZ-07 | `PATCH /incidents/{incident_id}/infrastructure-assets/{asset_id}` | Merged | 25340 | – |
| HZ-08 | `POST /incidents/{incident_id}/infrastructure-assets/{asset_id}/power-state` | Merged | 25413 | – |
| HZ-09 | `POST /integrations/utility/power-states` | Merged 6287c1a | 31923 | – |
| HZ-17 | `GET /alerts/active` | Merged | 17503 | – |
| HZ-10 | `GET /incidents/{incident_id}/alerts` | Merged | 19681 | – |
| HZ-11 | `GET /incidents/{incident_id}/alerts/{alert_id}` | Merged | 19819 | – |
| HZ-12 | `POST /incidents/{incident_id}/alerts/{alert_id}/acknowledge` | Merged | 19882 | – |
| HZ-13 | `POST /incidents/{incident_id}/alerts/{alert_id}/resolve` | Merged | 19945 | – |
| HZ-14 | `GET /hazard-rules` | Merged | 19071 | – |
| HZ-15 | `POST /admin/hazard-rules` | Merged | 17034 | – |
| HZ-16 | `PATCH /admin/hazard-rules/{rule_id}` | Merged | 17085 | – |
| RT-01 | `POST /incidents/{incident_id}/routes/plan` | Merged | 30745 | – |
| RT-02 | `POST /incidents/{incident_id}/routes` | Merged | 30682 | – |
| RT-03 | `GET /incidents/{incident_id}/routes` | Merged | 30546 | – |
| RT-04 | `GET /incidents/{incident_id}/routes/{route_id}` | Merged | 30808 | – |
| RT-05 | `GET /me/missions/{mission_id}/route` | Merged | 32675 | – |
| RP-01 | `GET /incidents/{incident_id}/reports` | Merged | 29103 | – |
| RP-02 | `POST /incidents/{incident_id}/reports` | Merged | 29229 | – |
| RP-03 | `GET /incidents/{incident_id}/reports/{report_id}` | Merged | 29292 | – |
| RP-04 | `PATCH /incidents/{incident_id}/reports/{report_id}` | Merged 6287c1a | 29353 | – |
| RP-05 | `POST /incidents/{incident_id}/reports/{report_id}/submit` | Merged 6287c1a | 29947 | – |
| RP-06 | `POST /incidents/{incident_id}/reports/{report_id}/return` | Merged | 29767 | – |
| RP-07 | `POST /incidents/{incident_id}/reports/{report_id}/approve` | Merged | 29443 | – |
| RP-08 | `POST /incidents/{incident_id}/reports/{report_id}/publish` | Merged | 29687 | – |
| RP-09 | `POST /incidents/{incident_id}/reports/{report_id}/shares` | Merged | 29857 | – |
| RP-10 | `POST /incidents/{incident_id}/reports/{report_id}/export-pdf` | Merged 6287c1a | 29533 | 29559 |
| RP-11 | `GET /incidents/{incident_id}/reports/{report_id}/pdf` | Merged | 29624 | – |
| RP-12 | `POST /incidents/{incident_id}/similar-incidents` | Merged | 30871 | – |
| RP-13 | `GET /incidents/{incident_id}/exports/geojson` | Merged | 24196 | – |
| RP-14 | `GET /reports/shared` | Merged | 33161 | – |
| EV-01 | `GET /incidents/{incident_id}/events` | Merged #33 cc9a864:740 | 24073 | – |
| ID-A | `GET /agencies/{agency_id}` | Merged #34 76edc34:1767 | 17273 | – |
| ID-B | `POST /users/{user_id}/invitation` | Merged #34 76edc34:2552 | 34190 | – |
| ACC-01 | `GET /incidents/{incident_id}/assignment-candidates` | Merged f92dee4 | 20018 | – |
| ACC-02 | `GET /incidents/{incident_id}/assignments` | Merged f92dee4 | 20177 | – |
| ACC-03 | `POST /incidents/{incident_id}/assignments` | Merged f92dee4 | 20281 | 20297 |
| ACC-04 | `POST /incidents/{incident_id}/assignments/{assignment_id}/revoke` | Merged f92dee4 | 20362 | 20388 |
| ACC-05 | `GET /me/invitations` | Merged f92dee4 | 32326 | – |
| ACC-06 | `POST /me/invitations/{invitation_id}/response` | Merged f92dee4 | 32399 | 32415 |
| ING-01 | `GET /incidents/{incident_id}/ingest-batches` | Merged 06ed93e | 25486 | – |
| ING-02 | `POST /incidents/{incident_id}/ingest-batches` | Merged 06ed93e | 25594 | 25610 |
| ING-03 | `GET /incidents/{incident_id}/ingest-batches/{batch_id}` | Merged 06ed93e | 25675 | – |
| ING-04 | `PATCH /incidents/{incident_id}/ingest-batches/{batch_id}` | Merged 06ed93e | 25736 | 25762 |
| ING-05 | `POST /incidents/{incident_id}/ingest-batches/{batch_id}/analyze` | Merged 06ed93e | 25827 | 25853 |
| ING-06 | `GET /incidents/{incident_id}/ingest-batches/{batch_id}/artifacts` | Merged 06ed93e | 25918 | – |
| ING-07 | `POST /incidents/{incident_id}/ingest-batches/{batch_id}/cancel` | Merged 06ed93e | 26034 | 26060 |
| ING-08 | `GET /incidents/{incident_id}/ingest-batches/{batch_id}/files` | Merged 06ed93e | 26125 | – |
| ING-09 | `POST /incidents/{incident_id}/ingest-batches/{batch_id}/files` | Merged 06ed93e | 26277 | 26303 |
| ING-10 | `PATCH /incidents/{incident_id}/ingest-batches/{batch_id}/files/{file_id}` | Merged 06ed93e | 26368 | 26404 |
| ING-11 | `POST /incidents/{incident_id}/ingest-batches/{batch_id}/files/{file_id}/complete` | Merged 06ed93e | 26469 | 26505 |
| ING-12 | `GET /incidents/{incident_id}/ingest-batches/{batch_id}/files/{file_id}/parts` | Merged 06ed93e | 26570 | – |
| ING-13 | `POST /incidents/{incident_id}/ingest-batches/{batch_id}/files/{file_id}/sign` | Merged 06ed93e | 26643 | 26679 |
| ING-14 | `POST /incidents/{incident_id}/ingest-batches/{batch_id}/preflight` | Merged 06ed93e | 26744 | 26770 |
| ING-15 | `POST /incidents/{incident_id}/ingest-batches/{batch_id}/proposals/{proposal_id}/review` | Merged 06ed93e | 26835 | 26871 |
| ING-16 | `POST /incidents/{incident_id}/ingest-batches/{batch_id}/resume` | Merged 06ed93e | 26936 | 26962 |
| ING-17 | `GET /incidents/{incident_id}/ingest-batches/{batch_id}/steps` | Merged 06ed93e | 27027 | – |
| ING-18 | `POST /incidents/{incident_id}/ingest-batches/{batch_id}/steps/{step_id}/retry` | Merged 06ed93e | 27171 | 27207 |
