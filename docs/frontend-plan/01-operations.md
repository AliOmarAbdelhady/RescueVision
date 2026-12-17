# 01 · Operation register

Every path below follows `/api/v1`. IDs are shorthand for these exact operations throughout the plan. ID-A and ID-B are local aliases for two additional operations. Ranges include both ends.

- **Merged** means the exact method and path exist in the checked-in OpenAPI document. The register covers 195 operations across 161 paths. 28 operations declare an Idempotency-Key header. Recheck request variants, roles and event versions independently after each rebase.
- **#** cites an introducing PR where recorded. **R** denotes a refusal for the action or a subset of callers. See [05](05-gaps.md) for owner decisions including OD-43.
- **O** and **Key** point to the method and Idempotency-Key in merged OpenAPI. A dash excludes automatic replay. Human decisions always require explicit interaction.

| ID | Method and path | Availability | O line | Key |
|---|---|---|---:|---:|
| ID-01 | `POST /auth/login` | Merged #28 66d05a3:456 | 15182 | – |
| ID-02 | `POST /auth/mfa/verify` | Merged | 15292 | – |
| ID-03 | `POST /auth/refresh` | Merged #28 66d05a3:611 | 15431 | – |
| ID-04 | `POST /auth/logout` | Merged #28 66d05a3:497 | 15241 | – |
| ID-05 | `POST /auth/invitations/accept` | Merged #28 66d05a3:422 | 15138 | – |
| ID-06 | `POST /auth/password-reset/request` | Merged #28 66d05a3:572 | 15387 | – |
| ID-07 | `POST /auth/password-reset/confirm` | Merged #28 66d05a3:538 | 15343 | – |
| ID-08 | `GET /me` | Merged #28 66d05a3:652 | 27265 | – |
| ID-09 | `PATCH /me` | Merged #28 66d05a3:671 | 27294 | – |
| ID-10 | `POST /me/mfa/enroll` | Merged | 27647 | – |
| ID-11 | `POST /me/mfa/confirm` | Merged | 27596 | – |
| ID-12 | `POST /me/devices` | Merged #42 ba00baa:7403 | 27462 | 27468 |
| ID-13 | `DELETE /me/devices/{device_id}` | Merged #42 ba00baa:7474 | 27543 | – |
| ID-14 | `GET /view-presets/current` | Merged #40 c63126c:8365 | 29729 | – |
| ID-15 | `GET /roles` | Merged #34 76edc34:2264 | 28395 | – |
| ID-16 | `GET /agencies` | Merged #34 76edc34:1652 | 14710 | – |
| ID-17 | `POST /admin/agencies` | Merged #34 76edc34:1440 | 13907 | – |
| ID-18 | `PATCH /agencies/{agency_id}` | Merged #34 76edc34:1808 | 14886 | – |
| ID-19 | `GET /users` | Merged #34 76edc34:2285 | 28981 | – |
| ID-20 | `GET /users/{user_id}` | Merged #34 76edc34:2458 | 29192 | – |
| ID-21 | `POST /users` | Merged #34 76edc34:2417 | 29141 | – |
| ID-22 | `PATCH /users/{user_id}` | Merged #34 76edc34:2499 | 29243 | – |
| ID-23 | `POST /users/{user_id}/suspend` | Merged #34 76edc34:2638 | 29412 | – |
| ID-24 | `POST /users/{user_id}/reactivate` | Merged #34 76edc34:2595 | 29359 | – |
| ID-25 | `GET /teams` | Merged #35 5263257:2893 | 28426 | – |
| ID-26 | `POST /teams` | Merged #35 5263257:3016 / R 10 | 28559 | – |
| ID-27 | `PATCH /teams/{team_id}` | Merged #35 5263257:3057 / R 10 | 28610 | – |
| ID-28 | `GET /teams/{team_id}/members` | Merged #35 5263257:3110 | 28673 | – |
| ID-29 | `POST /teams/{team_id}/members` | Merged #35 5263257:3191 / R 10 | 28764 | – |
| ID-30 | `PATCH /teams/{team_id}/members/{user_id}` | Merged #35 5263257:3255 / R 10 | 28845 | – |
| ID-31 | `POST /teams/{team_id}/members/{user_id}/remove` | Merged #35 5263257:3318 / R 10 | 28918 | – |
| ID-32 | `GET /vehicles` | Merged #35 5263257:3767 | 29465 | – |
| ID-33 | `POST /vehicles` | Merged #35 5263257:3907 / R 10 | 29615 | – |
| ID-34 | `PATCH /vehicles/{vehicle_id}` | Merged #35 5263257:3948 / R 10 | 29666 | – |
| ID-35 | `GET /admin/audit-log` | Merged #34 76edc34:1481 | 14142 | – |
| INC-01 | `GET /incidents` | Merged #36 ce9177e:3391 | 16749 | – |
| INC-02 | `POST /incidents` | Merged #36 ce9177e:3536 | 16904 | – |
| INC-03 | `GET /incidents/{incident_id}` | Merged #36 ce9177e:3577 | 16955 | – |
| INC-04 | `PATCH /incidents/{incident_id}` | Merged #36 ce9177e:3648 | 17036 | – |
| INC-05 | `POST /incidents/{incident_id}/status` | Merged #36 ce9177e:3973 | 26568 | – |
| INC-06 | `POST /incidents/{incident_id}/agencies` | Merged #36 ce9177e:3701 | 17099 | – |
| INC-07 | `POST /incidents/{incident_id}/invitations/respond` | Merged #36 ce9177e:3920 | 22583 | – |
| INC-08 | `POST /incidents/{incident_id}/agencies/{agency_id}/withdraw` | Merged #36 ce9177e:3754 / R 11 | 17162 | – |
| INC-09 | `GET /incidents/{incident_id}/zones` | Merged #36 ce9177e:4026 | 26916 | – |
| INC-10 | `POST /incidents/{incident_id}/zones` | Merged #36 ce9177e:4137 | 27037 | – |
| INC-11 | `PATCH /incidents/{incident_id}/zones/{zone_id}` | Merged #36 ce9177e:4241 | 27161 | – |
| INC-12 | `DELETE /incidents/{incident_id}/zones/{zone_id}` | Merged #36 ce9177e:4190 | 27100 | – |
| INC-13 | `GET /incidents/{incident_id}/missions` | Merged #37 b8a5f0a:4768 | 23070 | – |
| INC-14 | `GET /me/missions` | Merged #37 b8a5f0a:5901 | 27678 | – |
| INC-15 | `POST /incidents/{incident_id}/missions` | Merged #37 b8a5f0a:4932 | 23244 | – |
| INC-16 | `GET /incidents/{incident_id}/missions/{mission_id}` | Merged #37 b8a5f0a:4985 | 23307 | – |
| INC-17 | `PATCH /incidents/{incident_id}/missions/{mission_id}` | Merged #37 b8a5f0a:5066 | 23398 | – |
| INC-18 | `POST /incidents/{incident_id}/missions/{mission_id}/status` | Merged #37 b8a5f0a:5429 | 23811 | 23837 |
| INC-19 | `GET /incidents/{incident_id}/missions/{mission_id}/history` | Merged #37 b8a5f0a:5346 | 23718 | – |
| INC-20 | `POST /incidents/{incident_id}/missions/{mission_id}/assignments` | Merged #37 b8a5f0a:5129 | 23471 | – |
| INC-21 | `POST /incidents/{incident_id}/missions/{mission_id}/assignments/{assignment_id}/respond` | Merged #37 b8a5f0a:5255 | 23617 | 23653 |
| INC-22 | `POST /incidents/{incident_id}/missions/{mission_id}/assignments/{assignment_id}/release` | Merged #37 b8a5f0a:5192 | 23544 | – |
| INC-23 | `POST /incidents/{incident_id}/positions` | Merged #39 9efc924:6038 | 23902 | 23918 |
| INC-24 | `GET /incidents/{incident_id}/positions/latest` | Merged #39 9efc924:6236 | 24120 | – |
| INC-25 | `GET /incidents/{incident_id}/positions/history` | Merged #39 9efc924:6109 | 23983 | – |
| INC-26 | `POST /incidents/{incident_id}/sos` | Merged #39 9efc924:6445 | 26351 | 26367 |
| INC-27 | `GET /incidents/{incident_id}/sos` | Merged #39 9efc924:6353 | 26249 | – |
| INC-28 | `POST /incidents/{incident_id}/sos/{sos_id}/acknowledge` | Merged #39 9efc924:6516 | 26432 | – |
| INC-29 | `POST /incidents/{incident_id}/sos/{sos_id}/resolve` | Merged #39 9efc924:6569 | 26495 | – |
| INC-30 | `GET /me/notifications` | Merged #42 ba00baa:7620 | 27844 | – |
| INC-31 | `POST /me/notifications/read` | Merged #42 ba00baa:7734 | 27968 | – |
| IMG-01 | `GET /incidents/{incident_id}/capture-sessions` | Merged | 18531 | – |
| IMG-02 | `POST /incidents/{incident_id}/capture-sessions` | Merged | 18676 | – |
| IMG-03 | `GET /incidents/{incident_id}/capture-sessions/{session_id}` | Merged | 18739 | – |
| IMG-04 | `POST /incidents/{incident_id}/capture-sessions/{session_id}/upload-intents` | Merged #43 42be92c:5858 | 19052 | 19078 |
| IMG-05 | `POST /incidents/{incident_id}/capture-sessions/{session_id}/upload-intents/{intent_id}/complete` | Merged #43 42be92c:6002 | 19216 | 19252 |
| IMG-06 | `GET /incidents/{incident_id}/capture-sessions/{session_id}/images` | Merged | 18802 | – |
| IMG-07 | `GET /incidents/{incident_id}/images/{image_id}` | Merged | 21847 | – |
| IMG-08 | `PATCH /incidents/{incident_id}/images/{image_id}/location` | Merged R 25 | 21920 | – |
| IMG-09 | `DELETE /incidents/{incident_id}/images/{image_id}` | Merged R 25 | 21786 | – |
| IMG-10 | `GET /incidents/{incident_id}/rasters` | Merged | 24247 | – |
| IMG-11 | `POST /incidents/{incident_id}/capture-sessions/{session_id}/rasters/register` | Merged | 18961 | 18987 |
| IMG-12 | `POST /incidents/{incident_id}/jobs` | Merged | 22792 | 22808 |
| IMG-13 | `GET /incidents/{incident_id}/jobs` | Merged | 22646 | – |
| IMG-14 | `GET /incidents/{incident_id}/jobs/{job_id}` | Merged | 22873 | – |
| IMG-15 | `POST /incidents/{incident_id}/jobs/{job_id}/retry` | Merged | 22936 | 22962 |
| IMG-16 | `GET /ai-models` | Merged | 14949 | – |
| IMG-17 | `POST /admin/ai-models` | Merged | 13958 | – |
| IMG-18 | `PATCH /admin/ai-models/{model_id}` | Merged | 14009 | – |
| IMG-19 | `POST /admin/ai-models/{model_id}/activate` | Merged | 14072 | – |
| IMG-20 | `GET /incidents/{incident_id}/capture-sessions/{session_id}/upload-intents/{intent_id}` | Merged #43 42be92c:5939 | 19143 | – |
| IMG-21 | `POST /incidents/{incident_id}/import-upload-intents` | Merged #43 42be92c:6206 | 21993 | 22009 |
| IMG-22 | `POST /incidents/{incident_id}/import-upload-intents/{intent_id}/complete` | Merged #43 42be92c:6330 | 22137 | 22163 |
| IMG-23 | `GET /incidents/{incident_id}/import-upload-intents/{intent_id}` | Merged #43 42be92c:6277 | 22074 | – |
| IMG-24 | `GET /incidents/{incident_id}/layers` | Merged | 23017 | – |
| CIT-01 | `POST /citizen/auth/otp/request` | Merged | 15513 | – |
| CIT-02 | `POST /citizen/auth/otp/verify` | Merged R 09 | 15564 | – |
| CIT-03 | `POST /citizen/auth/logout` | Merged | 15482 | – |
| CIT-04 | `GET /citizen/me` | Merged | 15615 | – |
| CIT-05 | `PATCH /citizen/me` | Merged | 15644 | – |
| CIT-06 | `POST /citizen/media/upload-intents` | Merged | 15695 | 15701 |
| CIT-07 | `POST /citizen/media/upload-intents/{intent_id}/complete` | Merged | 15819 | 15835 |
| CIT-08 | `POST /citizen/requests` | Merged | 15995 | 16001 |
| CIT-09 | `GET /citizen/requests` | Merged | 15900 | – |
| CIT-10 | `GET /citizen/requests/{request_id}` | Merged | 16066 | – |
| CIT-11 | `POST /media/upload-intents` | Merged #43 42be92c:8563 | 28019 | 28025 |
| CIT-12 | `POST /media/upload-intents/{intent_id}/complete` | Merged #43 42be92c:8667 | 28143 | 28159 |
| CIT-13 | `GET /media/{media_id}/download-url` | Merged | 28224 | – |
| CIT-14 | `GET /incidents/{incident_id}/citizen-requests` | Merged | 20297 | – |
| CIT-15 | `GET /incidents/{incident_id}/citizen-requests/{request_id}` | Merged | 20450 | – |
| CIT-16 | `POST /incidents/{incident_id}/citizen-requests/{request_id}/verify` | Merged R 31 | 20659 | – |
| CIT-17 | `POST /incidents/{incident_id}/citizen-requests/{request_id}/reject` | Merged | 20586 | – |
| CIT-18 | `POST /incidents/{incident_id}/citizen-requests/{request_id}/duplicate` | Merged | 20513 | – |
| CIT-19 | `GET /admin/citizen-requests/unmatched` | Merged R 04 | 14323 | – |
| CIT-20 | `POST /admin/citizen-requests/{request_id}/triage` | Merged R 04 | 14354 | – |
| CIT-21 | `GET /admin/citizens/{citizen_id}/requests` | Merged R 05 | 14480 | – |
| CIT-22 | `POST /admin/citizens/{citizen_id}/block` | Merged R 05 | 14417 | – |
| CIT-23 | `POST /admin/citizens/{citizen_id}/unblock` | Merged R 05 | 14533 | – |
| CIT-24 | `GET /citizen/media/upload-intents/{intent_id}` | Merged | 15766 | – |
| CIT-25 | `GET /media/upload-intents/{intent_id}` | Merged #43 42be92c:8624 | 28090 | – |
| BLD-01 | `GET /incidents/{incident_id}/buildings` | Merged | 17562 | – |
| BLD-02 | `POST /incidents/{incident_id}/buildings` | Merged | 17755 | – |
| BLD-03 | `POST /incidents/{incident_id}/buildings/import` | Merged | 17818 | 17834 |
| BLD-04 | `GET /incidents/{incident_id}/buildings/{building_id}` | Merged | 17899 | – |
| BLD-05 | `PATCH /incidents/{incident_id}/buildings/{building_id}` | Merged | 17960 | – |
| BLD-06 | `GET /incidents/{incident_id}/buildings/{building_id}/imagery` | Merged | 18464 | – |
| BLD-07 | `GET /incidents/{incident_id}/buildings/{building_id}/assessments` | Merged | 18033 | – |
| BLD-08 | `POST /incidents/{incident_id}/buildings/{building_id}/assessments/{assessment_id}/review` | Merged | 18217 | – |
| BLD-09 | `POST /incidents/{incident_id}/buildings/{building_id}/assessments/propose` | Merged R 26 | 18126 | 18152 |
| BLD-10 | `GET /incidents/{incident_id}/buildings/{building_id}/cost-estimates` | Merged | 18300 | – |
| BLD-11 | `POST /incidents/{incident_id}/buildings/{building_id}/cost-estimates` | Merged | 18391 | – |
| BLD-12 | `GET /incidents/{incident_id}/damage-summary` | Merged | 20743 | – |
| BLD-13 | `GET /cost-profiles` | Merged | 16119 | – |
| BLD-14 | `GET /cost-profiles/{profile_id}` | Merged | 16277 | – |
| BLD-15 | `POST /cost-profiles` | Merged | 16226 | – |
| BLD-16 | `PATCH /cost-profiles/{profile_id}` | Merged | 16328 | – |
| RD-01 | `GET /incidents/{incident_id}/roads` | Merged | 25338 | – |
| RD-02 | `GET /incidents/{incident_id}/roads/{segment_id}` | Merged | 25609 | – |
| RD-03 | `GET /incidents/{incident_id}/roads/{segment_id}/observations` | Merged | 25673 | – |
| RD-04 | `POST /incidents/{incident_id}/roads/{segment_id}/observations` | Merged R 30 | 25765 | 25792 |
| RD-05 | `POST /incidents/{incident_id}/roads/import` | Merged | 25528 | 25544 |
| CS-01 | `GET /incidents/{incident_id}/detections` | Merged | 20817 | – |
| CS-02 | `GET /incidents/{incident_id}/detections/{detection_id}` | Merged | 21032 | – |
| CS-03 | `POST /incidents/{incident_id}/detections/{detection_id}/review` | Merged R 07 | 21096 | – |
| CS-04 | `GET /incidents/{incident_id}/tracks` | Merged | 26631 | – |
| CS-05 | `GET /incidents/{incident_id}/tracks/{track_id}` | Merged | 26780 | – |
| CS-06 | `POST /incidents/{incident_id}/tracks/{track_id}/convert-to-case` | Merged | 26843 | – |
| CS-07 | `GET /incidents/{incident_id}/cases` | Merged | 19317 | – |
| CS-08 | `GET /me/cases` | Merged | 27345 | – |
| CS-09 | `POST /incidents/{incident_id}/cases` | Merged | 19520 | 19536 |
| CS-10 | `GET /incidents/{incident_id}/cases/{case_id}` | Merged | 19601 | – |
| CS-11 | `PATCH /incidents/{incident_id}/cases/{case_id}` | Merged | 19662 | 19688 |
| CS-12 | `POST /incidents/{incident_id}/cases/{case_id}/verify` | Merged | 20224 | – |
| CS-13 | `POST /incidents/{incident_id}/cases/{case_id}/assign` | Merged | 19753 | – |
| CS-14 | `POST /incidents/{incident_id}/cases/{case_id}/triage` | Merged | 20133 | 20159 |
| CS-15 | `POST /incidents/{incident_id}/cases/{case_id}/status` | Merged | 20042 | 20068 |
| CS-16 | `GET /incidents/{incident_id}/cases/{case_id}/events` | Merged | 19826 | – |
| CS-17 | `POST /incidents/{incident_id}/cases/{case_id}/events` | Merged | 19940 | 19966 |
| CS-18 | `GET /facilities` | Merged | 16391 | – |
| CS-19 | `POST /facilities` | Merged | 16519 | – |
| CS-20 | `PATCH /facilities/{facility_id}` | Merged | 16570 | – |
| HZ-01 | `GET /incidents/{incident_id}/hazards` | Merged | 21385 | – |
| HZ-02 | `POST /incidents/{incident_id}/hazards` | Merged R 01/12 | 21569 | 21585 |
| HZ-03 | `GET /incidents/{incident_id}/hazards/{hazard_id}` | Merged | 21650 | – |
| HZ-04 | `POST /incidents/{incident_id}/hazards/{hazard_id}/status` | Merged | 21713 | – |
| HZ-05 | `GET /incidents/{incident_id}/infrastructure-assets` | Merged | 22228 | – |
| HZ-06 | `POST /incidents/{incident_id}/infrastructure-assets` | Merged | 22374 | – |
| HZ-07 | `PATCH /incidents/{incident_id}/infrastructure-assets/{asset_id}` | Merged | 22437 | – |
| HZ-08 | `POST /incidents/{incident_id}/infrastructure-assets/{asset_id}/power-state` | Merged | 22510 | – |
| HZ-09 | `POST /integrations/utility/power-states` | Merged R 37 | 27234 | – |
| HZ-17 | `GET /alerts/active` | Merged | 15065 | – |
| HZ-10 | `GET /incidents/{incident_id}/alerts` | Merged | 17225 | – |
| HZ-11 | `GET /incidents/{incident_id}/alerts/{alert_id}` | Merged | 17363 | – |
| HZ-12 | `POST /incidents/{incident_id}/alerts/{alert_id}/acknowledge` | Merged | 17426 | – |
| HZ-13 | `POST /incidents/{incident_id}/alerts/{alert_id}/resolve` | Merged | 17489 | – |
| HZ-14 | `GET /hazard-rules` | Merged | 16633 | – |
| HZ-15 | `POST /admin/hazard-rules` | Merged | 14596 | – |
| HZ-16 | `PATCH /admin/hazard-rules/{rule_id}` | Merged | 14647 | – |
| RT-01 | `POST /incidents/{incident_id}/routes/plan` | Merged | 26056 | – |
| RT-02 | `POST /incidents/{incident_id}/routes` | Merged | 25993 | – |
| RT-03 | `GET /incidents/{incident_id}/routes` | Merged | 25857 | – |
| RT-04 | `GET /incidents/{incident_id}/routes/{route_id}` | Merged | 26119 | – |
| RT-05 | `GET /me/missions/{mission_id}/route` | Merged | 27791 | – |
| RP-01 | `GET /incidents/{incident_id}/reports` | Merged | 24414 | – |
| RP-02 | `POST /incidents/{incident_id}/reports` | Merged | 24540 | – |
| RP-03 | `GET /incidents/{incident_id}/reports/{report_id}` | Merged | 24603 | – |
| RP-04 | `PATCH /incidents/{incident_id}/reports/{report_id}` | Merged R 03 | 24664 | – |
| RP-05 | `POST /incidents/{incident_id}/reports/{report_id}/submit` | Merged R 03 | 25258 | – |
| RP-06 | `POST /incidents/{incident_id}/reports/{report_id}/return` | Merged | 25078 | – |
| RP-07 | `POST /incidents/{incident_id}/reports/{report_id}/approve` | Merged | 24754 | – |
| RP-08 | `POST /incidents/{incident_id}/reports/{report_id}/publish` | Merged | 24998 | – |
| RP-09 | `POST /incidents/{incident_id}/reports/{report_id}/shares` | Merged | 25168 | – |
| RP-10 | `POST /incidents/{incident_id}/reports/{report_id}/export-pdf` | Merged R 06 | 24844 | 24870 |
| RP-11 | `GET /incidents/{incident_id}/reports/{report_id}/pdf` | Merged | 24935 | – |
| RP-12 | `POST /incidents/{incident_id}/similar-incidents` | Merged | 26182 | – |
| RP-13 | `GET /incidents/{incident_id}/exports/geojson` | Merged | 21293 | – |
| RP-14 | `GET /reports/shared` | Merged | 28277 | – |
| EV-01 | `GET /incidents/{incident_id}/events` | Merged #33 cc9a864:740 | 21170 | – |
| ID-A | `GET /agencies/{agency_id}` | Merged #34 76edc34:1767 | 14835 | – |
| ID-B | `POST /users/{user_id}/invitation` | Merged #34 76edc34:2552 | 29306 | – |
