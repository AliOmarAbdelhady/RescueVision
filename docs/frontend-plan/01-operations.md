# 01 · Operation register

Every path below follows `/api/v1`. IDs are shorthand for these exact operations throughout the plan. ID-A and ID-B are local aliases for two additional operations. Ranges include both ends.

- **Merged** means the exact method and path exist in the checked-in OpenAPI document. The register covers 220 operations across 182 paths. 43 operations declare an Idempotency-Key header. Recheck request variants, roles and event versions independently after each rebase.
- **#** cites an introducing PR where recorded. **R** denotes a refusal for the action or a subset of callers. See [05](05-gaps.md) for owner decisions including OD-43.
- **O** and **Key** point to the method and Idempotency-Key in merged OpenAPI. A dash excludes automatic replay. Human decisions always require explicit interaction.

| ID | Method and path | Availability | O line | Key |
|---|---|---|---:|---:|
| ID-01 | `POST /auth/login` | Merged #28 66d05a3:456 | 17805 | – |
| ID-02 | `POST /auth/mfa/verify` | Merged | 17915 | – |
| ID-03 | `POST /auth/refresh` | Merged #28 66d05a3:611 | 18054 | – |
| ID-04 | `POST /auth/logout` | Merged #28 66d05a3:497 | 17864 | – |
| ID-05 | `POST /auth/invitations/accept` | Merged #28 66d05a3:422 | 17761 | – |
| ID-06 | `POST /auth/password-reset/request` | Merged #28 66d05a3:572 | 18010 | – |
| ID-07 | `POST /auth/password-reset/confirm` | Merged #28 66d05a3:538 | 17966 | – |
| ID-08 | `GET /me` | Merged #28 66d05a3:652 | 32313 | – |
| ID-09 | `PATCH /me` | Merged #28 66d05a3:671 | 32342 | – |
| ID-10 | `POST /me/mfa/enroll` | Merged | 32849 | – |
| ID-11 | `POST /me/mfa/confirm` | Merged | 32798 | – |
| ID-12 | `POST /me/devices` | Merged #42 ba00baa:7403 | 32510 | 32516 |
| ID-13 | `DELETE /me/devices/{device_id}` | Merged #42 ba00baa:7474 | 32591 | – |
| ID-14 | `GET /view-presets/current` | Merged #40 c63126c:8365 | 34931 | – |
| ID-15 | `GET /roles` | Merged #34 76edc34:2264 | 33597 | – |
| ID-16 | `GET /agencies` | Merged #34 76edc34:1652 | 17333 | – |
| ID-17 | `POST /admin/agencies` | Merged #34 76edc34:1440 | 16418 | – |
| ID-18 | `PATCH /agencies/{agency_id}` | Merged #34 76edc34:1808 | 17509 | – |
| ID-19 | `GET /users` | Merged #34 76edc34:2285 | 34183 | – |
| ID-20 | `GET /users/{user_id}` | Merged #34 76edc34:2458 | 34394 | – |
| ID-21 | `POST /users` | Merged #34 76edc34:2417 | 34343 | – |
| ID-22 | `PATCH /users/{user_id}` | Merged #34 76edc34:2499 | 34445 | – |
| ID-23 | `POST /users/{user_id}/suspend` | Merged #34 76edc34:2638 | 34614 | – |
| ID-24 | `POST /users/{user_id}/reactivate` | Merged #34 76edc34:2595 | 34561 | – |
| ID-25 | `GET /teams` | Merged #35 5263257:2893 | 33628 | – |
| ID-26 | `POST /teams` | Merged #35 5263257:3016 (6287c1a) | 33761 | – |
| ID-27 | `PATCH /teams/{team_id}` | Merged #35 5263257:3057 (6287c1a) | 33812 | – |
| ID-28 | `GET /teams/{team_id}/members` | Merged #35 5263257:3110 | 33875 | – |
| ID-29 | `POST /teams/{team_id}/members` | Merged #35 5263257:3191 (6287c1a) | 33966 | – |
| ID-30 | `PATCH /teams/{team_id}/members/{user_id}` | Merged #35 5263257:3255 (6287c1a) | 34047 | – |
| ID-31 | `POST /teams/{team_id}/members/{user_id}/remove` | Merged #35 5263257:3318 (6287c1a) | 34120 | – |
| ID-32 | `GET /vehicles` | Merged #35 5263257:3767 | 34667 | – |
| ID-33 | `POST /vehicles` | Merged #35 5263257:3907 (6287c1a) | 34817 | – |
| ID-34 | `PATCH /vehicles/{vehicle_id}` | Merged #35 5263257:3948 (6287c1a) | 34868 | – |
| ID-35 | `GET /admin/audit-log` | Merged #34 76edc34:1481 | 16653 | – |
| INC-01 | `GET /incidents` | Merged #36 ce9177e:3391 | 19372 | – |
| INC-02 | `POST /incidents` | Merged #36 ce9177e:3536 | 19545 | – |
| INC-03 | `GET /incidents/{incident_id}` | Merged #36 ce9177e:3577 | 19596 | – |
| INC-04 | `PATCH /incidents/{incident_id}` | Merged #36 ce9177e:3648 | 19677 | – |
| INC-05 | `POST /incidents/{incident_id}/status` | Merged #36 ce9177e:3973 | 31575 | – |
| INC-06 | `POST /incidents/{incident_id}/agencies` | Merged #36 ce9177e:3701 | 19740 | – |
| INC-07 | `POST /incidents/{incident_id}/invitations/respond` | Merged #36 ce9177e:3920 | 27590 | – |
| INC-08 | `POST /incidents/{incident_id}/agencies/{agency_id}/withdraw` | Merged #36 ce9177e:3754 (6287c1a) | 19803 | – |
| INC-09 | `GET /incidents/{incident_id}/zones` | Merged #36 ce9177e:4026 | 31923 | – |
| INC-10 | `POST /incidents/{incident_id}/zones` | Merged #36 ce9177e:4137 | 32044 | – |
| INC-11 | `PATCH /incidents/{incident_id}/zones/{zone_id}` | Merged #36 ce9177e:4241 | 32168 | – |
| INC-12 | `DELETE /incidents/{incident_id}/zones/{zone_id}` | Merged #36 ce9177e:4190 | 32107 | – |
| INC-13 | `GET /incidents/{incident_id}/missions` | Merged #37 b8a5f0a:4768 | 28077 | – |
| INC-14 | `GET /me/missions` | Merged #37 b8a5f0a:5901 | 32880 | – |
| INC-15 | `POST /incidents/{incident_id}/missions` | Merged #37 b8a5f0a:4932 | 28251 | – |
| INC-16 | `GET /incidents/{incident_id}/missions/{mission_id}` | Merged #37 b8a5f0a:4985 | 28314 | – |
| INC-17 | `PATCH /incidents/{incident_id}/missions/{mission_id}` | Merged #37 b8a5f0a:5066 | 28405 | – |
| INC-18 | `POST /incidents/{incident_id}/missions/{mission_id}/status` | Merged #37 b8a5f0a:5429 | 28818 | 28844 |
| INC-19 | `GET /incidents/{incident_id}/missions/{mission_id}/history` | Merged #37 b8a5f0a:5346 | 28725 | – |
| INC-20 | `POST /incidents/{incident_id}/missions/{mission_id}/assignments` | Merged #37 b8a5f0a:5129 | 28478 | – |
| INC-21 | `POST /incidents/{incident_id}/missions/{mission_id}/assignments/{assignment_id}/respond` | Merged #37 b8a5f0a:5255 | 28624 | 28660 |
| INC-22 | `POST /incidents/{incident_id}/missions/{mission_id}/assignments/{assignment_id}/release` | Merged #37 b8a5f0a:5192 | 28551 | – |
| INC-23 | `POST /incidents/{incident_id}/positions` | Merged #39 9efc924:6038 | 28909 | 28925 |
| INC-24 | `GET /incidents/{incident_id}/positions/latest` | Merged #39 9efc924:6236 | 29127 | – |
| INC-25 | `GET /incidents/{incident_id}/positions/history` | Merged #39 9efc924:6109 | 28990 | – |
| INC-26 | `POST /incidents/{incident_id}/sos` | Merged #39 9efc924:6445 | 31358 | 31374 |
| INC-27 | `GET /incidents/{incident_id}/sos` | Merged #39 9efc924:6353 | 31256 | – |
| INC-28 | `POST /incidents/{incident_id}/sos/{sos_id}/acknowledge` | Merged #39 9efc924:6516 | 31439 | – |
| INC-29 | `POST /incidents/{incident_id}/sos/{sos_id}/resolve` | Merged #39 9efc924:6569 | 31502 | – |
| INC-30 | `GET /me/notifications` | Merged #42 ba00baa:7620 | 33046 | – |
| INC-31 | `POST /me/notifications/read` | Merged #42 ba00baa:7734 | 33170 | – |
| IMG-01 | `GET /incidents/{incident_id}/capture-sessions` | Merged | 21607 | – |
| IMG-02 | `POST /incidents/{incident_id}/capture-sessions` | Merged | 21752 | – |
| IMG-03 | `GET /incidents/{incident_id}/capture-sessions/{session_id}` | Merged | 21815 | – |
| IMG-04 | `POST /incidents/{incident_id}/capture-sessions/{session_id}/upload-intents` | Merged #43 42be92c:5858 | 22128 | 22154 |
| IMG-05 | `POST /incidents/{incident_id}/capture-sessions/{session_id}/upload-intents/{intent_id}/complete` | Merged #43 42be92c:6002 | 22292 | 22328 |
| IMG-06 | `GET /incidents/{incident_id}/capture-sessions/{session_id}/images` | Merged | 21878 | – |
| IMG-07 | `GET /incidents/{incident_id}/images/{image_id}` | Merged | 24935 | – |
| IMG-08 | `PATCH /incidents/{incident_id}/images/{image_id}/location` | Merged 6287c1a | 25008 | – |
| IMG-09 | `DELETE /incidents/{incident_id}/images/{image_id}` | Merged 6287c1a | 24874 | – |
| IMG-10 | `GET /incidents/{incident_id}/rasters` | Merged | 29254 | – |
| IMG-11 | `POST /incidents/{incident_id}/capture-sessions/{session_id}/rasters/register` | Merged | 22037 | 22063 |
| IMG-12 | `POST /incidents/{incident_id}/jobs` | Merged | 27799 | 27815 |
| IMG-13 | `GET /incidents/{incident_id}/jobs` | Merged | 27653 | – |
| IMG-14 | `GET /incidents/{incident_id}/jobs/{job_id}` | Merged | 27880 | – |
| IMG-15 | `POST /incidents/{incident_id}/jobs/{job_id}/retry` | Merged | 27943 | 27969 |
| IMG-16 | `GET /ai-models` | Merged | 17572 | – |
| IMG-17 | `POST /admin/ai-models` | Merged | 16469 | – |
| IMG-18 | `PATCH /admin/ai-models/{model_id}` | Merged | 16520 | – |
| IMG-19 | `POST /admin/ai-models/{model_id}/activate` | Merged | 16583 | – |
| IMG-20 | `GET /incidents/{incident_id}/capture-sessions/{session_id}/upload-intents/{intent_id}` | Merged #43 42be92c:5939 | 22219 | – |
| IMG-21 | `POST /incidents/{incident_id}/import-upload-intents` | Merged #43 42be92c:6206 | 25081 | 25097 |
| IMG-22 | `POST /incidents/{incident_id}/import-upload-intents/{intent_id}/complete` | Merged #43 42be92c:6330 | 25225 | 25251 |
| IMG-23 | `GET /incidents/{incident_id}/import-upload-intents/{intent_id}` | Merged #43 42be92c:6277 | 25162 | – |
| IMG-24 | `GET /incidents/{incident_id}/layers` | Merged | 28024 | – |
| CIT-01 | `POST /citizen/auth/otp/request` | Merged | 18136 | – |
| CIT-02 | `POST /citizen/auth/otp/verify` | Merged 6287c1a | 18187 | – |
| CIT-03 | `POST /citizen/auth/logout` | Merged | 18105 | – |
| CIT-04 | `GET /citizen/me` | Merged | 18238 | – |
| CIT-05 | `PATCH /citizen/me` | Merged | 18267 | – |
| CIT-06 | `POST /citizen/media/upload-intents` | Merged | 18318 | 18324 |
| CIT-07 | `POST /citizen/media/upload-intents/{intent_id}/complete` | Merged | 18442 | 18458 |
| CIT-08 | `POST /citizen/requests` | Merged | 18618 | 18624 |
| CIT-09 | `GET /citizen/requests` | Merged | 18523 | – |
| CIT-10 | `GET /citizen/requests/{request_id}` | Merged | 18689 | – |
| CIT-11 | `POST /media/upload-intents` | Merged #43 42be92c:8563 | 33221 | 33227 |
| CIT-12 | `POST /media/upload-intents/{intent_id}/complete` | Merged #43 42be92c:8667 | 33345 | 33361 |
| CIT-13 | `GET /media/{media_id}/download-url` | Merged | 33426 | – |
| CIT-14 | `GET /incidents/{incident_id}/citizen-requests` | Merged | 23373 | – |
| CIT-15 | `GET /incidents/{incident_id}/citizen-requests/{request_id}` | Merged | 23526 | – |
| CIT-16 | `POST /incidents/{incident_id}/citizen-requests/{request_id}/verify` | Merged 6287c1a | 23735 | – |
| CIT-17 | `POST /incidents/{incident_id}/citizen-requests/{request_id}/reject` | Merged | 23662 | – |
| CIT-18 | `POST /incidents/{incident_id}/citizen-requests/{request_id}/duplicate` | Merged | 23589 | – |
| CIT-19 | `GET /admin/citizen-requests/unmatched` | Merged 6287c1a | 16834 | – |
| CIT-20 | `POST /admin/citizen-requests/{request_id}/triage` | Merged 6287c1a | 16932 | – |
| CIT-21 | `GET /admin/citizens/{citizen_id}/requests` | Merged 6287c1a | 17073 | – |
| CIT-22 | `POST /admin/citizens/{citizen_id}/block` | Merged 6287c1a | 17010 | – |
| CIT-23 | `POST /admin/citizens/{citizen_id}/unblock` | Merged 6287c1a | 17156 | – |
| CIT-24 | `GET /citizen/media/upload-intents/{intent_id}` | Merged | 18389 | – |
| CIT-25 | `GET /media/upload-intents/{intent_id}` | Merged #43 42be92c:8624 | 33292 | – |
| BLD-01 | `GET /incidents/{incident_id}/buildings` | Merged | 20638 | – |
| BLD-02 | `POST /incidents/{incident_id}/buildings` | Merged | 20831 | – |
| BLD-03 | `POST /incidents/{incident_id}/buildings/import` | Merged | 20894 | 20910 |
| BLD-04 | `GET /incidents/{incident_id}/buildings/{building_id}` | Merged | 20975 | – |
| BLD-05 | `PATCH /incidents/{incident_id}/buildings/{building_id}` | Merged | 21036 | – |
| BLD-06 | `GET /incidents/{incident_id}/buildings/{building_id}/imagery` | Merged | 21540 | – |
| BLD-07 | `GET /incidents/{incident_id}/buildings/{building_id}/assessments` | Merged | 21109 | – |
| BLD-08 | `POST /incidents/{incident_id}/buildings/{building_id}/assessments/{assessment_id}/review` | Merged | 21293 | – |
| BLD-09 | `POST /incidents/{incident_id}/buildings/{building_id}/assessments/propose` | Merged 6287c1a | 21202 | 21228 |
| BLD-10 | `GET /incidents/{incident_id}/buildings/{building_id}/cost-estimates` | Merged | 21376 | – |
| BLD-11 | `POST /incidents/{incident_id}/buildings/{building_id}/cost-estimates` | Merged | 21467 | – |
| BLD-12 | `GET /incidents/{incident_id}/damage-summary` | Merged | 23831 | – |
| BLD-13 | `GET /cost-profiles` | Merged | 18742 | – |
| BLD-14 | `GET /cost-profiles/{profile_id}` | Merged | 18900 | – |
| BLD-15 | `POST /cost-profiles` | Merged | 18849 | – |
| BLD-16 | `PATCH /cost-profiles/{profile_id}` | Merged | 18951 | – |
| RD-01 | `GET /incidents/{incident_id}/roads` | Merged | 30345 | – |
| RD-02 | `GET /incidents/{incident_id}/roads/{segment_id}` | Merged | 30616 | – |
| RD-03 | `GET /incidents/{incident_id}/roads/{segment_id}/observations` | Merged | 30680 | – |
| RD-04 | `POST /incidents/{incident_id}/roads/{segment_id}/observations` | Merged 6287c1a | 30772 | 30799 |
| RD-05 | `POST /incidents/{incident_id}/roads/import` | Merged | 30535 | 30551 |
| CS-01 | `GET /incidents/{incident_id}/detections` | Merged | 23905 | – |
| CS-02 | `GET /incidents/{incident_id}/detections/{detection_id}` | Merged | 24120 | – |
| CS-03 | `POST /incidents/{incident_id}/detections/{detection_id}/review` | Merged 6287c1a | 24184 | – |
| CS-04 | `GET /incidents/{incident_id}/tracks` | Merged | 31638 | – |
| CS-05 | `GET /incidents/{incident_id}/tracks/{track_id}` | Merged | 31787 | – |
| CS-06 | `POST /incidents/{incident_id}/tracks/{track_id}/convert-to-case` | Merged | 31850 | – |
| CS-07 | `GET /incidents/{incident_id}/cases` | Merged | 22393 | – |
| CS-08 | `GET /me/cases` | Merged | 32393 | – |
| CS-09 | `POST /incidents/{incident_id}/cases` | Merged | 22596 | 22612 |
| CS-10 | `GET /incidents/{incident_id}/cases/{case_id}` | Merged | 22677 | – |
| CS-11 | `PATCH /incidents/{incident_id}/cases/{case_id}` | Merged | 22738 | 22764 |
| CS-12 | `POST /incidents/{incident_id}/cases/{case_id}/verify` | Merged | 23300 | – |
| CS-13 | `POST /incidents/{incident_id}/cases/{case_id}/assign` | Merged | 22829 | – |
| CS-14 | `POST /incidents/{incident_id}/cases/{case_id}/triage` | Merged | 23209 | 23235 |
| CS-15 | `POST /incidents/{incident_id}/cases/{case_id}/status` | Merged | 23118 | 23144 |
| CS-16 | `GET /incidents/{incident_id}/cases/{case_id}/events` | Merged | 22902 | – |
| CS-17 | `POST /incidents/{incident_id}/cases/{case_id}/events` | Merged | 23016 | 23042 |
| CS-18 | `GET /facilities` | Merged | 19014 | – |
| CS-19 | `POST /facilities` | Merged | 19142 | – |
| CS-20 | `PATCH /facilities/{facility_id}` | Merged | 19193 | – |
| HZ-01 | `GET /incidents/{incident_id}/hazards` | Merged | 24473 | – |
| HZ-02 | `POST /incidents/{incident_id}/hazards` | Merged 6287c1a | 24657 | 24673 |
| HZ-03 | `GET /incidents/{incident_id}/hazards/{hazard_id}` | Merged | 24738 | – |
| HZ-04 | `POST /incidents/{incident_id}/hazards/{hazard_id}/status` | Merged | 24801 | – |
| HZ-05 | `GET /incidents/{incident_id}/infrastructure-assets` | Merged | 25316 | – |
| HZ-06 | `POST /incidents/{incident_id}/infrastructure-assets` | Merged | 25462 | – |
| HZ-07 | `PATCH /incidents/{incident_id}/infrastructure-assets/{asset_id}` | Merged | 25525 | – |
| HZ-08 | `POST /incidents/{incident_id}/infrastructure-assets/{asset_id}/power-state` | Merged | 25598 | – |
| HZ-09 | `POST /integrations/utility/power-states` | Merged 6287c1a | 32241 | – |
| HZ-17 | `GET /alerts/active` | Merged | 17688 | – |
| HZ-10 | `GET /incidents/{incident_id}/alerts` | Merged | 19866 | – |
| HZ-11 | `GET /incidents/{incident_id}/alerts/{alert_id}` | Merged | 20004 | – |
| HZ-12 | `POST /incidents/{incident_id}/alerts/{alert_id}/acknowledge` | Merged | 20067 | – |
| HZ-13 | `POST /incidents/{incident_id}/alerts/{alert_id}/resolve` | Merged | 20130 | – |
| HZ-14 | `GET /hazard-rules` | Merged | 19256 | – |
| HZ-15 | `POST /admin/hazard-rules` | Merged | 17219 | – |
| HZ-16 | `PATCH /admin/hazard-rules/{rule_id}` | Merged | 17270 | – |
| RT-01 | `POST /incidents/{incident_id}/routes/plan` | Merged | 31063 | – |
| RT-02 | `POST /incidents/{incident_id}/routes` | Merged | 31000 | – |
| RT-03 | `GET /incidents/{incident_id}/routes` | Merged | 30864 | – |
| RT-04 | `GET /incidents/{incident_id}/routes/{route_id}` | Merged | 31126 | – |
| RT-05 | `GET /me/missions/{mission_id}/route` | Merged | 32993 | – |
| RP-01 | `GET /incidents/{incident_id}/reports` | Merged | 29421 | – |
| RP-02 | `POST /incidents/{incident_id}/reports` | Merged | 29547 | – |
| RP-03 | `GET /incidents/{incident_id}/reports/{report_id}` | Merged | 29610 | – |
| RP-04 | `PATCH /incidents/{incident_id}/reports/{report_id}` | Merged 6287c1a | 29671 | – |
| RP-05 | `POST /incidents/{incident_id}/reports/{report_id}/submit` | Merged 6287c1a | 30265 | – |
| RP-06 | `POST /incidents/{incident_id}/reports/{report_id}/return` | Merged | 30085 | – |
| RP-07 | `POST /incidents/{incident_id}/reports/{report_id}/approve` | Merged | 29761 | – |
| RP-08 | `POST /incidents/{incident_id}/reports/{report_id}/publish` | Merged | 30005 | – |
| RP-09 | `POST /incidents/{incident_id}/reports/{report_id}/shares` | Merged | 30175 | – |
| RP-10 | `POST /incidents/{incident_id}/reports/{report_id}/export-pdf` | Merged 6287c1a | 29851 | 29877 |
| RP-11 | `GET /incidents/{incident_id}/reports/{report_id}/pdf` | Merged | 29942 | – |
| RP-12 | `POST /incidents/{incident_id}/similar-incidents` | Merged | 31189 | – |
| RP-13 | `GET /incidents/{incident_id}/exports/geojson` | Merged | 24381 | – |
| RP-14 | `GET /reports/shared` | Merged | 33479 | – |
| EV-01 | `GET /incidents/{incident_id}/events` | Merged #33 cc9a864:740 | 24258 | – |
| ID-A | `GET /agencies/{agency_id}` | Merged #34 76edc34:1767 | 17458 | – |
| ID-B | `POST /users/{user_id}/invitation` | Merged #34 76edc34:2552 | 34508 | – |
| ACC-01 | `GET /incidents/{incident_id}/assignment-candidates` | Merged f92dee4 | 20203 | – |
| ACC-02 | `GET /incidents/{incident_id}/assignments` | Merged f92dee4 | 20362 | – |
| ACC-03 | `POST /incidents/{incident_id}/assignments` | Merged f92dee4 | 20466 | 20482 |
| ACC-04 | `POST /incidents/{incident_id}/assignments/{assignment_id}/revoke` | Merged f92dee4 | 20547 | 20573 |
| ACC-05 | `GET /me/invitations` | Merged f92dee4 | 32644 | – |
| ACC-06 | `POST /me/invitations/{invitation_id}/response` | Merged f92dee4 | 32717 | 32733 |
| ING-01 | `GET /incidents/{incident_id}/ingest-batches` | Merged 06ed93e | 25671 | – |
| ING-02 | `POST /incidents/{incident_id}/ingest-batches` | Merged 06ed93e | 25779 | 25795 |
| ING-03 | `GET /incidents/{incident_id}/ingest-batches/{batch_id}` | Merged 06ed93e | 25860 | – |
| ING-04 | `PATCH /incidents/{incident_id}/ingest-batches/{batch_id}` | Merged 06ed93e | 25921 | 25947 |
| ING-05 | `POST /incidents/{incident_id}/ingest-batches/{batch_id}/analyze` | Merged 06ed93e | 26012 | 26038 |
| ING-06 | `GET /incidents/{incident_id}/ingest-batches/{batch_id}/artifacts` | Merged 06ed93e | 26103 | – |
| ING-07 | `POST /incidents/{incident_id}/ingest-batches/{batch_id}/cancel` | Merged 06ed93e | 26219 | 26245 |
| ING-08 | `GET /incidents/{incident_id}/ingest-batches/{batch_id}/files` | Merged 06ed93e | 26310 | – |
| ING-09 | `POST /incidents/{incident_id}/ingest-batches/{batch_id}/files` | Merged 06ed93e | 26462 | 26488 |
| ING-10 | `PATCH /incidents/{incident_id}/ingest-batches/{batch_id}/files/{file_id}` | Merged 06ed93e | 26553 | 26589 |
| ING-11 | `POST /incidents/{incident_id}/ingest-batches/{batch_id}/files/{file_id}/complete` | Merged 06ed93e | 26654 | 26690 |
| ING-12 | `GET /incidents/{incident_id}/ingest-batches/{batch_id}/files/{file_id}/parts` | Merged 06ed93e | 26755 | – |
| ING-13 | `POST /incidents/{incident_id}/ingest-batches/{batch_id}/files/{file_id}/sign` | Merged 06ed93e | 26828 | 26864 |
| ING-14 | `POST /incidents/{incident_id}/ingest-batches/{batch_id}/preflight` | Merged 06ed93e | 26929 | 26955 |
| ING-15 | `POST /incidents/{incident_id}/ingest-batches/{batch_id}/proposals/{proposal_id}/review` | Merged 06ed93e | 27153 | 27189 |
| ING-16 | `POST /incidents/{incident_id}/ingest-batches/{batch_id}/resume` | Merged 06ed93e | 27254 | 27280 |
| ING-17 | `GET /incidents/{incident_id}/ingest-batches/{batch_id}/steps` | Merged 06ed93e | 27345 | – |
| ING-18 | `POST /incidents/{incident_id}/ingest-batches/{batch_id}/steps/{step_id}/retry` | Merged 06ed93e | 27489 | 27525 |
| ING-19 | `GET /incidents/{incident_id}/ingest-batches/{batch_id}/proposals` | Merged 1eea67e | 27020 | – |
