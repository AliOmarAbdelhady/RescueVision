# 01 · Operation register

Every path below follows `/api/v1`. IDs are shorthand for these exact operations throughout the plan. ID-A and ID-B are local aliases for two additional operations. Ranges include both ends.

- **Merged** means the exact method and path exist in the checked-in OpenAPI document. The register covers 221 operations across 183 paths. 43 operations declare an Idempotency-Key header. Recheck request variants, roles and event versions independently after each rebase.
- **#** cites an introducing PR where recorded. **R** denotes a refusal for the action or a subset of callers. See [05](05-gaps.md) for owner decisions including OD-43.
- **O** and **Key** point to the method and Idempotency-Key in merged OpenAPI. A dash excludes automatic replay. Human decisions always require explicit interaction.

| ID | Method and path | Availability | O line | Key |
|---|---|---|---:|---:|
| ID-01 | `POST /auth/login` | Merged #28 66d05a3:456 | 18043 | – |
| ID-02 | `POST /auth/mfa/verify` | Merged | 18153 | – |
| ID-03 | `POST /auth/refresh` | Merged #28 66d05a3:611 | 18292 | – |
| ID-04 | `POST /auth/logout` | Merged #28 66d05a3:497 | 18102 | – |
| ID-05 | `POST /auth/invitations/accept` | Merged #28 66d05a3:422 | 17999 | – |
| ID-06 | `POST /auth/password-reset/request` | Merged #28 66d05a3:572 | 18248 | – |
| ID-07 | `POST /auth/password-reset/confirm` | Merged #28 66d05a3:538 | 18204 | – |
| ID-08 | `GET /me` | Merged #28 66d05a3:652 | 32624 | – |
| ID-09 | `PATCH /me` | Merged #28 66d05a3:671 | 32653 | – |
| ID-10 | `POST /me/mfa/enroll` | Merged | 33160 | – |
| ID-11 | `POST /me/mfa/confirm` | Merged | 33109 | – |
| ID-12 | `POST /me/devices` | Merged #42 ba00baa:7403 | 32821 | 32827 |
| ID-13 | `DELETE /me/devices/{device_id}` | Merged #42 ba00baa:7474 | 32902 | – |
| ID-14 | `GET /view-presets/current` | Merged #40 c63126c:8365 | 35242 | – |
| ID-15 | `GET /roles` | Merged #34 76edc34:2264 | 33908 | – |
| ID-16 | `GET /agencies` | Merged #34 76edc34:1652 | 17571 | – |
| ID-17 | `POST /admin/agencies` | Merged #34 76edc34:1440 | 16656 | – |
| ID-18 | `PATCH /agencies/{agency_id}` | Merged #34 76edc34:1808 | 17747 | – |
| ID-19 | `GET /users` | Merged #34 76edc34:2285 | 34494 | – |
| ID-20 | `GET /users/{user_id}` | Merged #34 76edc34:2458 | 34705 | – |
| ID-21 | `POST /users` | Merged #34 76edc34:2417 | 34654 | – |
| ID-22 | `PATCH /users/{user_id}` | Merged #34 76edc34:2499 | 34756 | – |
| ID-23 | `POST /users/{user_id}/suspend` | Merged #34 76edc34:2638 | 34925 | – |
| ID-24 | `POST /users/{user_id}/reactivate` | Merged #34 76edc34:2595 | 34872 | – |
| ID-25 | `GET /teams` | Merged #35 5263257:2893 | 33939 | – |
| ID-26 | `POST /teams` | Merged #35 5263257:3016 (6287c1a) | 34072 | – |
| ID-27 | `PATCH /teams/{team_id}` | Merged #35 5263257:3057 (6287c1a) | 34123 | – |
| ID-28 | `GET /teams/{team_id}/members` | Merged #35 5263257:3110 | 34186 | – |
| ID-29 | `POST /teams/{team_id}/members` | Merged #35 5263257:3191 (6287c1a) | 34277 | – |
| ID-30 | `PATCH /teams/{team_id}/members/{user_id}` | Merged #35 5263257:3255 (6287c1a) | 34358 | – |
| ID-31 | `POST /teams/{team_id}/members/{user_id}/remove` | Merged #35 5263257:3318 (6287c1a) | 34431 | – |
| ID-32 | `GET /vehicles` | Merged #35 5263257:3767 | 34978 | – |
| ID-33 | `POST /vehicles` | Merged #35 5263257:3907 (6287c1a) | 35128 | – |
| ID-34 | `PATCH /vehicles/{vehicle_id}` | Merged #35 5263257:3948 (6287c1a) | 35179 | – |
| ID-35 | `GET /admin/audit-log` | Merged #34 76edc34:1481 | 16891 | – |
| INC-01 | `GET /incidents` | Merged #36 ce9177e:3391 | 19610 | – |
| INC-02 | `POST /incidents` | Merged #36 ce9177e:3536 | 19783 | – |
| INC-03 | `GET /incidents/{incident_id}` | Merged #36 ce9177e:3577 | 19834 | – |
| INC-04 | `PATCH /incidents/{incident_id}` | Merged #36 ce9177e:3648 | 19915 | – |
| INC-05 | `POST /incidents/{incident_id}/status` | Merged #36 ce9177e:3973 | 31886 | – |
| INC-06 | `POST /incidents/{incident_id}/agencies` | Merged #36 ce9177e:3701 | 19978 | – |
| INC-07 | `POST /incidents/{incident_id}/invitations/respond` | Merged #36 ce9177e:3920 | 27901 | – |
| INC-08 | `POST /incidents/{incident_id}/agencies/{agency_id}/withdraw` | Merged #36 ce9177e:3754 (6287c1a) | 20041 | – |
| INC-09 | `GET /incidents/{incident_id}/zones` | Merged #36 ce9177e:4026 | 32234 | – |
| INC-10 | `POST /incidents/{incident_id}/zones` | Merged #36 ce9177e:4137 | 32355 | – |
| INC-11 | `PATCH /incidents/{incident_id}/zones/{zone_id}` | Merged #36 ce9177e:4241 | 32479 | – |
| INC-12 | `DELETE /incidents/{incident_id}/zones/{zone_id}` | Merged #36 ce9177e:4190 | 32418 | – |
| INC-13 | `GET /incidents/{incident_id}/missions` | Merged #37 b8a5f0a:4768 | 28388 | – |
| INC-14 | `GET /me/missions` | Merged #37 b8a5f0a:5901 | 33191 | – |
| INC-15 | `POST /incidents/{incident_id}/missions` | Merged #37 b8a5f0a:4932 | 28562 | – |
| INC-16 | `GET /incidents/{incident_id}/missions/{mission_id}` | Merged #37 b8a5f0a:4985 | 28625 | – |
| INC-17 | `PATCH /incidents/{incident_id}/missions/{mission_id}` | Merged #37 b8a5f0a:5066 | 28716 | – |
| INC-18 | `POST /incidents/{incident_id}/missions/{mission_id}/status` | Merged #37 b8a5f0a:5429 | 29129 | 29155 |
| INC-19 | `GET /incidents/{incident_id}/missions/{mission_id}/history` | Merged #37 b8a5f0a:5346 | 29036 | – |
| INC-20 | `POST /incidents/{incident_id}/missions/{mission_id}/assignments` | Merged #37 b8a5f0a:5129 | 28789 | – |
| INC-21 | `POST /incidents/{incident_id}/missions/{mission_id}/assignments/{assignment_id}/respond` | Merged #37 b8a5f0a:5255 | 28935 | 28971 |
| INC-22 | `POST /incidents/{incident_id}/missions/{mission_id}/assignments/{assignment_id}/release` | Merged #37 b8a5f0a:5192 | 28862 | – |
| INC-23 | `POST /incidents/{incident_id}/positions` | Merged #39 9efc924:6038 | 29220 | 29236 |
| INC-24 | `GET /incidents/{incident_id}/positions/latest` | Merged #39 9efc924:6236 | 29438 | – |
| INC-25 | `GET /incidents/{incident_id}/positions/history` | Merged #39 9efc924:6109 | 29301 | – |
| INC-26 | `POST /incidents/{incident_id}/sos` | Merged #39 9efc924:6445 | 31669 | 31685 |
| INC-27 | `GET /incidents/{incident_id}/sos` | Merged #39 9efc924:6353 | 31567 | – |
| INC-28 | `POST /incidents/{incident_id}/sos/{sos_id}/acknowledge` | Merged #39 9efc924:6516 | 31750 | – |
| INC-29 | `POST /incidents/{incident_id}/sos/{sos_id}/resolve` | Merged #39 9efc924:6569 | 31813 | – |
| INC-30 | `GET /me/notifications` | Merged #42 ba00baa:7620 | 33357 | – |
| INC-31 | `POST /me/notifications/read` | Merged #42 ba00baa:7734 | 33481 | – |
| IMG-01 | `GET /incidents/{incident_id}/capture-sessions` | Merged | 21845 | – |
| IMG-02 | `POST /incidents/{incident_id}/capture-sessions` | Merged | 21990 | – |
| IMG-03 | `GET /incidents/{incident_id}/capture-sessions/{session_id}` | Merged | 22053 | – |
| IMG-04 | `POST /incidents/{incident_id}/capture-sessions/{session_id}/upload-intents` | Merged #43 42be92c:5858 | 22366 | 22392 |
| IMG-05 | `POST /incidents/{incident_id}/capture-sessions/{session_id}/upload-intents/{intent_id}/complete` | Merged #43 42be92c:6002 | 22530 | 22566 |
| IMG-06 | `GET /incidents/{incident_id}/capture-sessions/{session_id}/images` | Merged | 22116 | – |
| IMG-07 | `GET /incidents/{incident_id}/images/{image_id}` | Merged | 25173 | – |
| IMG-08 | `PATCH /incidents/{incident_id}/images/{image_id}/location` | Merged 6287c1a | 25246 | – |
| IMG-09 | `DELETE /incidents/{incident_id}/images/{image_id}` | Merged 6287c1a | 25112 | – |
| IMG-10 | `GET /incidents/{incident_id}/rasters` | Merged | 29565 | – |
| IMG-11 | `POST /incidents/{incident_id}/capture-sessions/{session_id}/rasters/register` | Merged | 22275 | 22301 |
| IMG-12 | `POST /incidents/{incident_id}/jobs` | Merged | 28110 | 28126 |
| IMG-13 | `GET /incidents/{incident_id}/jobs` | Merged | 27964 | – |
| IMG-14 | `GET /incidents/{incident_id}/jobs/{job_id}` | Merged | 28191 | – |
| IMG-15 | `POST /incidents/{incident_id}/jobs/{job_id}/retry` | Merged | 28254 | 28280 |
| IMG-16 | `GET /ai-models` | Merged | 17810 | – |
| IMG-17 | `POST /admin/ai-models` | Merged | 16707 | – |
| IMG-18 | `PATCH /admin/ai-models/{model_id}` | Merged | 16758 | – |
| IMG-19 | `POST /admin/ai-models/{model_id}/activate` | Merged | 16821 | – |
| IMG-20 | `GET /incidents/{incident_id}/capture-sessions/{session_id}/upload-intents/{intent_id}` | Merged #43 42be92c:5939 | 22457 | – |
| IMG-21 | `POST /incidents/{incident_id}/import-upload-intents` | Merged #43 42be92c:6206 | 25319 | 25335 |
| IMG-22 | `POST /incidents/{incident_id}/import-upload-intents/{intent_id}/complete` | Merged #43 42be92c:6330 | 25463 | 25489 |
| IMG-23 | `GET /incidents/{incident_id}/import-upload-intents/{intent_id}` | Merged #43 42be92c:6277 | 25400 | – |
| IMG-24 | `GET /incidents/{incident_id}/layers` | Merged | 28335 | – |
| CIT-01 | `POST /citizen/auth/otp/request` | Merged | 18374 | – |
| CIT-02 | `POST /citizen/auth/otp/verify` | Merged 6287c1a | 18425 | – |
| CIT-03 | `POST /citizen/auth/logout` | Merged | 18343 | – |
| CIT-04 | `GET /citizen/me` | Merged | 18476 | – |
| CIT-05 | `PATCH /citizen/me` | Merged | 18505 | – |
| CIT-06 | `POST /citizen/media/upload-intents` | Merged | 18556 | 18562 |
| CIT-07 | `POST /citizen/media/upload-intents/{intent_id}/complete` | Merged | 18680 | 18696 |
| CIT-08 | `POST /citizen/requests` | Merged | 18856 | 18862 |
| CIT-09 | `GET /citizen/requests` | Merged | 18761 | – |
| CIT-10 | `GET /citizen/requests/{request_id}` | Merged | 18927 | – |
| CIT-11 | `POST /media/upload-intents` | Merged #43 42be92c:8563 | 33532 | 33538 |
| CIT-12 | `POST /media/upload-intents/{intent_id}/complete` | Merged #43 42be92c:8667 | 33656 | 33672 |
| CIT-13 | `GET /media/{media_id}/download-url` | Merged | 33737 | – |
| CIT-14 | `GET /incidents/{incident_id}/citizen-requests` | Merged | 23611 | – |
| CIT-15 | `GET /incidents/{incident_id}/citizen-requests/{request_id}` | Merged | 23764 | – |
| CIT-16 | `POST /incidents/{incident_id}/citizen-requests/{request_id}/verify` | Merged 6287c1a | 23973 | – |
| CIT-17 | `POST /incidents/{incident_id}/citizen-requests/{request_id}/reject` | Merged | 23900 | – |
| CIT-18 | `POST /incidents/{incident_id}/citizen-requests/{request_id}/duplicate` | Merged | 23827 | – |
| CIT-19 | `GET /admin/citizen-requests/unmatched` | Merged 6287c1a | 17072 | – |
| CIT-20 | `POST /admin/citizen-requests/{request_id}/triage` | Merged 6287c1a | 17170 | – |
| CIT-21 | `GET /admin/citizens/{citizen_id}/requests` | Merged 6287c1a | 17311 | – |
| CIT-22 | `POST /admin/citizens/{citizen_id}/block` | Merged 6287c1a | 17248 | – |
| CIT-23 | `POST /admin/citizens/{citizen_id}/unblock` | Merged 6287c1a | 17394 | – |
| CIT-24 | `GET /citizen/media/upload-intents/{intent_id}` | Merged | 18627 | – |
| CIT-25 | `GET /media/upload-intents/{intent_id}` | Merged #43 42be92c:8624 | 33603 | – |
| BLD-01 | `GET /incidents/{incident_id}/buildings` | Merged | 20876 | – |
| BLD-02 | `POST /incidents/{incident_id}/buildings` | Merged | 21069 | – |
| BLD-03 | `POST /incidents/{incident_id}/buildings/import` | Merged | 21132 | 21148 |
| BLD-04 | `GET /incidents/{incident_id}/buildings/{building_id}` | Merged | 21213 | – |
| BLD-05 | `PATCH /incidents/{incident_id}/buildings/{building_id}` | Merged | 21274 | – |
| BLD-06 | `GET /incidents/{incident_id}/buildings/{building_id}/imagery` | Merged | 21778 | – |
| BLD-07 | `GET /incidents/{incident_id}/buildings/{building_id}/assessments` | Merged | 21347 | – |
| BLD-08 | `POST /incidents/{incident_id}/buildings/{building_id}/assessments/{assessment_id}/review` | Merged | 21531 | – |
| BLD-09 | `POST /incidents/{incident_id}/buildings/{building_id}/assessments/propose` | Merged 6287c1a | 21440 | 21466 |
| BLD-10 | `GET /incidents/{incident_id}/buildings/{building_id}/cost-estimates` | Merged | 21614 | – |
| BLD-11 | `POST /incidents/{incident_id}/buildings/{building_id}/cost-estimates` | Merged | 21705 | – |
| BLD-12 | `GET /incidents/{incident_id}/damage-summary` | Merged | 24069 | – |
| BLD-13 | `GET /cost-profiles` | Merged | 18980 | – |
| BLD-14 | `GET /cost-profiles/{profile_id}` | Merged | 19138 | – |
| BLD-15 | `POST /cost-profiles` | Merged | 19087 | – |
| BLD-16 | `PATCH /cost-profiles/{profile_id}` | Merged | 19189 | – |
| RD-01 | `GET /incidents/{incident_id}/roads` | Merged | 30656 | – |
| RD-02 | `GET /incidents/{incident_id}/roads/{segment_id}` | Merged | 30927 | – |
| RD-03 | `GET /incidents/{incident_id}/roads/{segment_id}/observations` | Merged | 30991 | – |
| RD-04 | `POST /incidents/{incident_id}/roads/{segment_id}/observations` | Merged 6287c1a | 31083 | 31110 |
| RD-05 | `POST /incidents/{incident_id}/roads/import` | Merged | 30846 | 30862 |
| CS-01 | `GET /incidents/{incident_id}/detections` | Merged | 24143 | – |
| CS-02 | `GET /incidents/{incident_id}/detections/{detection_id}` | Merged | 24358 | – |
| CS-03 | `POST /incidents/{incident_id}/detections/{detection_id}/review` | Merged 6287c1a | 24422 | – |
| CS-04 | `GET /incidents/{incident_id}/tracks` | Merged | 31949 | – |
| CS-05 | `GET /incidents/{incident_id}/tracks/{track_id}` | Merged | 32098 | – |
| CS-06 | `POST /incidents/{incident_id}/tracks/{track_id}/convert-to-case` | Merged | 32161 | – |
| CS-07 | `GET /incidents/{incident_id}/cases` | Merged | 22631 | – |
| CS-08 | `GET /me/cases` | Merged | 32704 | – |
| CS-09 | `POST /incidents/{incident_id}/cases` | Merged | 22834 | 22850 |
| CS-10 | `GET /incidents/{incident_id}/cases/{case_id}` | Merged | 22915 | – |
| CS-11 | `PATCH /incidents/{incident_id}/cases/{case_id}` | Merged | 22976 | 23002 |
| CS-12 | `POST /incidents/{incident_id}/cases/{case_id}/verify` | Merged | 23538 | – |
| CS-13 | `POST /incidents/{incident_id}/cases/{case_id}/assign` | Merged | 23067 | – |
| CS-14 | `POST /incidents/{incident_id}/cases/{case_id}/triage` | Merged | 23447 | 23473 |
| CS-15 | `POST /incidents/{incident_id}/cases/{case_id}/status` | Merged | 23356 | 23382 |
| CS-16 | `GET /incidents/{incident_id}/cases/{case_id}/events` | Merged | 23140 | – |
| CS-17 | `POST /incidents/{incident_id}/cases/{case_id}/events` | Merged | 23254 | 23280 |
| CS-18 | `GET /facilities` | Merged | 19252 | – |
| CS-19 | `POST /facilities` | Merged | 19380 | – |
| CS-20 | `PATCH /facilities/{facility_id}` | Merged | 19431 | – |
| HZ-01 | `GET /incidents/{incident_id}/hazards` | Merged | 24711 | – |
| HZ-02 | `POST /incidents/{incident_id}/hazards` | Merged 6287c1a | 24895 | 24911 |
| HZ-03 | `GET /incidents/{incident_id}/hazards/{hazard_id}` | Merged | 24976 | – |
| HZ-04 | `POST /incidents/{incident_id}/hazards/{hazard_id}/status` | Merged | 25039 | – |
| HZ-05 | `GET /incidents/{incident_id}/infrastructure-assets` | Merged | 25554 | – |
| HZ-06 | `POST /incidents/{incident_id}/infrastructure-assets` | Merged | 25700 | – |
| HZ-07 | `PATCH /incidents/{incident_id}/infrastructure-assets/{asset_id}` | Merged | 25763 | – |
| HZ-08 | `POST /incidents/{incident_id}/infrastructure-assets/{asset_id}/power-state` | Merged | 25836 | – |
| HZ-09 | `POST /integrations/utility/power-states` | Merged 6287c1a | 32552 | – |
| HZ-17 | `GET /alerts/active` | Merged | 17926 | – |
| HZ-10 | `GET /incidents/{incident_id}/alerts` | Merged | 20104 | – |
| HZ-11 | `GET /incidents/{incident_id}/alerts/{alert_id}` | Merged | 20242 | – |
| HZ-12 | `POST /incidents/{incident_id}/alerts/{alert_id}/acknowledge` | Merged | 20305 | – |
| HZ-13 | `POST /incidents/{incident_id}/alerts/{alert_id}/resolve` | Merged | 20368 | – |
| HZ-14 | `GET /hazard-rules` | Merged | 19494 | – |
| HZ-15 | `POST /admin/hazard-rules` | Merged | 17457 | – |
| HZ-16 | `PATCH /admin/hazard-rules/{rule_id}` | Merged | 17508 | – |
| RT-01 | `POST /incidents/{incident_id}/routes/plan` | Merged | 31374 | – |
| RT-02 | `POST /incidents/{incident_id}/routes` | Merged | 31311 | – |
| RT-03 | `GET /incidents/{incident_id}/routes` | Merged | 31175 | – |
| RT-04 | `GET /incidents/{incident_id}/routes/{route_id}` | Merged | 31437 | – |
| RT-05 | `GET /me/missions/{mission_id}/route` | Merged | 33304 | – |
| RP-01 | `GET /incidents/{incident_id}/reports` | Merged | 29732 | – |
| RP-02 | `POST /incidents/{incident_id}/reports` | Merged | 29858 | – |
| RP-03 | `GET /incidents/{incident_id}/reports/{report_id}` | Merged | 29921 | – |
| RP-04 | `PATCH /incidents/{incident_id}/reports/{report_id}` | Merged 6287c1a | 29982 | – |
| RP-05 | `POST /incidents/{incident_id}/reports/{report_id}/submit` | Merged 6287c1a | 30576 | – |
| RP-06 | `POST /incidents/{incident_id}/reports/{report_id}/return` | Merged | 30396 | – |
| RP-07 | `POST /incidents/{incident_id}/reports/{report_id}/approve` | Merged | 30072 | – |
| RP-08 | `POST /incidents/{incident_id}/reports/{report_id}/publish` | Merged | 30316 | – |
| RP-09 | `POST /incidents/{incident_id}/reports/{report_id}/shares` | Merged | 30486 | – |
| RP-10 | `POST /incidents/{incident_id}/reports/{report_id}/export-pdf` | Merged 6287c1a | 30162 | 30188 |
| RP-11 | `GET /incidents/{incident_id}/reports/{report_id}/pdf` | Merged | 30253 | – |
| RP-12 | `POST /incidents/{incident_id}/similar-incidents` | Merged | 31500 | – |
| RP-13 | `GET /incidents/{incident_id}/exports/geojson` | Merged | 24619 | – |
| RP-14 | `GET /reports/shared` | Merged | 33790 | – |
| EV-01 | `GET /incidents/{incident_id}/events` | Merged #33 cc9a864:740 | 24496 | – |
| ID-A | `GET /agencies/{agency_id}` | Merged #34 76edc34:1767 | 17696 | – |
| ID-B | `POST /users/{user_id}/invitation` | Merged #34 76edc34:2552 | 34819 | – |
| ACC-01 | `GET /incidents/{incident_id}/assignment-candidates` | Merged f92dee4 | 20441 | – |
| ACC-02 | `GET /incidents/{incident_id}/assignments` | Merged f92dee4 | 20600 | – |
| ACC-03 | `POST /incidents/{incident_id}/assignments` | Merged f92dee4 | 20704 | 20720 |
| ACC-04 | `POST /incidents/{incident_id}/assignments/{assignment_id}/revoke` | Merged f92dee4 | 20785 | 20811 |
| ACC-05 | `GET /me/invitations` | Merged f92dee4 | 32955 | – |
| ACC-06 | `POST /me/invitations/{invitation_id}/response` | Merged f92dee4 | 33028 | 33044 |
| ING-01 | `GET /incidents/{incident_id}/ingest-batches` | Merged 06ed93e | 25909 | – |
| ING-02 | `POST /incidents/{incident_id}/ingest-batches` | Merged 06ed93e | 26017 | 26033 |
| ING-03 | `GET /incidents/{incident_id}/ingest-batches/{batch_id}` | Merged 06ed93e | 26098 | – |
| ING-04 | `PATCH /incidents/{incident_id}/ingest-batches/{batch_id}` | Merged 06ed93e | 26159 | 26185 |
| ING-05 | `POST /incidents/{incident_id}/ingest-batches/{batch_id}/analyze` | Merged 06ed93e | 26250 | 26276 |
| ING-06 | `GET /incidents/{incident_id}/ingest-batches/{batch_id}/artifacts` | Merged 06ed93e | 26341 | – |
| ING-07 | `POST /incidents/{incident_id}/ingest-batches/{batch_id}/cancel` | Merged 06ed93e | 26457 | 26483 |
| ING-08 | `GET /incidents/{incident_id}/ingest-batches/{batch_id}/files` | Merged 06ed93e | 26548 | – |
| ING-09 | `POST /incidents/{incident_id}/ingest-batches/{batch_id}/files` | Merged 06ed93e | 26700 | 26726 |
| ING-10 | `PATCH /incidents/{incident_id}/ingest-batches/{batch_id}/files/{file_id}` | Merged 06ed93e | 26791 | 26827 |
| ING-11 | `POST /incidents/{incident_id}/ingest-batches/{batch_id}/files/{file_id}/complete` | Merged 06ed93e | 26892 | 26928 |
| ING-12 | `GET /incidents/{incident_id}/ingest-batches/{batch_id}/files/{file_id}/parts` | Merged 06ed93e | 27066 | – |
| ING-13 | `POST /incidents/{incident_id}/ingest-batches/{batch_id}/files/{file_id}/sign` | Merged 06ed93e | 27139 | 27175 |
| ING-14 | `POST /incidents/{incident_id}/ingest-batches/{batch_id}/preflight` | Merged 06ed93e | 27240 | 27266 |
| ING-15 | `POST /incidents/{incident_id}/ingest-batches/{batch_id}/proposals/{proposal_id}/review` | Merged 06ed93e | 27464 | 27500 |
| ING-16 | `POST /incidents/{incident_id}/ingest-batches/{batch_id}/resume` | Merged 06ed93e | 27565 | 27591 |
| ING-17 | `GET /incidents/{incident_id}/ingest-batches/{batch_id}/steps` | Merged 06ed93e | 27656 | – |
| ING-18 | `POST /incidents/{incident_id}/ingest-batches/{batch_id}/steps/{step_id}/retry` | Merged 06ed93e | 27800 | 27836 |
| ING-19 | `GET /incidents/{incident_id}/ingest-batches/{batch_id}/proposals` | Merged 1eea67e | 27331 | – |
| ING-20 | `GET /incidents/{incident_id}/ingest-batches/{batch_id}/files/{file_id}/download` | Merged 9f44014 | 26993 | – |
