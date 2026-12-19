# 01 · Operation register

Every path below follows `/api/v1`. IDs are shorthand for these exact operations throughout the plan. ID-A and ID-B are local aliases for two additional operations. Ranges include both ends.

- **Merged** means the exact method and path exist in the checked-in OpenAPI document. The register covers 220 operations across 182 paths. 43 operations declare an Idempotency-Key header. Recheck request variants, roles and event versions independently after each rebase.
- **#** cites an introducing PR where recorded. **R** denotes a refusal for the action or a subset of callers. See [05](05-gaps.md) for owner decisions including OD-43.
- **O** and **Key** point to the method and Idempotency-Key in merged OpenAPI. A dash excludes automatic replay. Human decisions always require explicit interaction.

| ID | Method and path | Availability | O line | Key |
|---|---|---|---:|---:|
| ID-01 | `POST /auth/login` | Merged #28 66d05a3:456 | 17940 | – |
| ID-02 | `POST /auth/mfa/verify` | Merged | 18050 | – |
| ID-03 | `POST /auth/refresh` | Merged #28 66d05a3:611 | 18189 | – |
| ID-04 | `POST /auth/logout` | Merged #28 66d05a3:497 | 17999 | – |
| ID-05 | `POST /auth/invitations/accept` | Merged #28 66d05a3:422 | 17896 | – |
| ID-06 | `POST /auth/password-reset/request` | Merged #28 66d05a3:572 | 18145 | – |
| ID-07 | `POST /auth/password-reset/confirm` | Merged #28 66d05a3:538 | 18101 | – |
| ID-08 | `GET /me` | Merged #28 66d05a3:652 | 32448 | – |
| ID-09 | `PATCH /me` | Merged #28 66d05a3:671 | 32477 | – |
| ID-10 | `POST /me/mfa/enroll` | Merged | 32984 | – |
| ID-11 | `POST /me/mfa/confirm` | Merged | 32933 | – |
| ID-12 | `POST /me/devices` | Merged #42 ba00baa:7403 | 32645 | 32651 |
| ID-13 | `DELETE /me/devices/{device_id}` | Merged #42 ba00baa:7474 | 32726 | – |
| ID-14 | `GET /view-presets/current` | Merged #40 c63126c:8365 | 35066 | – |
| ID-15 | `GET /roles` | Merged #34 76edc34:2264 | 33732 | – |
| ID-16 | `GET /agencies` | Merged #34 76edc34:1652 | 17468 | – |
| ID-17 | `POST /admin/agencies` | Merged #34 76edc34:1440 | 16553 | – |
| ID-18 | `PATCH /agencies/{agency_id}` | Merged #34 76edc34:1808 | 17644 | – |
| ID-19 | `GET /users` | Merged #34 76edc34:2285 | 34318 | – |
| ID-20 | `GET /users/{user_id}` | Merged #34 76edc34:2458 | 34529 | – |
| ID-21 | `POST /users` | Merged #34 76edc34:2417 | 34478 | – |
| ID-22 | `PATCH /users/{user_id}` | Merged #34 76edc34:2499 | 34580 | – |
| ID-23 | `POST /users/{user_id}/suspend` | Merged #34 76edc34:2638 | 34749 | – |
| ID-24 | `POST /users/{user_id}/reactivate` | Merged #34 76edc34:2595 | 34696 | – |
| ID-25 | `GET /teams` | Merged #35 5263257:2893 | 33763 | – |
| ID-26 | `POST /teams` | Merged #35 5263257:3016 (6287c1a) | 33896 | – |
| ID-27 | `PATCH /teams/{team_id}` | Merged #35 5263257:3057 (6287c1a) | 33947 | – |
| ID-28 | `GET /teams/{team_id}/members` | Merged #35 5263257:3110 | 34010 | – |
| ID-29 | `POST /teams/{team_id}/members` | Merged #35 5263257:3191 (6287c1a) | 34101 | – |
| ID-30 | `PATCH /teams/{team_id}/members/{user_id}` | Merged #35 5263257:3255 (6287c1a) | 34182 | – |
| ID-31 | `POST /teams/{team_id}/members/{user_id}/remove` | Merged #35 5263257:3318 (6287c1a) | 34255 | – |
| ID-32 | `GET /vehicles` | Merged #35 5263257:3767 | 34802 | – |
| ID-33 | `POST /vehicles` | Merged #35 5263257:3907 (6287c1a) | 34952 | – |
| ID-34 | `PATCH /vehicles/{vehicle_id}` | Merged #35 5263257:3948 (6287c1a) | 35003 | – |
| ID-35 | `GET /admin/audit-log` | Merged #34 76edc34:1481 | 16788 | – |
| INC-01 | `GET /incidents` | Merged #36 ce9177e:3391 | 19507 | – |
| INC-02 | `POST /incidents` | Merged #36 ce9177e:3536 | 19680 | – |
| INC-03 | `GET /incidents/{incident_id}` | Merged #36 ce9177e:3577 | 19731 | – |
| INC-04 | `PATCH /incidents/{incident_id}` | Merged #36 ce9177e:3648 | 19812 | – |
| INC-05 | `POST /incidents/{incident_id}/status` | Merged #36 ce9177e:3973 | 31710 | – |
| INC-06 | `POST /incidents/{incident_id}/agencies` | Merged #36 ce9177e:3701 | 19875 | – |
| INC-07 | `POST /incidents/{incident_id}/invitations/respond` | Merged #36 ce9177e:3920 | 27725 | – |
| INC-08 | `POST /incidents/{incident_id}/agencies/{agency_id}/withdraw` | Merged #36 ce9177e:3754 (6287c1a) | 19938 | – |
| INC-09 | `GET /incidents/{incident_id}/zones` | Merged #36 ce9177e:4026 | 32058 | – |
| INC-10 | `POST /incidents/{incident_id}/zones` | Merged #36 ce9177e:4137 | 32179 | – |
| INC-11 | `PATCH /incidents/{incident_id}/zones/{zone_id}` | Merged #36 ce9177e:4241 | 32303 | – |
| INC-12 | `DELETE /incidents/{incident_id}/zones/{zone_id}` | Merged #36 ce9177e:4190 | 32242 | – |
| INC-13 | `GET /incidents/{incident_id}/missions` | Merged #37 b8a5f0a:4768 | 28212 | – |
| INC-14 | `GET /me/missions` | Merged #37 b8a5f0a:5901 | 33015 | – |
| INC-15 | `POST /incidents/{incident_id}/missions` | Merged #37 b8a5f0a:4932 | 28386 | – |
| INC-16 | `GET /incidents/{incident_id}/missions/{mission_id}` | Merged #37 b8a5f0a:4985 | 28449 | – |
| INC-17 | `PATCH /incidents/{incident_id}/missions/{mission_id}` | Merged #37 b8a5f0a:5066 | 28540 | – |
| INC-18 | `POST /incidents/{incident_id}/missions/{mission_id}/status` | Merged #37 b8a5f0a:5429 | 28953 | 28979 |
| INC-19 | `GET /incidents/{incident_id}/missions/{mission_id}/history` | Merged #37 b8a5f0a:5346 | 28860 | – |
| INC-20 | `POST /incidents/{incident_id}/missions/{mission_id}/assignments` | Merged #37 b8a5f0a:5129 | 28613 | – |
| INC-21 | `POST /incidents/{incident_id}/missions/{mission_id}/assignments/{assignment_id}/respond` | Merged #37 b8a5f0a:5255 | 28759 | 28795 |
| INC-22 | `POST /incidents/{incident_id}/missions/{mission_id}/assignments/{assignment_id}/release` | Merged #37 b8a5f0a:5192 | 28686 | – |
| INC-23 | `POST /incidents/{incident_id}/positions` | Merged #39 9efc924:6038 | 29044 | 29060 |
| INC-24 | `GET /incidents/{incident_id}/positions/latest` | Merged #39 9efc924:6236 | 29262 | – |
| INC-25 | `GET /incidents/{incident_id}/positions/history` | Merged #39 9efc924:6109 | 29125 | – |
| INC-26 | `POST /incidents/{incident_id}/sos` | Merged #39 9efc924:6445 | 31493 | 31509 |
| INC-27 | `GET /incidents/{incident_id}/sos` | Merged #39 9efc924:6353 | 31391 | – |
| INC-28 | `POST /incidents/{incident_id}/sos/{sos_id}/acknowledge` | Merged #39 9efc924:6516 | 31574 | – |
| INC-29 | `POST /incidents/{incident_id}/sos/{sos_id}/resolve` | Merged #39 9efc924:6569 | 31637 | – |
| INC-30 | `GET /me/notifications` | Merged #42 ba00baa:7620 | 33181 | – |
| INC-31 | `POST /me/notifications/read` | Merged #42 ba00baa:7734 | 33305 | – |
| IMG-01 | `GET /incidents/{incident_id}/capture-sessions` | Merged | 21742 | – |
| IMG-02 | `POST /incidents/{incident_id}/capture-sessions` | Merged | 21887 | – |
| IMG-03 | `GET /incidents/{incident_id}/capture-sessions/{session_id}` | Merged | 21950 | – |
| IMG-04 | `POST /incidents/{incident_id}/capture-sessions/{session_id}/upload-intents` | Merged #43 42be92c:5858 | 22263 | 22289 |
| IMG-05 | `POST /incidents/{incident_id}/capture-sessions/{session_id}/upload-intents/{intent_id}/complete` | Merged #43 42be92c:6002 | 22427 | 22463 |
| IMG-06 | `GET /incidents/{incident_id}/capture-sessions/{session_id}/images` | Merged | 22013 | – |
| IMG-07 | `GET /incidents/{incident_id}/images/{image_id}` | Merged | 25070 | – |
| IMG-08 | `PATCH /incidents/{incident_id}/images/{image_id}/location` | Merged 6287c1a | 25143 | – |
| IMG-09 | `DELETE /incidents/{incident_id}/images/{image_id}` | Merged 6287c1a | 25009 | – |
| IMG-10 | `GET /incidents/{incident_id}/rasters` | Merged | 29389 | – |
| IMG-11 | `POST /incidents/{incident_id}/capture-sessions/{session_id}/rasters/register` | Merged | 22172 | 22198 |
| IMG-12 | `POST /incidents/{incident_id}/jobs` | Merged | 27934 | 27950 |
| IMG-13 | `GET /incidents/{incident_id}/jobs` | Merged | 27788 | – |
| IMG-14 | `GET /incidents/{incident_id}/jobs/{job_id}` | Merged | 28015 | – |
| IMG-15 | `POST /incidents/{incident_id}/jobs/{job_id}/retry` | Merged | 28078 | 28104 |
| IMG-16 | `GET /ai-models` | Merged | 17707 | – |
| IMG-17 | `POST /admin/ai-models` | Merged | 16604 | – |
| IMG-18 | `PATCH /admin/ai-models/{model_id}` | Merged | 16655 | – |
| IMG-19 | `POST /admin/ai-models/{model_id}/activate` | Merged | 16718 | – |
| IMG-20 | `GET /incidents/{incident_id}/capture-sessions/{session_id}/upload-intents/{intent_id}` | Merged #43 42be92c:5939 | 22354 | – |
| IMG-21 | `POST /incidents/{incident_id}/import-upload-intents` | Merged #43 42be92c:6206 | 25216 | 25232 |
| IMG-22 | `POST /incidents/{incident_id}/import-upload-intents/{intent_id}/complete` | Merged #43 42be92c:6330 | 25360 | 25386 |
| IMG-23 | `GET /incidents/{incident_id}/import-upload-intents/{intent_id}` | Merged #43 42be92c:6277 | 25297 | – |
| IMG-24 | `GET /incidents/{incident_id}/layers` | Merged | 28159 | – |
| CIT-01 | `POST /citizen/auth/otp/request` | Merged | 18271 | – |
| CIT-02 | `POST /citizen/auth/otp/verify` | Merged 6287c1a | 18322 | – |
| CIT-03 | `POST /citizen/auth/logout` | Merged | 18240 | – |
| CIT-04 | `GET /citizen/me` | Merged | 18373 | – |
| CIT-05 | `PATCH /citizen/me` | Merged | 18402 | – |
| CIT-06 | `POST /citizen/media/upload-intents` | Merged | 18453 | 18459 |
| CIT-07 | `POST /citizen/media/upload-intents/{intent_id}/complete` | Merged | 18577 | 18593 |
| CIT-08 | `POST /citizen/requests` | Merged | 18753 | 18759 |
| CIT-09 | `GET /citizen/requests` | Merged | 18658 | – |
| CIT-10 | `GET /citizen/requests/{request_id}` | Merged | 18824 | – |
| CIT-11 | `POST /media/upload-intents` | Merged #43 42be92c:8563 | 33356 | 33362 |
| CIT-12 | `POST /media/upload-intents/{intent_id}/complete` | Merged #43 42be92c:8667 | 33480 | 33496 |
| CIT-13 | `GET /media/{media_id}/download-url` | Merged | 33561 | – |
| CIT-14 | `GET /incidents/{incident_id}/citizen-requests` | Merged | 23508 | – |
| CIT-15 | `GET /incidents/{incident_id}/citizen-requests/{request_id}` | Merged | 23661 | – |
| CIT-16 | `POST /incidents/{incident_id}/citizen-requests/{request_id}/verify` | Merged 6287c1a | 23870 | – |
| CIT-17 | `POST /incidents/{incident_id}/citizen-requests/{request_id}/reject` | Merged | 23797 | – |
| CIT-18 | `POST /incidents/{incident_id}/citizen-requests/{request_id}/duplicate` | Merged | 23724 | – |
| CIT-19 | `GET /admin/citizen-requests/unmatched` | Merged 6287c1a | 16969 | – |
| CIT-20 | `POST /admin/citizen-requests/{request_id}/triage` | Merged 6287c1a | 17067 | – |
| CIT-21 | `GET /admin/citizens/{citizen_id}/requests` | Merged 6287c1a | 17208 | – |
| CIT-22 | `POST /admin/citizens/{citizen_id}/block` | Merged 6287c1a | 17145 | – |
| CIT-23 | `POST /admin/citizens/{citizen_id}/unblock` | Merged 6287c1a | 17291 | – |
| CIT-24 | `GET /citizen/media/upload-intents/{intent_id}` | Merged | 18524 | – |
| CIT-25 | `GET /media/upload-intents/{intent_id}` | Merged #43 42be92c:8624 | 33427 | – |
| BLD-01 | `GET /incidents/{incident_id}/buildings` | Merged | 20773 | – |
| BLD-02 | `POST /incidents/{incident_id}/buildings` | Merged | 20966 | – |
| BLD-03 | `POST /incidents/{incident_id}/buildings/import` | Merged | 21029 | 21045 |
| BLD-04 | `GET /incidents/{incident_id}/buildings/{building_id}` | Merged | 21110 | – |
| BLD-05 | `PATCH /incidents/{incident_id}/buildings/{building_id}` | Merged | 21171 | – |
| BLD-06 | `GET /incidents/{incident_id}/buildings/{building_id}/imagery` | Merged | 21675 | – |
| BLD-07 | `GET /incidents/{incident_id}/buildings/{building_id}/assessments` | Merged | 21244 | – |
| BLD-08 | `POST /incidents/{incident_id}/buildings/{building_id}/assessments/{assessment_id}/review` | Merged | 21428 | – |
| BLD-09 | `POST /incidents/{incident_id}/buildings/{building_id}/assessments/propose` | Merged 6287c1a | 21337 | 21363 |
| BLD-10 | `GET /incidents/{incident_id}/buildings/{building_id}/cost-estimates` | Merged | 21511 | – |
| BLD-11 | `POST /incidents/{incident_id}/buildings/{building_id}/cost-estimates` | Merged | 21602 | – |
| BLD-12 | `GET /incidents/{incident_id}/damage-summary` | Merged | 23966 | – |
| BLD-13 | `GET /cost-profiles` | Merged | 18877 | – |
| BLD-14 | `GET /cost-profiles/{profile_id}` | Merged | 19035 | – |
| BLD-15 | `POST /cost-profiles` | Merged | 18984 | – |
| BLD-16 | `PATCH /cost-profiles/{profile_id}` | Merged | 19086 | – |
| RD-01 | `GET /incidents/{incident_id}/roads` | Merged | 30480 | – |
| RD-02 | `GET /incidents/{incident_id}/roads/{segment_id}` | Merged | 30751 | – |
| RD-03 | `GET /incidents/{incident_id}/roads/{segment_id}/observations` | Merged | 30815 | – |
| RD-04 | `POST /incidents/{incident_id}/roads/{segment_id}/observations` | Merged 6287c1a | 30907 | 30934 |
| RD-05 | `POST /incidents/{incident_id}/roads/import` | Merged | 30670 | 30686 |
| CS-01 | `GET /incidents/{incident_id}/detections` | Merged | 24040 | – |
| CS-02 | `GET /incidents/{incident_id}/detections/{detection_id}` | Merged | 24255 | – |
| CS-03 | `POST /incidents/{incident_id}/detections/{detection_id}/review` | Merged 6287c1a | 24319 | – |
| CS-04 | `GET /incidents/{incident_id}/tracks` | Merged | 31773 | – |
| CS-05 | `GET /incidents/{incident_id}/tracks/{track_id}` | Merged | 31922 | – |
| CS-06 | `POST /incidents/{incident_id}/tracks/{track_id}/convert-to-case` | Merged | 31985 | – |
| CS-07 | `GET /incidents/{incident_id}/cases` | Merged | 22528 | – |
| CS-08 | `GET /me/cases` | Merged | 32528 | – |
| CS-09 | `POST /incidents/{incident_id}/cases` | Merged | 22731 | 22747 |
| CS-10 | `GET /incidents/{incident_id}/cases/{case_id}` | Merged | 22812 | – |
| CS-11 | `PATCH /incidents/{incident_id}/cases/{case_id}` | Merged | 22873 | 22899 |
| CS-12 | `POST /incidents/{incident_id}/cases/{case_id}/verify` | Merged | 23435 | – |
| CS-13 | `POST /incidents/{incident_id}/cases/{case_id}/assign` | Merged | 22964 | – |
| CS-14 | `POST /incidents/{incident_id}/cases/{case_id}/triage` | Merged | 23344 | 23370 |
| CS-15 | `POST /incidents/{incident_id}/cases/{case_id}/status` | Merged | 23253 | 23279 |
| CS-16 | `GET /incidents/{incident_id}/cases/{case_id}/events` | Merged | 23037 | – |
| CS-17 | `POST /incidents/{incident_id}/cases/{case_id}/events` | Merged | 23151 | 23177 |
| CS-18 | `GET /facilities` | Merged | 19149 | – |
| CS-19 | `POST /facilities` | Merged | 19277 | – |
| CS-20 | `PATCH /facilities/{facility_id}` | Merged | 19328 | – |
| HZ-01 | `GET /incidents/{incident_id}/hazards` | Merged | 24608 | – |
| HZ-02 | `POST /incidents/{incident_id}/hazards` | Merged 6287c1a | 24792 | 24808 |
| HZ-03 | `GET /incidents/{incident_id}/hazards/{hazard_id}` | Merged | 24873 | – |
| HZ-04 | `POST /incidents/{incident_id}/hazards/{hazard_id}/status` | Merged | 24936 | – |
| HZ-05 | `GET /incidents/{incident_id}/infrastructure-assets` | Merged | 25451 | – |
| HZ-06 | `POST /incidents/{incident_id}/infrastructure-assets` | Merged | 25597 | – |
| HZ-07 | `PATCH /incidents/{incident_id}/infrastructure-assets/{asset_id}` | Merged | 25660 | – |
| HZ-08 | `POST /incidents/{incident_id}/infrastructure-assets/{asset_id}/power-state` | Merged | 25733 | – |
| HZ-09 | `POST /integrations/utility/power-states` | Merged 6287c1a | 32376 | – |
| HZ-17 | `GET /alerts/active` | Merged | 17823 | – |
| HZ-10 | `GET /incidents/{incident_id}/alerts` | Merged | 20001 | – |
| HZ-11 | `GET /incidents/{incident_id}/alerts/{alert_id}` | Merged | 20139 | – |
| HZ-12 | `POST /incidents/{incident_id}/alerts/{alert_id}/acknowledge` | Merged | 20202 | – |
| HZ-13 | `POST /incidents/{incident_id}/alerts/{alert_id}/resolve` | Merged | 20265 | – |
| HZ-14 | `GET /hazard-rules` | Merged | 19391 | – |
| HZ-15 | `POST /admin/hazard-rules` | Merged | 17354 | – |
| HZ-16 | `PATCH /admin/hazard-rules/{rule_id}` | Merged | 17405 | – |
| RT-01 | `POST /incidents/{incident_id}/routes/plan` | Merged | 31198 | – |
| RT-02 | `POST /incidents/{incident_id}/routes` | Merged | 31135 | – |
| RT-03 | `GET /incidents/{incident_id}/routes` | Merged | 30999 | – |
| RT-04 | `GET /incidents/{incident_id}/routes/{route_id}` | Merged | 31261 | – |
| RT-05 | `GET /me/missions/{mission_id}/route` | Merged | 33128 | – |
| RP-01 | `GET /incidents/{incident_id}/reports` | Merged | 29556 | – |
| RP-02 | `POST /incidents/{incident_id}/reports` | Merged | 29682 | – |
| RP-03 | `GET /incidents/{incident_id}/reports/{report_id}` | Merged | 29745 | – |
| RP-04 | `PATCH /incidents/{incident_id}/reports/{report_id}` | Merged 6287c1a | 29806 | – |
| RP-05 | `POST /incidents/{incident_id}/reports/{report_id}/submit` | Merged 6287c1a | 30400 | – |
| RP-06 | `POST /incidents/{incident_id}/reports/{report_id}/return` | Merged | 30220 | – |
| RP-07 | `POST /incidents/{incident_id}/reports/{report_id}/approve` | Merged | 29896 | – |
| RP-08 | `POST /incidents/{incident_id}/reports/{report_id}/publish` | Merged | 30140 | – |
| RP-09 | `POST /incidents/{incident_id}/reports/{report_id}/shares` | Merged | 30310 | – |
| RP-10 | `POST /incidents/{incident_id}/reports/{report_id}/export-pdf` | Merged 6287c1a | 29986 | 30012 |
| RP-11 | `GET /incidents/{incident_id}/reports/{report_id}/pdf` | Merged | 30077 | – |
| RP-12 | `POST /incidents/{incident_id}/similar-incidents` | Merged | 31324 | – |
| RP-13 | `GET /incidents/{incident_id}/exports/geojson` | Merged | 24516 | – |
| RP-14 | `GET /reports/shared` | Merged | 33614 | – |
| EV-01 | `GET /incidents/{incident_id}/events` | Merged #33 cc9a864:740 | 24393 | – |
| ID-A | `GET /agencies/{agency_id}` | Merged #34 76edc34:1767 | 17593 | – |
| ID-B | `POST /users/{user_id}/invitation` | Merged #34 76edc34:2552 | 34643 | – |
| ACC-01 | `GET /incidents/{incident_id}/assignment-candidates` | Merged f92dee4 | 20338 | – |
| ACC-02 | `GET /incidents/{incident_id}/assignments` | Merged f92dee4 | 20497 | – |
| ACC-03 | `POST /incidents/{incident_id}/assignments` | Merged f92dee4 | 20601 | 20617 |
| ACC-04 | `POST /incidents/{incident_id}/assignments/{assignment_id}/revoke` | Merged f92dee4 | 20682 | 20708 |
| ACC-05 | `GET /me/invitations` | Merged f92dee4 | 32779 | – |
| ACC-06 | `POST /me/invitations/{invitation_id}/response` | Merged f92dee4 | 32852 | 32868 |
| ING-01 | `GET /incidents/{incident_id}/ingest-batches` | Merged 06ed93e | 25806 | – |
| ING-02 | `POST /incidents/{incident_id}/ingest-batches` | Merged 06ed93e | 25914 | 25930 |
| ING-03 | `GET /incidents/{incident_id}/ingest-batches/{batch_id}` | Merged 06ed93e | 25995 | – |
| ING-04 | `PATCH /incidents/{incident_id}/ingest-batches/{batch_id}` | Merged 06ed93e | 26056 | 26082 |
| ING-05 | `POST /incidents/{incident_id}/ingest-batches/{batch_id}/analyze` | Merged 06ed93e | 26147 | 26173 |
| ING-06 | `GET /incidents/{incident_id}/ingest-batches/{batch_id}/artifacts` | Merged 06ed93e | 26238 | – |
| ING-07 | `POST /incidents/{incident_id}/ingest-batches/{batch_id}/cancel` | Merged 06ed93e | 26354 | 26380 |
| ING-08 | `GET /incidents/{incident_id}/ingest-batches/{batch_id}/files` | Merged 06ed93e | 26445 | – |
| ING-09 | `POST /incidents/{incident_id}/ingest-batches/{batch_id}/files` | Merged 06ed93e | 26597 | 26623 |
| ING-10 | `PATCH /incidents/{incident_id}/ingest-batches/{batch_id}/files/{file_id}` | Merged 06ed93e | 26688 | 26724 |
| ING-11 | `POST /incidents/{incident_id}/ingest-batches/{batch_id}/files/{file_id}/complete` | Merged 06ed93e | 26789 | 26825 |
| ING-12 | `GET /incidents/{incident_id}/ingest-batches/{batch_id}/files/{file_id}/parts` | Merged 06ed93e | 26890 | – |
| ING-13 | `POST /incidents/{incident_id}/ingest-batches/{batch_id}/files/{file_id}/sign` | Merged 06ed93e | 26963 | 26999 |
| ING-14 | `POST /incidents/{incident_id}/ingest-batches/{batch_id}/preflight` | Merged 06ed93e | 27064 | 27090 |
| ING-15 | `POST /incidents/{incident_id}/ingest-batches/{batch_id}/proposals/{proposal_id}/review` | Merged 06ed93e | 27288 | 27324 |
| ING-16 | `POST /incidents/{incident_id}/ingest-batches/{batch_id}/resume` | Merged 06ed93e | 27389 | 27415 |
| ING-17 | `GET /incidents/{incident_id}/ingest-batches/{batch_id}/steps` | Merged 06ed93e | 27480 | – |
| ING-18 | `POST /incidents/{incident_id}/ingest-batches/{batch_id}/steps/{step_id}/retry` | Merged 06ed93e | 27624 | 27660 |
| ING-19 | `GET /incidents/{incident_id}/ingest-batches/{batch_id}/proposals` | Merged 1eea67e | 27155 | – |
