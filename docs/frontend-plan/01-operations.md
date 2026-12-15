# 01 · Operation register

Every path below follows `/api/v1`. IDs are shorthand for these exact operations throughout the plan. ID-A and ID-B are local aliases for two additional operations. Ranges include both ends.

- **Merged** means the exact method and path exist at `92c7f4c`. All 193 match across 159 paths. Recheck request variants, roles and event versions independently after each rebase.
- **#** cites an introducing PR where recorded. **R** denotes a refusal for the action or a subset of callers. See [05](05-gaps.md) for owner decisions including OD-43.
- **O** and **Key** point to the method and Idempotency-Key in merged OpenAPI. A dash excludes automatic replay. Human decisions always require explicit interaction.

| ID | Method and path | Availability | O line | Key |
|---|---|---|---:|---:|
| ID-01 | `POST /auth/login` | Merged #28 66d05a3:456 | 14918 | – |
| ID-02 | `POST /auth/mfa/verify` | Merged | 15028 | – |
| ID-03 | `POST /auth/refresh` | Merged #28 66d05a3:611 | 15167 | – |
| ID-04 | `POST /auth/logout` | Merged #28 66d05a3:497 | 14977 | – |
| ID-05 | `POST /auth/invitations/accept` | Merged #28 66d05a3:422 | 14874 | – |
| ID-06 | `POST /auth/password-reset/request` | Merged #28 66d05a3:572 | 15123 | – |
| ID-07 | `POST /auth/password-reset/confirm` | Merged #28 66d05a3:538 | 15079 | – |
| ID-08 | `GET /me` | Merged #28 66d05a3:652 | 26849 | – |
| ID-09 | `PATCH /me` | Merged #28 66d05a3:671 | 26878 | – |
| ID-10 | `POST /me/mfa/enroll` | Merged | 27231 | – |
| ID-11 | `POST /me/mfa/confirm` | Merged | 27180 | – |
| ID-12 | `POST /me/devices` | Merged #42 ba00baa:7403 | 27046 | 27052 |
| ID-13 | `DELETE /me/devices/{device_id}` | Merged #42 ba00baa:7474 | 27127 | – |
| ID-14 | `GET /view-presets/current` | Merged #40 c63126c:8365 | 29195 | – |
| ID-15 | `GET /roles` | Merged #34 76edc34:2264 | 27861 | – |
| ID-16 | `GET /agencies` | Merged #34 76edc34:1652 | 14519 | – |
| ID-17 | `POST /admin/agencies` | Merged #34 76edc34:1440 | 13733 | – |
| ID-18 | `PATCH /agencies/{agency_id}` | Merged #34 76edc34:1808 | 14695 | – |
| ID-19 | `GET /users` | Merged #34 76edc34:2285 | 28447 | – |
| ID-20 | `GET /users/{user_id}` | Merged #34 76edc34:2458 | 28658 | – |
| ID-21 | `POST /users` | Merged #34 76edc34:2417 | 28607 | – |
| ID-22 | `PATCH /users/{user_id}` | Merged #34 76edc34:2499 | 28709 | – |
| ID-23 | `POST /users/{user_id}/suspend` | Merged #34 76edc34:2638 | 28878 | – |
| ID-24 | `POST /users/{user_id}/reactivate` | Merged #34 76edc34:2595 | 28825 | – |
| ID-25 | `GET /teams` | Merged #35 5263257:2893 | 27892 | – |
| ID-26 | `POST /teams` | Merged #35 5263257:3016 / R 10 | 28025 | – |
| ID-27 | `PATCH /teams/{team_id}` | Merged #35 5263257:3057 / R 10 | 28076 | – |
| ID-28 | `GET /teams/{team_id}/members` | Merged #35 5263257:3110 | 28139 | – |
| ID-29 | `POST /teams/{team_id}/members` | Merged #35 5263257:3191 / R 10 | 28230 | – |
| ID-30 | `PATCH /teams/{team_id}/members/{user_id}` | Merged #35 5263257:3255 / R 10 | 28311 | – |
| ID-31 | `POST /teams/{team_id}/members/{user_id}/remove` | Merged #35 5263257:3318 / R 10 | 28384 | – |
| ID-32 | `GET /vehicles` | Merged #35 5263257:3767 | 28931 | – |
| ID-33 | `POST /vehicles` | Merged #35 5263257:3907 / R 10 | 29081 | – |
| ID-34 | `PATCH /vehicles/{vehicle_id}` | Merged #35 5263257:3948 / R 10 | 29132 | – |
| ID-35 | `GET /admin/audit-log` | Merged #34 76edc34:1481 | 13951 | – |
| INC-01 | `GET /incidents` | Merged #36 ce9177e:3391 | 16485 | – |
| INC-02 | `POST /incidents` | Merged #36 ce9177e:3536 | 16640 | – |
| INC-03 | `GET /incidents/{incident_id}` | Merged #36 ce9177e:3577 | 16691 | – |
| INC-04 | `PATCH /incidents/{incident_id}` | Merged #36 ce9177e:3648 | 16772 | – |
| INC-05 | `POST /incidents/{incident_id}/status` | Merged #36 ce9177e:3973 | 26157 | – |
| INC-06 | `POST /incidents/{incident_id}/agencies` | Merged #36 ce9177e:3701 | 16835 | – |
| INC-07 | `POST /incidents/{incident_id}/invitations/respond` | Merged #36 ce9177e:3920 | 22279 | – |
| INC-08 | `POST /incidents/{incident_id}/agencies/{agency_id}/withdraw` | Merged #36 ce9177e:3754 / R 11 | 16898 | – |
| INC-09 | `GET /incidents/{incident_id}/zones` | Merged #36 ce9177e:4026 | 26500 | – |
| INC-10 | `POST /incidents/{incident_id}/zones` | Merged #36 ce9177e:4137 | 26621 | – |
| INC-11 | `PATCH /incidents/{incident_id}/zones/{zone_id}` | Merged #36 ce9177e:4241 | 26745 | – |
| INC-12 | `DELETE /incidents/{incident_id}/zones/{zone_id}` | Merged #36 ce9177e:4190 | 26684 | – |
| INC-13 | `GET /incidents/{incident_id}/missions` | Merged #37 b8a5f0a:4768 | 22766 | – |
| INC-14 | `GET /me/missions` | Merged #37 b8a5f0a:5901 | 27262 | – |
| INC-15 | `POST /incidents/{incident_id}/missions` | Merged #37 b8a5f0a:4932 | 22940 | – |
| INC-16 | `GET /incidents/{incident_id}/missions/{mission_id}` | Merged #37 b8a5f0a:4985 | 23003 | – |
| INC-17 | `PATCH /incidents/{incident_id}/missions/{mission_id}` | Merged #37 b8a5f0a:5066 | 23094 | – |
| INC-18 | `POST /incidents/{incident_id}/missions/{mission_id}/status` | Merged #37 b8a5f0a:5429 | 23507 | 23533 |
| INC-19 | `GET /incidents/{incident_id}/missions/{mission_id}/history` | Merged #37 b8a5f0a:5346 | 23414 | – |
| INC-20 | `POST /incidents/{incident_id}/missions/{mission_id}/assignments` | Merged #37 b8a5f0a:5129 | 23167 | – |
| INC-21 | `POST /incidents/{incident_id}/missions/{mission_id}/assignments/{assignment_id}/respond` | Merged #37 b8a5f0a:5255 | 23313 | 23349 |
| INC-22 | `POST /incidents/{incident_id}/missions/{mission_id}/assignments/{assignment_id}/release` | Merged #37 b8a5f0a:5192 | 23240 | – |
| INC-23 | `POST /incidents/{incident_id}/positions` | Merged #39 9efc924:6038 | 23598 | 23614 |
| INC-24 | `GET /incidents/{incident_id}/positions/latest` | Merged #39 9efc924:6236 | 23816 | – |
| INC-25 | `GET /incidents/{incident_id}/positions/history` | Merged #39 9efc924:6109 | 23679 | – |
| INC-26 | `POST /incidents/{incident_id}/sos` | Merged #39 9efc924:6445 | 25940 | 25956 |
| INC-27 | `GET /incidents/{incident_id}/sos` | Merged #39 9efc924:6353 | 25838 | – |
| INC-28 | `POST /incidents/{incident_id}/sos/{sos_id}/acknowledge` | Merged #39 9efc924:6516 | 26021 | – |
| INC-29 | `POST /incidents/{incident_id}/sos/{sos_id}/resolve` | Merged #39 9efc924:6569 | 26084 | – |
| INC-30 | `GET /me/notifications` | Merged #42 ba00baa:7620 | 27428 | – |
| INC-31 | `POST /me/notifications/read` | Merged #42 ba00baa:7734 | 27552 | – |
| IMG-01 | `GET /incidents/{incident_id}/capture-sessions` | Merged | 18257 | – |
| IMG-02 | `POST /incidents/{incident_id}/capture-sessions` | Merged | 18402 | – |
| IMG-03 | `GET /incidents/{incident_id}/capture-sessions/{session_id}` | Merged | 18465 | – |
| IMG-04 | `POST /incidents/{incident_id}/capture-sessions/{session_id}/upload-intents` | Merged #43 42be92c:5858 | 18778 | 18804 |
| IMG-05 | `POST /incidents/{incident_id}/capture-sessions/{session_id}/upload-intents/{intent_id}/complete` | Merged #43 42be92c:6002 | 18942 | 18978 |
| IMG-06 | `GET /incidents/{incident_id}/capture-sessions/{session_id}/images` | Merged | 18528 | – |
| IMG-07 | `GET /incidents/{incident_id}/images/{image_id}` | Merged | 21548 | – |
| IMG-08 | `PATCH /incidents/{incident_id}/images/{image_id}/location` | Merged R 25 | 21621 | – |
| IMG-09 | `DELETE /incidents/{incident_id}/images/{image_id}` | Merged R 25 | 21487 | – |
| IMG-10 | `GET /incidents/{incident_id}/rasters` | Merged | 23943 | – |
| IMG-11 | `POST /incidents/{incident_id}/capture-sessions/{session_id}/rasters/register` | Merged | 18687 | 18713 |
| IMG-12 | `POST /incidents/{incident_id}/jobs` | Merged | 22488 | 22504 |
| IMG-13 | `GET /incidents/{incident_id}/jobs` | Merged | 22342 | – |
| IMG-14 | `GET /incidents/{incident_id}/jobs/{job_id}` | Merged | 22569 | – |
| IMG-15 | `POST /incidents/{incident_id}/jobs/{job_id}/retry` | Merged | 22632 | 22658 |
| IMG-16 | `GET /ai-models` | Merged | 14758 | – |
| IMG-17 | `POST /admin/ai-models` | Merged | 13784 | – |
| IMG-18 | `PATCH /admin/ai-models/{model_id}` | Merged | 13835 | – |
| IMG-19 | `POST /admin/ai-models/{model_id}/activate` | Merged | 13898 | – |
| IMG-20 | `GET /incidents/{incident_id}/capture-sessions/{session_id}/upload-intents/{intent_id}` | Merged #43 42be92c:5939 | 18869 | – |
| IMG-21 | `POST /incidents/{incident_id}/import-upload-intents` | Merged #43 42be92c:6206 | 21694 | 21710 |
| IMG-22 | `POST /incidents/{incident_id}/import-upload-intents/{intent_id}/complete` | Merged #43 42be92c:6330 | 21838 | 21864 |
| IMG-23 | `GET /incidents/{incident_id}/import-upload-intents/{intent_id}` | Merged #43 42be92c:6277 | 21775 | – |
| IMG-24 | `GET /incidents/{incident_id}/layers` | Merged | 22713 | – |
| CIT-01 | `POST /citizen/auth/otp/request` | Merged | 15249 | – |
| CIT-02 | `POST /citizen/auth/otp/verify` | Merged R 09 | 15300 | – |
| CIT-03 | `POST /citizen/auth/logout` | Merged | 15218 | – |
| CIT-04 | `GET /citizen/me` | Merged | 15351 | – |
| CIT-05 | `PATCH /citizen/me` | Merged | 15380 | – |
| CIT-06 | `POST /citizen/media/upload-intents` | Merged | 15431 | 15437 |
| CIT-07 | `POST /citizen/media/upload-intents/{intent_id}/complete` | Merged | 15555 | 15571 |
| CIT-08 | `POST /citizen/requests` | Merged | 15731 | 15737 |
| CIT-09 | `GET /citizen/requests` | Merged | 15636 | – |
| CIT-10 | `GET /citizen/requests/{request_id}` | Merged | 15802 | – |
| CIT-11 | `POST /media/upload-intents` | Merged #43 42be92c:8563 | 27603 | 27609 |
| CIT-12 | `POST /media/upload-intents/{intent_id}/complete` | Merged #43 42be92c:8667 | 27727 | 27743 |
| CIT-13 | `GET /media/{media_id}/download-url` | Merged | 27808 | – |
| CIT-14 | `GET /incidents/{incident_id}/citizen-requests` | Merged | 20018 | – |
| CIT-15 | `GET /incidents/{incident_id}/citizen-requests/{request_id}` | Merged | 20166 | – |
| CIT-16 | `POST /incidents/{incident_id}/citizen-requests/{request_id}/verify` | Merged R 31 | 20375 | – |
| CIT-17 | `POST /incidents/{incident_id}/citizen-requests/{request_id}/reject` | Merged | 20302 | – |
| CIT-18 | `POST /incidents/{incident_id}/citizen-requests/{request_id}/duplicate` | Merged | 20229 | – |
| CIT-19 | `GET /admin/citizen-requests/unmatched` | Merged R 04 | 14132 | – |
| CIT-20 | `POST /admin/citizen-requests/{request_id}/triage` | Merged R 04 | 14163 | – |
| CIT-21 | `GET /admin/citizens/{citizen_id}/requests` | Merged R 05 | 14289 | – |
| CIT-22 | `POST /admin/citizens/{citizen_id}/block` | Merged R 05 | 14226 | – |
| CIT-23 | `POST /admin/citizens/{citizen_id}/unblock` | Merged R 05 | 14342 | – |
| CIT-24 | `GET /citizen/media/upload-intents/{intent_id}` | Merged | 15502 | – |
| CIT-25 | `GET /media/upload-intents/{intent_id}` | Merged #43 42be92c:8624 | 27674 | – |
| BLD-01 | `GET /incidents/{incident_id}/buildings` | Merged | 17293 | – |
| BLD-02 | `POST /incidents/{incident_id}/buildings` | Merged | 17481 | – |
| BLD-03 | `POST /incidents/{incident_id}/buildings/import` | Merged | 17544 | 17560 |
| BLD-04 | `GET /incidents/{incident_id}/buildings/{building_id}` | Merged | 17625 | – |
| BLD-05 | `PATCH /incidents/{incident_id}/buildings/{building_id}` | Merged | 17686 | – |
| BLD-06 | `GET /incidents/{incident_id}/buildings/{building_id}/imagery` | Merged | 18190 | – |
| BLD-07 | `GET /incidents/{incident_id}/buildings/{building_id}/assessments` | Merged | 17759 | – |
| BLD-08 | `POST /incidents/{incident_id}/buildings/{building_id}/assessments/{assessment_id}/review` | Merged | 17943 | – |
| BLD-09 | `POST /incidents/{incident_id}/buildings/{building_id}/assessments/propose` | Merged R 26 | 17852 | 17878 |
| BLD-10 | `GET /incidents/{incident_id}/buildings/{building_id}/cost-estimates` | Merged | 18026 | – |
| BLD-11 | `POST /incidents/{incident_id}/buildings/{building_id}/cost-estimates` | Merged | 18117 | – |
| BLD-12 | `GET /incidents/{incident_id}/damage-summary` | Merged | 20459 | – |
| BLD-13 | `GET /cost-profiles` | Merged | 15855 | – |
| BLD-14 | `GET /cost-profiles/{profile_id}` | Merged | 16013 | – |
| BLD-15 | `POST /cost-profiles` | Merged | 15962 | – |
| BLD-16 | `PATCH /cost-profiles/{profile_id}` | Merged | 16064 | – |
| RD-01 | `GET /incidents/{incident_id}/roads` | Merged | 24927 | – |
| RD-02 | `GET /incidents/{incident_id}/roads/{segment_id}` | Merged | 25198 | – |
| RD-03 | `GET /incidents/{incident_id}/roads/{segment_id}/observations` | Merged | 25262 | – |
| RD-04 | `POST /incidents/{incident_id}/roads/{segment_id}/observations` | Merged R 30 | 25354 | 25381 |
| RD-05 | `POST /incidents/{incident_id}/roads/import` | Merged | 25117 | 25133 |
| CS-01 | `GET /incidents/{incident_id}/detections` | Merged | 20533 | – |
| CS-02 | `GET /incidents/{incident_id}/detections/{detection_id}` | Merged | 20743 | – |
| CS-03 | `POST /incidents/{incident_id}/detections/{detection_id}/review` | Merged R 07 | 20807 | – |
| CS-04 | `GET /incidents/{incident_id}/tracks` | Merged | 26220 | – |
| CS-05 | `GET /incidents/{incident_id}/tracks/{track_id}` | Merged | 26364 | – |
| CS-06 | `POST /incidents/{incident_id}/tracks/{track_id}/convert-to-case` | Merged | 26427 | – |
| CS-07 | `GET /incidents/{incident_id}/cases` | Merged | 19043 | – |
| CS-08 | `GET /me/cases` | Merged | 26929 | – |
| CS-09 | `POST /incidents/{incident_id}/cases` | Merged | 19241 | 19257 |
| CS-10 | `GET /incidents/{incident_id}/cases/{case_id}` | Merged | 19322 | – |
| CS-11 | `PATCH /incidents/{incident_id}/cases/{case_id}` | Merged | 19383 | 19409 |
| CS-12 | `POST /incidents/{incident_id}/cases/{case_id}/verify` | Merged | 19945 | – |
| CS-13 | `POST /incidents/{incident_id}/cases/{case_id}/assign` | Merged | 19474 | – |
| CS-14 | `POST /incidents/{incident_id}/cases/{case_id}/triage` | Merged | 19854 | 19880 |
| CS-15 | `POST /incidents/{incident_id}/cases/{case_id}/status` | Merged | 19763 | 19789 |
| CS-16 | `GET /incidents/{incident_id}/cases/{case_id}/events` | Merged | 19547 | – |
| CS-17 | `POST /incidents/{incident_id}/cases/{case_id}/events` | Merged | 19661 | 19687 |
| CS-18 | `GET /facilities` | Merged | 16127 | – |
| CS-19 | `POST /facilities` | Merged | 16255 | – |
| CS-20 | `PATCH /facilities/{facility_id}` | Merged | 16306 | – |
| HZ-01 | `GET /incidents/{incident_id}/hazards` | Merged | 21091 | – |
| HZ-02 | `POST /incidents/{incident_id}/hazards` | Merged R 01/12 | 21270 | 21286 |
| HZ-03 | `GET /incidents/{incident_id}/hazards/{hazard_id}` | Merged | 21351 | – |
| HZ-04 | `POST /incidents/{incident_id}/hazards/{hazard_id}/status` | Merged | 21414 | – |
| HZ-05 | `GET /incidents/{incident_id}/infrastructure-assets` | Merged | 21929 | – |
| HZ-06 | `POST /incidents/{incident_id}/infrastructure-assets` | Merged | 22070 | – |
| HZ-07 | `PATCH /incidents/{incident_id}/infrastructure-assets/{asset_id}` | Merged | 22133 | – |
| HZ-08 | `POST /incidents/{incident_id}/infrastructure-assets/{asset_id}/power-state` | Merged | 22206 | – |
| HZ-09 | `POST /integrations/utility/power-states` | Merged R 37 | 26818 | – |
| HZ-10 | `GET /incidents/{incident_id}/alerts` | Merged | 16961 | – |
| HZ-11 | `GET /incidents/{incident_id}/alerts/{alert_id}` | Merged | 17094 | – |
| HZ-12 | `POST /incidents/{incident_id}/alerts/{alert_id}/acknowledge` | Merged | 17157 | – |
| HZ-13 | `POST /incidents/{incident_id}/alerts/{alert_id}/resolve` | Merged | 17220 | – |
| HZ-14 | `GET /hazard-rules` | Merged | 16369 | – |
| HZ-15 | `POST /admin/hazard-rules` | Merged | 14405 | – |
| HZ-16 | `PATCH /admin/hazard-rules/{rule_id}` | Merged | 14456 | – |
| RT-01 | `POST /incidents/{incident_id}/routes/plan` | Merged | 25645 | – |
| RT-02 | `POST /incidents/{incident_id}/routes` | Merged | 25582 | – |
| RT-03 | `GET /incidents/{incident_id}/routes` | Merged | 25446 | – |
| RT-04 | `GET /incidents/{incident_id}/routes/{route_id}` | Merged | 25708 | – |
| RT-05 | `GET /me/missions/{mission_id}/route` | Merged | 27375 | – |
| RP-01 | `GET /incidents/{incident_id}/reports` | Merged | 24105 | – |
| RP-02 | `POST /incidents/{incident_id}/reports` | Merged | 24231 | – |
| RP-03 | `GET /incidents/{incident_id}/reports/{report_id}` | Merged | 24294 | – |
| RP-04 | `PATCH /incidents/{incident_id}/reports/{report_id}` | Merged R 03 | 24355 | – |
| RP-05 | `POST /incidents/{incident_id}/reports/{report_id}/submit` | Merged R 03 | 24864 | – |
| RP-06 | `POST /incidents/{incident_id}/reports/{report_id}/return` | Merged | 24718 | – |
| RP-07 | `POST /incidents/{incident_id}/reports/{report_id}/approve` | Merged | 24428 | – |
| RP-08 | `POST /incidents/{incident_id}/reports/{report_id}/publish` | Merged | 24655 | – |
| RP-09 | `POST /incidents/{incident_id}/reports/{report_id}/shares` | Merged | 24791 | – |
| RP-10 | `POST /incidents/{incident_id}/reports/{report_id}/export-pdf` | Merged R 06 | 24501 | 24527 |
| RP-11 | `GET /incidents/{incident_id}/reports/{report_id}/pdf` | Merged | 24592 | – |
| RP-12 | `POST /incidents/{incident_id}/similar-incidents` | Merged | 25771 | – |
| RP-13 | `GET /incidents/{incident_id}/exports/geojson` | Merged | 21004 | – |
| EV-01 | `GET /incidents/{incident_id}/events` | Merged #33 cc9a864:740 | 20881 | – |
| ID-A | `GET /agencies/{agency_id}` | Merged #34 76edc34:1767 | 14644 | – |
| ID-B | `POST /users/{user_id}/invitation` | Merged #34 76edc34:2552 | 28772 | – |
