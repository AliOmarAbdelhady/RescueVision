# Backend API endpoint catalogue

## Purpose and conventions

This document defines the full REST and live-update API surface of the RescueVision backend (`rescuevision_api`). It maps every use case (`UC-01` to `UC-20`), functional requirement, screen, and state transition onto the ten domain packages fixed by `.importlinter`, plus the cross-cutting `events` package.

### Fixed conventions

- **Base paths and roles:** All endpoints live under `/api/v1`. Incident-scoped resources nest under `/api/v1/incidents/{incident_id}/...`. Citizen channel endpoints live under `/api/v1/citizen/...` and run on the `rescuevision_citizen` database role; staff endpoints run on `rescuevision_app`; background workers run on `rescuevision_worker`. Platform administration lives under `/api/v1/admin/...`. Non-domain operational probes (`/healthz`, `/readyz`, and private-network `/metrics`) sit outside `/api/v1`.
- **Verbs, pagination and viewports:** State transitions use `POST` to an action sub-resource (for example `POST .../alerts/{alert_id}/acknowledge`). Field edits use `PATCH`. `PUT` is never used. List endpoints use `GET` with opaque cursor pagination (`?cursor=&limit=`, default `25`, max `100`) and an allowlisted filter set. Map layer reads accept `?bbox=minLon,minLat,maxLon,maxLat` with a bounded area. All request bodies use `extra="forbid"`, bounded strings/numbers/arrays, and WGS 84 (`EPSG:4326`) coordinates.
- **Status codes (B13):** `200` OK, `201` created, `202` queued (always returns a job `status_url`), `401` unauthenticated/expired session, `403` forbidden, `404` not found (also returned when the caller may not know an object exists), `409` conflict (state violation, duplicate, or `Idempotency-Key` body mismatch), `413` payload too large, `422` validation error, `429` rate-limited (with `Retry-After`), `503` saturated or dependency unavailable. All error bodies use RFC 9457 `application/problem+json` with stable `code`, translatable `message_key`, and `correlation_id`.
- **Authorization (B4, B8):** Guards use the 27 seeded permissions as `require("code")`, plus object-level checks (active incident membership, own mission, own agency, authoring agency, state precondition) backed by transaction-local PostgreSQL RLS (`app.set_session_user` / `app.set_session_citizen`). Missing permissions are marked `MISSING PERMISSION` with an owner decision ID.
- **Idempotency (B5):** Endpoints marked `Yes` require an `Idempotency-Key` header (1–128 chars) bound to `(actor, operation, canonical_body_hash)` and stored atomically with the business write; reusing a key with a different body returns `409`.
- **Live events (C2, B12):** The canonical event names emitted into the per-incident event log inside the business transaction are `incident.updated`, `participation.changed`, `incident.assignment.changed`, `zone.changed`, `mission.created`, `mission.updated`, `assignment.created`, `assignment.responded`, `position.updated`, `sos.raised`, `sos.acknowledged`, `sos.resolved`, `case.created`, `case.updated`, `case.closed`, `track.stationary`, `detection.reviewed`, `assessment.created`, `assessment.reviewed`, `cost.estimated`, `job.progress`, `job.finished`, `layer.available`, `hazard.reported`, `hazard.updated`, `asset.updated`, `alert.raised`, `alert.acknowledged`, `alert.resolved`, `road.condition_changed`, `roads.closed`, `roads.reopened`, `route.planned`, `route.invalidated`, `citizen_request.received`, `citizen_request.updated`, `report.updated`, `ingest.batch.changed`, `ingest.step.changed`, `ingest.artifact.ready`, `ingest.proposal.changed`, and `resync.required`.
- **19 December 2026 update:** The 20 owner decisions approved on 19 December 2026 (`OD-01`–`07`, `09`–`12`, `25`, `26`, `30`, `31`, `33`, `35`–`37`, `43`) are implemented and live; the six incident roster and invitation routes (Contract 1) are live; and the eighteen bulk ingest routes (Contract 3, [ingest plan](../ingest-plan/06-api-and-events.md)) are published in `contracts/openapi.json`.
- **Rate-limit buckets (B6):** `auth_login`, `otp_send`, `otp_verify`, `read`, `write`, `sos` (reserved capacity, `< 1 s` durable accept), `position`, `upload`, `heavy_job` (1 concurrent heavy AI job server-wide), `sse`, `citizen_write`, `admin`, `utility_feed` (per operator key and IP).

### Legend

- **ID:** Stable endpoint identifier (`ID`, `INC`, `IMG`, `CIT`, `BLD`, `RD`, `CS`, `HZ`, `RT`, `RP`, `EV`).
- **Idem.:** Whether `Idempotency-Key` header is required (`Yes` or `No`).
- **Events / Job:** Incident event(s) appended in the transaction and background job(s) queued (`—` if none).
- **Blocked by:** Owner decision (`OD-01`–`OD-37`) and/or schema migration (`MIG-01`–`MIG-18`) required before implementation (`—` if none). Common errors `401`, `429`, `503` apply globally; the status column highlights primary success and endpoint-specific errors.

---

## 1. Identity (`identity`)

Owns `agencies`, `roles`, `permissions`, `role_permissions`, `users`, `user_sessions`, `user_devices`, `teams`, `team_members`, `vehicles`, and read-only access to `audit_log`, plus planned staff auth/MFA/lockout/token tables (`MIG-04`) and `view_presets` (`MIG-12`). Serves `UC-16`, `UC-18`, and authentication, session, MFA, device-token, and dashboard-preset support across `UC-01`–`UC-20` (`FR-AC-01`, `FR-AC-02`, `FR-AC-07`, `FR-AC-08`, `IR-SW-05`, `NFR-SC-01`–`06`, `DEC-12`).

| ID | Method and path | Purpose | Guard (permission + object checks) | Serves (UC / FR) | Request body or query (key fields with bounds) | Success and error codes | Idem. | Events | Job | Bucket | Blocked by |
|---|---|---|---|---|---|---|---|---|---|---|---|
| ID-01 | `POST /api/v1/auth/login` | Sign in staff with email and password; issue session or MFA challenge | Public; active non-deleted user, not locked out | UC-01..20, FR-AC-01, NFR-SC-01/03 | `email` (<=254), `password` (1..128), `client_type` (`WEB\|MOBILE`), `device_info` (<=200) | 200, 401, 403, 422, 429 | No | — | — | `auth_login` | MIG-04 |
| ID-02 | `POST /api/v1/auth/mfa/verify` | Complete TOTP or recovery-code MFA challenge (`user_action_tokens` purpose `MFA_CHALLENGE`) and issue session | Public with valid short-lived `MFA_CHALLENGE` token | UC-16, UC-18, UC-20, NFR-SC-03 | `challenge_token` (1..128), `code` (6..16), `kind` (`TOTP\|RECOVERY`) | 200, 401, 403, 422, 429 | No | — | — | `auth_login` | MIG-04 |
| ID-03 | `POST /api/v1/auth/refresh` | Rotate opaque mobile refresh token (web 30-min idle window slides on every authenticated request inside session resolution) | Valid unrevoked refresh token; active user | FR-AC-01, NFR-SC-01/04 | `refresh_token` (1..128) | 200, 401, 403, 422, 429 | No | — | — | `auth_login` | MIG-04 |
| ID-04 | `POST /api/v1/auth/logout` | Revoke current session (or all own sessions) and clear web cookie | Authenticated staff; own session | FR-AC-01, NFR-SC-04 | `all_sessions` (bool, default false) | 204, 401, 403, 422 | No | — | — | `write` | — |
| ID-05 | `POST /api/v1/auth/invitations/accept` | Activate `INVITED` staff account with invite token and password | Public with valid unconsumed invite token | UC-16, UC-18, FR-AC-02 | `token` (1..128), `password` (12..128) | 204, 401, 422, 429 | No | — | — | `auth_login` | MIG-04 |
| ID-06 | `POST /api/v1/auth/password-reset/request` | Request a password-reset token for an active staff account | Public, empty 202 response regardless of account existence | FR-AC-01, NFR-SC-01 | `email` (<=254) | 202, 422, 429 | No | — | send_email | `reset_request` | MIG-04 |
| ID-07 | `POST /api/v1/auth/password-reset/confirm` | Consume reset token, update password hash, revoke all sessions | Public with valid unconsumed reset token | FR-AC-01, NFR-SC-01 | `token` (1..128), `new_password` (12..128) | 204, 401, 422, 429 | No | — | — | `auth_login` | MIG-04 |
| ID-08 | `GET /api/v1/me` | Return current user profile, agency, role, permissions, MFA state | Authenticated staff | UC-01..20, FR-AC-01/02 | — | 200, 401 | No | — | — | `read` | — |
| ID-09 | `PATCH /api/v1/me` | Update own `full_name`, `phone`, or change password | Authenticated staff; own row (column-guarded) | FR-AC-01, NFR-SC-01 | `full_name` (1..120), `phone` (<=32), `current_password`, `new_password` (12..128) | 200, 401, 403, 422 | No | — | — | `write` | — |
| ID-10 | `POST /api/v1/me/mfa/enroll` | Generate encrypted TOTP secret and provisioning URI | Authenticated staff; MFA not yet active | NFR-SC-03 | — | 200, 401, 409 | No | — | — | `write` | MIG-04 |
| ID-11 | `POST /api/v1/me/mfa/confirm` | Verify initial TOTP code, enable MFA, return recovery codes once | Authenticated staff; pending MFA secret | NFR-SC-03 | `code` (6 digits) | 200, 401, 409, 422 | No | — | — | `write` | MIG-04 |
| ID-12 | `POST /api/v1/me/devices` | Register or refresh push token (`IOS`, `ANDROID`, `WEB`) | Authenticated staff; own user | UC-09, UC-11, UC-13, IR-SW-05 | `platform` (enum), `push_token` (1..512) | 201, 200, 401, 409, 422 | Yes | — | — | `write` | MIG-03 |
| ID-13 | `DELETE /api/v1/me/devices/{device_id}` | Unregister a push-notification device | Authenticated staff; own device | UC-09, IR-SW-05 | Path: `device_id` (UUID) | 200, 401, 404 | No | — | — | `write` | — |
| ID-14 | `GET /api/v1/view-presets/current` | Fetch role/agency dashboard view preset (widgets, accent, layers) | Authenticated staff | UC-12, FR-MR-04, DEC-12 | — | 200, 401, 404 | No | — | — | `read` | MIG-12 |
| ID-15 | `GET /api/v1/roles` | List all system roles, their granted permissions, and permission catalogue | Authenticated staff | UC-16, UC-18, FR-AC-02 | — | 200, 401 | No | — | — | `read` | — |
| ID-16 | `GET /api/v1/agencies` | List agencies for invitation and admin selection | Authenticated staff | UC-01, UC-08, UC-18, FR-AC-04 | `?cursor=&limit=&agency_type=&is_active=&sort=` | 200, 401, 422 | No | — | — | `read` | — |
| ID-16a | `GET /api/v1/agencies/{agency_id}` | Read an agency including its jurisdiction | Authenticated staff | UC-18 | Agency UUID | 200, 401, 404, 422 | No | — | — | `read` | — |
| ID-17 | `POST /api/v1/admin/agencies` | Create an agency (`GOVERNMENT`, `POLICE`, `EMS`, `FIRE`) | `require("agency.manage")`; Platform Admin | UC-18, FR-AC-02 | `name` (1..120), `agency_type` (enum), `parent_agency_id?`, `jurisdiction?` (MultiPolygon), `phone?` (<=32) | 201, 401, 403, 409, 422 | No | — | — | `admin` | — |
| ID-18 | `PATCH /api/v1/agencies/{agency_id}` | Edit agency metadata, jurisdiction, or `is_active` | `require("agency.manage")` OR (`require("user.manage")` + own agency; `agency_type` and `is_active` Platform Admin only) | UC-18, FR-AC-02 | `agency_type?`, `name?` (1..120), `parent_agency_id?`, `jurisdiction?`, `phone?`, `is_active?` | 200, 401, 403, 404, 409, 422 | No | — | — | `admin` | MIG-20 |
| ID-19 | `GET /api/v1/users` | List visible users (own + partner agencies, or all for Platform Admin) | Authenticated staff; RLS partner-agency scope | UC-11, UC-16, UC-18 | `?cursor=&limit=&agency_id=&role_code=&status=&on_team=&sort=` (`on_team`: true only users on an active team, false only users on none, by the memberships the caller may see) | 200, 401, 422 | No | — | — | `read` | — |
| ID-20 | `GET /api/v1/users/{user_id}` | Get profile of one visible staff user | Authenticated staff; self, partner agency, or Platform Admin | UC-16, UC-18 | Path: `user_id` (UUID) | 200, 401, 404 | No | — | — | `read` | — |
| ID-21 | `POST /api/v1/users` | Invite a new staff user (`status = INVITED`) and send invite token | `require("user.manage")`; own agency (non-Platform-Admin role) or Platform Admin | UC-16, UC-18, FR-AC-02 | `full_name` (1..120), `email` (<=254), `role_code`, `agency_id?`, `phone?`, `job_title?`, `badge_number?` | 201, 401, 403, 409, 422 | No | — | send_email | `admin` | MIG-04 |
| ID-21a | `POST /api/v1/users/{user_id}/invitation` | Replace the unused invitation and queue delivery | `user.manage` for an INVITED user in scope | UC-16, UC-18 | User UUID | 200, 401, 403, 404, 409, 422 | No | — | send_email | `admin` | MIG-04 |
| ID-22 | `PATCH /api/v1/users/{user_id}` | Edit a staff user's agency role or profile metadata | `require("user.manage")`; own agency (no `PLATFORM_ADMIN` escalation) or Platform Admin | UC-16, UC-18, FR-AC-02 | `full_name?`, `phone?`, `role_code?`, `job_title?`, `badge_number?` | 200, 401, 403, 404, 409, 422 | No | — | — | `admin` | — |
| ID-23 | `POST /api/v1/users/{user_id}/suspend` | Suspend a user (`INVITED\|ACTIVE -> SUSPENDED`) and revoke all sessions | `require("user.manage")`; own agency or Platform Admin; cannot self-suspend | UC-16, UC-18, NFR-SC-02 | — | 200, 401, 403, 404, 409, 422 | No | — | — | `admin` | MIG-20 |
| ID-24 | `POST /api/v1/users/{user_id}/reactivate` | Reactivate a suspended user (`SUSPENDED -> ACTIVE or INVITED`) | `require("user.manage")`; own agency or Platform Admin; `status == SUSPENDED` | UC-16, UC-18 | — | 200, 401, 403, 404, 409 | No | — | send_email if invited | `admin` | MIG-20 |
| ID-25 | `GET /api/v1/teams` | List visible teams (own + partner agencies, or all for Platform Admin) | Authenticated staff; RLS partner-agency scope | UC-11, UC-16 | `?cursor=&limit=&agency_id=&team_type=&status=` | 200, 401, 422 | No | — | — | `read` | — |
| ID-26 | `POST /api/v1/teams` | Create an operational team in caller's agency | `require("team.manage")`; own agency | UC-16, FR-AC-07 | `name` (1..120), `team_type` (enum), `home_base?` (Point) | 201, 401, 403, 409, 422 | No | — | — | `admin` | OD-10 |
| ID-27 | `PATCH /api/v1/teams/{team_id}` | Edit team name, type, home base, or duty status | `require("team.manage")`; own agency | UC-16 | `name?` (1..120), `team_type?`, `home_base?`, `status?` (`AVAILABLE\|DEPLOYED\|OFF_DUTY`) | 200, 401, 403, 404, 409, 422 | No | — | — | `admin` | OD-10 |
| ID-28 | `GET /api/v1/teams/{team_id}/members` | List members of a visible team, each with the member's `full_name` and `role_code` from one joined query (null when the caller may not see that user; ID-29 to ID-31 answer the same shape) | Authenticated staff; visible team | UC-11, UC-16, FR-AC-07 | `?cursor=&limit=&active_only=` (bool, default true) | 200, 401, 404, 422 | No | — | — | `read` | — |
| ID-29 | `POST /api/v1/teams/{team_id}/members` | Add a responder to a team (enforces single active team per responder) | `require("team.manage")`; team and user in own agency; user has no active team | UC-16, FR-AC-07 | `user_id` (UUID), `is_leader` (bool, default false) | 201, 401, 403, 404, 409, 422 | No | — | — | `admin` | OD-10 |
| ID-30 | `PATCH /api/v1/teams/{team_id}/members/{user_id}` | Toggle `is_leader` on an active team member | `require("team.manage")`; own agency; active membership | UC-16 | `is_leader` (bool) | 200, 401, 403, 404, 409, 422 | No | — | — | `admin` | OD-10 |
| ID-31 | `POST /api/v1/teams/{team_id}/members/{user_id}/remove` | Mark an active team member as left (`left_at = now()`) | `require("team.manage")`; own agency; `left_at IS NULL` | UC-16, FR-AC-07 | — | 200, 401, 403, 404, 409 | No | — | — | `admin` | OD-10 |
| ID-32 | `GET /api/v1/vehicles` | List visible vehicles with water-fording limits | Authenticated staff; RLS partner-agency scope | UC-04, UC-11, UC-16, FR-AC-08 | `?cursor=&limit=&agency_id=&team_id=&vehicle_type=&status=` | 200, 401, 422 | No | — | — | `read` | — |
| ID-33 | `POST /api/v1/vehicles` | Register a vehicle with unique call sign and `max_water_depth_cm` | `require("team.manage")`; own agency | UC-16, FR-AC-08 | `call_sign` (1..40), `vehicle_type` (enum), `team_id?`, `plate_number?` (<=32), `max_water_depth_cm?` (0..500) | 201, 401, 403, 409, 422 | No | — | — | `admin` | OD-10 |
| ID-34 | `PATCH /api/v1/vehicles/{vehicle_id}` | Edit vehicle attributes, team link, or availability status | `require("team.manage")`; own agency | UC-16, FR-AC-08 | `call_sign?`, `vehicle_type?`, `team_id?`, `plate_number?`, `max_water_depth_cm?` (0..500), `status?` | 200, 401, 403, 404, 409, 422 | No | — | — | `admin` | OD-10 |
| ID-35 | `GET /api/v1/admin/audit-log` | Query immutable accountability trail across audited tables | `require("agency.manage")`; Platform Admin | NFR-SC-05, NFR-SC-06 | `?cursor=&limit=&entity_table=&entity_id=&actor_user_id=&action=&since=&until=` | 200, 401, 403, 422 | No | — | — | `admin` | — |

### Teams and vehicles (step 3.2)

Team, member and vehicle lists use signed cursors scoped to the caller, filters and path. Staff can see partners through RLS. Only an agency manager with `team.manage` can write within their own agency. A platform administrator receives 403 on these writes until OD-10 is decided. A team may include only active field responders of its agency. Concurrent attempts to add the same person serialize on their user row. A 409 `already_on_team` includes the visible team's name in the percent-encoded `Current-Team` response header. Removal records `left_at`. Use `active_only=false` to read former members.

A team home base takes `lat` and `lon` in WGS 84. A vehicle may have no team or one in the same agency. Depth is an integer from zero through 500 cm or null for unknown. A zero value is preserved.

### Staff administration (step 3.1)

The user list and detail responses expose e-mail, phone and `last_login_at` only to the person, their agency manager or a platform admin. Other readers see nulls and `contact_hidden=true`. An agency manager may change their agency’s name, phone, parent and jurisdiction. Only a platform admin may change its type or active flag.

Suspension takes no reason field because the database has no place to store one. A user cannot suspend themselves or change their own role. A resend replaces the unused invitation and reports whether delivery was queued. Audit dates use an inclusive `since` and exclusive `until`, both with time zones.

### State rules

- **`user_status` (`INVITED`, `ACTIVE`, `SUSPENDED`):**
  - `[*]` -> `INVITED` on `ID-21` (invite).
  - `INVITED` -> `ACTIVE` on `ID-05` (invite acceptance); `INVITED` -> `SUSPENDED` on `ID-23`.
  - `ACTIVE` -> `SUSPENDED` on `ID-23` (revokes sessions and unused tokens in the same transaction). ID-24 restores ACTIVE for a user with a password and otherwise returns the user to INVITED with a fresh invitation.
  - **Rejected with `409`:** Accepting an invite for a non-`INVITED` user; suspending an already `SUSPENDED` user or self; reactivating a non-`SUSPENDED` user.
- **`team_status` (`AVAILABLE`, `DEPLOYED`, `OFF_DUTY`) and `vehicle_status` (`AVAILABLE`, `IN_USE`, `OUT_OF_SERVICE`):**
  - Any state may transition to any other state via `ID-27` / `ID-34` (or automatically to `DEPLOYED`/`IN_USE` on mission start).
  - **Rejected with `409`:** Adding a user who already has an active `team_members` row (`left_at IS NULL`) returns `409` naming the existing team (`FR-AC-07`); removing an already-left member returns `409`.
- **Sessions and audit log:**
  - `user_sessions` are single-use rotated on `ID-03` (`revoked_at` set) and revoked on `ID-04`, `ID-07`, `ID-23`; reuse of a revoked refresh token revokes the token family and returns `401`. Web sessions slide their 30-minute `idle_expires_at` window on every authenticated request inside session resolution (`NFR-SC-04`). MFA login challenges use `platform.user_action_tokens` with `purpose = 'MFA_CHALLENGE'`.
  - `audit_log` has no write, update, or delete endpoint (`NFR-SC-06`).

---

## 2. Incidents (`incidents`)

Owns `incidents`, `incident_agencies`, `zones`, `missions`, `mission_assignments`, `mission_status_history`, `responder_positions`, `responder_last_positions`, `sos_alerts`, and `notifications`. Serves `UC-01`, `UC-09`, `UC-11`, `UC-12`, and `UC-13` (`FR-AC-03`–`06`, `FR-AC-09`–`11`, `FR-MR-05`, `FR-FC-01`–`03`, `FR-FC-05`, `NFR-PF-02`, `NFR-DQ-03`).

| ID | Method and path | Purpose | Guard (permission + object checks) | Serves (UC / FR) | Request body or query (key fields with bounds) | Success and error codes | Idem. | Events | Job | Bucket | Blocked by |
|---|---|---|---|---|---|---|---|---|---|---|---|
| INC-01 | `GET /api/v1/incidents` | List incidents visible to caller (active, invited, historical) | `require("incident.view")`; RLS visible/led/invited | UC-01, UC-12, UC-15, FR-AC-05 | `?cursor=&limit=&status=&disaster_type=&is_historical=&participation_status=` | 200, 401, 403, 422 | No | — | — | `read` | — |
| INC-02 | `POST /api/v1/incidents` | Declare incident, set caller's agency `LEAD`/`ACTIVE`, init event cursor | `require("incident.create")`; own agency as lead; AoI overlap check unless `confirm_overlap=true` | UC-01, FR-AC-03 | `name` (1..160), `disaster_type` (enum), `severity` (1..5), `area` (MultiPolygon), `confirm_overlap` (bool, default false) | 201, 401, 403, 409, 422 | No | `incident.updated`, `participation.changed` | — | `write` | MIG-01, MIG-02 |
| INC-03 | `GET /api/v1/incidents/{incident_id}` | Get incident detail and agency participation list | `require("incident.view")`; visible, led, or invited agency | UC-01, UC-12, FR-AC-05 | Path: `incident_id` (UUID) | 200, 401, 403, 404 | No | — | — | `read` | — |
| INC-04 | `PATCH /api/v1/incidents/{incident_id}` | Edit incident name, severity, or AoI polygon | `require("incident.create")`; lead agency participating in incident; not `CLOSED` | UC-01, FR-AC-03 | `name?` (1..160), `severity?` (1..5), `area?` (MultiPolygon) | 200, 401, 403, 404, 409, 422 | No | `incident.updated` | — | `write` | OD-27, MIG-01 |
| INC-05 | `POST /api/v1/incidents/{incident_id}/status` | Transition incident to `CONTAINED` or `CLOSED` (sets `closed_at`) | `require("incident.create")`; lead agency participating in incident | UC-01, FR-AC-03 | `status` (`CONTAINED\|CLOSED`) | 200, 401, 403, 404, 409, 422 | No | `incident.updated` | — | `write` | OD-27, MIG-01 |
| INC-06 | `POST /api/v1/incidents/{incident_id}/agencies` | Invite a supporting agency to the incident | `require("incident.invite")`; lead agency participating in incident; not `CLOSED`; target != lead | UC-01, FR-AC-04 | `agency_id` (UUID) | 201, 401, 403, 404, 409, 422 | No | `participation.changed` | push_notify | `write` | OD-27, MIG-01, MIG-02 |
| INC-07 | `POST /api/v1/incidents/{incident_id}/invitations/respond` | Accept or decline an open invitation via `app.respond_to_invitation()` | `require("incident.invite")` for an invited agency commander | UC-01, FR-AC-05/10 | `accept` (bool) | 200, 401, 403, 404, 409, 422 | No | `participation.changed` | — | `write` | MIG-01 |
| INC-08 | `POST /api/v1/incidents/{incident_id}/agencies/{agency_id}/withdraw` | Withdraw an invitation or active support agency participation | `require("incident.invite")`; lead agency only, pending OD-11 | UC-01, FR-AC-05/10 | — | 200, 401, 403, 404, 409 | No | `participation.changed` | — | `write` | OD-11, MIG-01 |
| INC-09 | `GET /api/v1/incidents/{incident_id}/zones` | List operational zones (`SECTOR`, `STAGING_AREA`, `SAFE_ZONE`, `EVACUATION_POINT`, `NO_ENTRY`) | `require("incident.view")`; active incident member | UC-12, FR-MR-05 | `?bbox=&cursor=&limit=&zone_type=` | 200, 401, 403, 404, 422 | No | — | — | `read` | — |
| INC-10 | `POST /api/v1/incidents/{incident_id}/zones` | Draw a new zone inside an incident | `require("mission.create")`; active incident member | UC-12, FR-MR-05 | `name` (1..120), `zone_type` (enum), `geom` (Polygon/Point) | 201, 401, 403, 404, 422 | No | `zone.changed` | — | `write` | MIG-01 |
| INC-11 | `PATCH /api/v1/incidents/{incident_id}/zones/{zone_id}` | Edit a zone's name, type, or geometry | `require("mission.create")`; active incident member | UC-12, FR-MR-05 | `name?` (1..120), `zone_type?`, `geom?` | 200, 401, 403, 404, 422 | No | `zone.changed` | — | `write` | MIG-01 |
| INC-12 | `DELETE /api/v1/incidents/{incident_id}/zones/{zone_id}` | Delete an operational zone | `require("mission.create")`; active incident member | UC-12, FR-MR-05 | Path: `zone_id` (UUID) | 200, 401, 403, 404 | No | `zone.changed` | — | `write` | MIG-01 |
| INC-13 | `GET /api/v1/incidents/{incident_id}/missions` | List missions in an incident | `require("incident.view")`; active incident member | UC-04, UC-11, FR-AC-06 | `?cursor=&limit=&status=&agency_id=&mission_type=&priority=&assigned_to_me=` | 200, 401, 403, 404, 422 | No | — | — | `read` | — |
| INC-14 | `GET /api/v1/me/missions` | List active and recent missions assigned to signed-in responder | `require("incident.view")`; own active assignments (`my_mission_ids`) | UC-09, UC-11, FR-FC-01 | `?cursor=&limit=&status=&incident_id=` | 200, 401, 403, 422 | No | — | — | `read` | — |
| INC-15 | `POST /api/v1/incidents/{incident_id}/missions` | Create a mission (`status = PLANNED`) owned by caller's agency | `require("mission.create")`; participating agency member; own agency | UC-11, FR-AC-06 | `title` (1..160), `mission_type` (enum), `priority` (1..4, default 3), `target_zone_id?`, `target_geom?` | 201, 401, 403, 404, 422 | No | `mission.created` | — | `write` | OD-27, MIG-01 |
| INC-16 | `GET /api/v1/incidents/{incident_id}/missions/{mission_id}` | Get mission detail with assignments, linked cases summary, active route | `require("incident.view")`; active incident member | UC-09, UC-11, FR-FC-01 | `mission_id` (UUID), `?cursor=&limit=` for assignments | 200, 401, 403, 404, 422 | No | — | — | `read` | — |
| INC-17 | `PATCH /api/v1/incidents/{incident_id}/missions/{mission_id}` | Edit mission fields (`title`, `priority`, target zone/geom) | `require("mission.create")`; participating agency member; owning agency; not terminal | UC-11, FR-AC-06 | `title?` (1..160), `priority?` (1..4), `target_zone_id?`, `target_geom?` | 200, 401, 403, 404, 409, 422 | No | `mission.updated` | — | `write` | OD-27, MIG-01 |
| INC-18 | `POST /api/v1/incidents/{incident_id}/missions/{mission_id}/status` | Transition mission status (`IN_PROGRESS`, `COMPLETED`, `CANCELLED`; `IN_PROGRESS -> CANCELLED` requires reason) | `require("mission.update_status")` + assigned responder (`IN_PROGRESS\|COMPLETED` only) OR `require("mission.create")` + participating owning agency | UC-09, UC-11, FR-AC-09 | `status` (`IN_PROGRESS\|COMPLETED\|CANCELLED`), `note?` (3..500, required for `IN_PROGRESS -> CANCELLED`) | 200, 401, 403, 404, 409, 422 | Yes | `mission.updated` | — | `write` | OD-27, OD-28, MIG-01, MIG-03, MIG-15, MIG-21 |
| INC-19 | `GET /api/v1/incidents/{incident_id}/missions/{mission_id}/history` | List immutable mission status history | `require("incident.view")`; active incident member | UC-11, FR-AC-09 | `?cursor=&limit=` | 200, 401, 403, 404, 422 | No | — | — | `read` | — |
| INC-20 | `POST /api/v1/incidents/{incident_id}/missions/{mission_id}/assignments` | Assign team XOR responder (plus optional vehicle); moves `PLANNED -> ASSIGNED` | `require("mission.assign")`; participating agency member; owning agency; team/user/vehicle same agency | UC-11, FR-AC-06 | `team_id?` XOR `user_id?`, `vehicle_id?` | 201, 401, 403, 404, 409, 422 | No | `assignment.created`, `mission.updated` | push_notify | `write` | OD-27, MIG-01, MIG-02 |
| INC-21 | `POST /api/v1/incidents/{incident_id}/missions/{mission_id}/assignments/{assignment_id}/respond` | Assigned responder or team leader accepts or declines assignment (returns mission to `PLANNED` if all active assignments declined) | `require("mission.update_status")`; assignee (`my_mission_ids`); `response == PENDING` | UC-09, UC-11, FR-AC-11 | `response` (`ACCEPTED\|DECLINED`), `note?` (<=300) | 200, 401, 403, 404, 409, 422 | Yes | `assignment.responded`, `mission.updated` (if returned to `PLANNED`) | push_notify (on decline) | `write` | OD-28, OD-34, MIG-01, MIG-02, MIG-03, MIG-16 |
| INC-22 | `POST /api/v1/incidents/{incident_id}/missions/{mission_id}/assignments/{assignment_id}/release` | Release an active assignment (`released_at = now()`; returns mission to `PLANNED` if no active assignments remain) | `require("mission.assign")`; participating owning agency; `released_at IS NULL` | UC-11, FR-AC-06 | — | 200, 401, 403, 404, 409 | No | `mission.updated` | — | `write` | OD-27, OD-28, MIG-01 |
| INC-23 | `POST /api/v1/incidents/{incident_id}/positions` | Submit 1–50 responder GPS fixes (upserts `responder_last_positions`) | `require("position.share")`; active incident member; `user_id = me` | UC-09, FR-FC-02, FR-FC-05, IR-HW-03, NFR-PF-02 | `positions` (1..50 items: `geom` Point, `accuracy_m` >0..10000, `recorded_at`, `mission_id?`, `speed_mps?`, `heading_deg?`, `battery_pct?`) | 201, 401, 403, 404, 409, 422 | Yes | `position.updated` | — | `position` | MIG-01, MIG-03 |
| INC-24 | `GET /api/v1/incidents/{incident_id}/positions/latest` | Get latest responder GPS positions with `age_seconds` and `is_stale` (>300 s) | `require("incident.view")`; active incident member | UC-12, FR-FC-02, IR-UI-06, NFR-DQ-03 | `?bbox=&cursor=&limit=&mission_id=&stale_only=` | 200, 401, 403, 404, 422 | No | — | — | `read` | — |
| INC-25 | `GET /api/v1/incidents/{incident_id}/positions/history` | Query responder GPS trail in a bounded time range (prunes monthly partitions) | `require("incident.view")`; active incident member | FR-FC-02, NFR-MT-03 | `?user_id=&mission_id=&from=&to=&cursor=&limit=` (window <=24 h) | 200, 401, 403, 404, 422 | No | — | — | `read` | — |
| INC-26 | `POST /api/v1/incidents/{incident_id}/sos` | Raise one-touch emergency SOS; notifies team leader and Commander (<1 s) | `require("sos.raise")`; active incident member; `user_id = me` | UC-09, UC-13, FR-FC-03/05 | `location` (Point), `location_error_m` (>0..10000), `message?` (<=500), `media_id?` (own accepted SOS_PHOTO result in this incident) | 201, 401, 403, 404, 409, 422 | Yes | `sos.raised` | push_notify (critical) | `sos` | MIG-01, MIG-02, MIG-03, MIG-16 |
| INC-27 | `GET /api/v1/incidents/{incident_id}/sos` | List SOS alerts in an incident | `require("incident.view")`; active incident member | UC-13, FR-FC-03 | `?cursor=&limit=&status=` | 200, 401, 403, 404, 422 | No | — | — | `read` | — |
| INC-28 | `POST /api/v1/incidents/{incident_id}/sos/{sos_id}/acknowledge` | Commander acknowledges an active SOS (`TRIGGERED -> ACKNOWLEDGED`) | `require("sos.respond")`; participating agency member; `status == TRIGGERED` | UC-13, FR-FC-03 | — | 200, 401, 403, 404, 409 | No | `sos.acknowledged` | — | `sos` | OD-27, MIG-01 |
| INC-29 | `POST /api/v1/incidents/{incident_id}/sos/{sos_id}/resolve` | Commander resolves an SOS (`TRIGGERED\|ACKNOWLEDGED -> RESOLVED`) | `require("sos.respond")`; participating agency member; `status != RESOLVED` | UC-13, FR-FC-03 | `note?` (<=500) | 200, 401, 403, 404, 409, 422 | No | `sos.resolved` | — | `sos` | OD-27, MIG-01, MIG-16 |
| INC-30 | `GET /api/v1/me/notifications` | List signed-in user's alert, SOS, assignment, route, and case notifications | Authenticated staff; own notifications | UC-07, UC-09, UC-11, UC-13 | `?cursor=&limit=&unread_only=&kind=&incident_id=` | 200, 401, 422 | No | — | — | `read` | — (MIG-22) |
| INC-31 | `POST /api/v1/me/notifications/read` | Mark specific notifications (or all before a timestamp) as read | Authenticated staff; own notifications | UC-09, UC-11 | `notification_ids?` (1..100 UUIDs) XOR `all_before?` (timestamptz) + `incident_id?` | 200, 401, 422 | No | — | — | `write` | — (MIG-22) |

### Incident operations (step 3.3)

Incident detail pages the agencies with `cursor` and `limit`. The agency list in a detail response follows database visibility, including a pending invitee's own participation. The overlap check compares live incidents visible to the caller. Only an explicit confirmation permits an overlap.

Under OD-11 only the participating lead can withdraw an invited or active support agency. The withdrawal event precedes the change in one transaction. An invalid withdrawal rolls both back. A supporting commander may decline an invitation, but cannot withdraw after accepting. The lead sees a decline on its next detail read because the declining agency cannot append an event under existing RLS. The API queues the invited agency ID and incident ID in the PUSH outbox. Delivery and notification fan-out depend on phase 4.

### State rules

- **`incident_status` (`ACTIVE`, `CONTAINED`, `CLOSED`):**
  - `[*]` -> `ACTIVE` (`INC-02`); `ACTIVE` -> `CONTAINED` or `CLOSED`; `CONTAINED` -> `CLOSED` (`INC-05`, sets `closed_at = now()`).
  - **Rejected with `409`:** Any transition out of `CLOSED`; re-entering the current status; editing a `CLOSED` incident (`INC-04`) or inviting agencies into a `CLOSED` incident (`INC-06`).
- **`participation_status` (`INVITED`, `ACTIVE`, `WITHDRAWN`):**
  - Lead agency starts `ACTIVE` (`INC-02`); supporting agency starts `INVITED` (`INC-06`).
  - `INVITED` -> `ACTIVE` (`INC-07`, `accept=true`, sets `joined_at = now()`) or `WITHDRAWN` (`INC-07`, `accept=false`, or `INC-08`).
  - `ACTIVE` (support only) -> `WITHDRAWN` (`INC-08`; self-withdrawal blocked by `OD-11`).
  - **Rejected with `409`:** Responding to a non-`INVITED` participation; inviting an already `INVITED`/`ACTIVE` agency; withdrawing the `LEAD` agency.
- **`mission_status` (`PLANNED`, `ASSIGNED`, `IN_PROGRESS`, `COMPLETED`, `CANCELLED`; `fig5-22` + `OD-28`):**
  - `[*]` -> `PLANNED` (`INC-15`); `PLANNED` -> `ASSIGNED` (`INC-20`); `ASSIGNED` -> `IN_PROGRESS` (`INC-18`, sets `started_at = now()`); `IN_PROGRESS` -> `COMPLETED` (`INC-18`, sets `completed_at = now() >= started_at`).
  - `PLANNED` -> `CANCELLED`, `ASSIGNED` -> `CANCELLED`, and `IN_PROGRESS` -> `CANCELLED` (`INC-18`, participating Commander only; `IN_PROGRESS -> CANCELLED` requires a non-empty `note` reason stored via `MIG-15` and releases active assignments; `OD-28`).
  - `ASSIGNED` -> `PLANNED` automatically when every active assignment is declined (`INC-21`) or released (`INC-22`) (`OD-28`).
  - **Rejected with `409`:** Skipping `ASSIGNED` or `IN_PROGRESS` (e.g. `PLANNED -> IN_PROGRESS`, `ASSIGNED -> COMPLETED`), any transition out of `COMPLETED` or `CANCELLED`, or a responder attempting `CANCELLED` (`403`). Cancelling an `IN_PROGRESS` mission without `note` returns `422`.
- **`assignment_response` (`PENDING`, `ACCEPTED`, `DECLINED`):**
  - `[*]` -> `PENDING` (`INC-20`); `PENDING` -> `ACCEPTED` or `DECLINED` (`INC-21`).
  - **Rejected with `409`:** Changing response once `ACCEPTED` or `DECLINED`, or responding after `released_at IS NOT NULL`.
- **`sos_status` (`TRIGGERED`, `ACKNOWLEDGED`, `RESOLVED`):**
  - `[*]` -> `TRIGGERED` (`INC-26`); `TRIGGERED` -> `ACKNOWLEDGED` (`INC-28`, sets `acknowledged_by`, `acknowledged_at`); `TRIGGERED` or `ACKNOWLEDGED` -> `RESOLVED` (`INC-29`, sets `resolved_at`, plus `acknowledged_by`/`acknowledged_at` if still null to satisfy `sos_alerts_ack_complete`).
  - **Rejected with `409`:** Acknowledging a non-`TRIGGERED` SOS; resolving an already `RESOLVED` SOS.

---

## 3. Imagery (`imagery`)

Owns `capture_sessions`, `images`, `raster_products`, `processing_jobs`, `inference_runs`, and `ai_models`, plus `platform.upload_intents` (`MIG-07`), job queue/lease/payload/enum extensions (`MIG-06`), model digest/active-check constraints (`MIG-10`), and `images.excluded` / per-session checksum uniqueness (`MIG-17`). Serves `UC-02`, `UC-12` (2D/3D raster and layer status), and `UC-19` (`FR-IM-01`–`08`, `FR-MR-01`–`04`, `FR-PD-06`, `IR-HW-01`, `IR-HW-02`, `IR-HW-04`, `NFR-RL-03`, `NFR-DQ-05`, `NFR-DQ-06`).

| ID | Method and path | Purpose | Guard (permission + object checks) | Serves (UC / FR) | Request body or query (key fields with bounds) | Success and error codes | Idem. | Events | Job | Bucket | Blocked by |
|---|---|---|---|---|---|---|---|---|---|---|---|
| IMG-01 | `GET /api/v1/incidents/{incident_id}/capture-sessions` | List capture sessions in an incident | `require("incident.view")`; active incident member | UC-02, FR-IM-01/02 | `?cursor=&limit=&phase=&source_type=&status=` | 200, 401, 403, 404, 422 | No | — | — | `read` | — |
| IMG-02 | `POST /api/v1/incidents/{incident_id}/capture-sessions` | Create a pre-event or post-event capture session (`status = UPLOADING`) | `require("imagery.upload")`; active incident member | UC-02, FR-IM-01/02, IR-HW-02 | `source_type` (enum), `phase` (`PRE_EVENT\|POST_EVENT`), `provider?` (<=120), `mission_id?`, `captured_from?`, `captured_to?` | 201, 401, 403, 404, 422 | No | — | — | `write` | — |
| IMG-03 | `GET /api/v1/incidents/{incident_id}/capture-sessions/{session_id}` | Get session detail, upload summary (valid, missing-GPS, duplicate counts), rasters | `require("incident.view")`; active incident member | UC-02, FR-IM-03/04 | Path: `session_id` (UUID) | 200, 401, 403, 404 | No | — | — | `read` | — |
| IMG-04 | `POST /api/v1/incidents/{incident_id}/capture-sessions/{session_id}/upload-intents` | Create `CAPTURE_IMAGE` quarantine upload intent (single PUT or multipart recording `s3_upload_id`) | `require("imagery.upload")`; active incident member; session in `UPLOADING\|READY` | UC-02, FR-IM-01, IR-HW-01/04, NFR-RL-03 | `declared_mime` (`image/jpeg\|image/tiff\|image/png`), `size_bytes` (1..524288000), `media_kind` (`PHOTO\|VIDEO_FRAME`), `frame_index?` (>=0), `spectral_band` (`RGB\|THERMAL`), `multipart?` (bool), `client_sha256?` (64 hex) | 201, 401, 403, 404, 409, 413, 422 | Yes | — | — | `upload` | OD-29, MIG-03, MIG-07, MIG-17 |
| IMG-05 | `POST /api/v1/incidents/{incident_id}/capture-sessions/{session_id}/upload-intents/{intent_id}/complete` | Finalize upload (calls S3 `CompleteMultipartUpload` first if multipart), queue quarantine validation, return `202` with `IMG-20` status URL | `require("imagery.upload")`; active incident member; uploader owns intent | UC-02, FR-IM-01/03/04, NFR-RL-03 | `multipart_etags?` (list of `{part_number, etag}` if multipart) | 202, 401, 403, 404, 409, 422 | Yes | — | validate_upload (`upload_intents`) | `upload` | OD-29, MIG-03, MIG-07, MIG-17 |
| IMG-06 | `GET /api/v1/incidents/{incident_id}/capture-sessions/{session_id}/images` | List validated images in a capture session (hides `excluded = true` by default) | `require("incident.view")`; active incident member | UC-02, FR-IM-04 | `?cursor=&limit=&spectral_band=&media_kind=&needs_geolocation=&include_excluded=` | 200, 401, 403, 404, 422 | No | — | — | `read` | MIG-17 |
| IMG-07 | `GET /api/v1/incidents/{incident_id}/images/{image_id}` | Get image metadata, camera pose, GSD, and optional short-lived pre-signed GET URL | `require("incident.view")`; active incident member | UC-02, UC-05, UC-15, FR-PD-08 | `?include_download_url=` (bool, default false) | 200, 401, 403, 404, 422 | No | — | — | `read` | — |
| IMG-08 | `PATCH /api/v1/incidents/{incident_id}/images/{image_id}/location` | Supply missing GPS position, altitude, or footprint when EXIF lacks location | `require("imagery.upload")`; active incident member | UC-02 (alt 3a), FR-IM-04 | `camera_position` (PointZ), `altitude_agl_m?` (>=0), `gps_accuracy_m` (>=0..10000), `footprint?` (Polygon) | 200, 401, 403, 404, 422 | No | — | — | `write` | OD-25 |
| IMG-09 | `DELETE /api/v1/incidents/{incident_id}/images/{image_id}` | Soft-exclude an ungeolocated image (`excluded = true`) before analysis | `require("imagery.upload")`; active incident member; not used by an inference run | UC-02 (alt 3a), FR-IM-04 | Path: `image_id` (UUID) | 200, 401, 403, 404, 409 | No | — | — | `write` | OD-25, MIG-17 |
| IMG-10 | `GET /api/v1/incidents/{incident_id}/rasters` | List orthomosaics, DSM/DTM, 3D Tiles, and AI masks with pre-signed URLs | `require("incident.view")`; active incident member | UC-02, UC-12, FR-MR-01/02 | `?bbox=&cursor=&limit=&product_type=&phase=&session_id=` | 200, 401, 403, 404, 422 | No | — | — | `read` | — |
| IMG-11 | `POST /api/v1/incidents/{incident_id}/capture-sessions/{session_id}/rasters/register` | Register a precomputed orthomosaic or 3D Tiles product by verified SHA-256 hash using an accepted `RASTER_PRODUCT` intent (`IMG-21`–`IMG-23`) | `require("analysis.run")`; active incident member | UC-02, UC-12, FR-IM-05, FR-MR-01/02, DEC-06 | `product_type` (enum), `intent_id` (UUID), `expected_sha256` (64 hex), `resolution_m?` (>0), `bounds` (Polygon) | 202, 401, 403, 404, 409, 422 | Yes | `layer.available` (worker) | `REGISTER_RASTER` | `upload` | MIG-01, MIG-02, MIG-03, MIG-06, MIG-07 |
| IMG-12 | `POST /api/v1/incidents/{incident_id}/jobs` | Queue `ANALYZE` or `EMBED` job; rejects `STITCH` (`job_type_disabled`) and unpromoted tasks (`task_disabled`); returns `status_url` | `require("analysis.run")`; active incident member; session has valid geolocated images; queue below cap | UC-02, FR-IM-05/06/07, FR-PD-06 | `job_type` (`ANALYZE\|EMBED`), `session_id` (UUID), `pre_session_id?`, `tasks` (1..9 `model_task` values) | 202, 401, 403, 404, 409, 422, 503 | Yes | `job.progress`, `job.finished`, `layer.available`, `assessment.created`, `cost.estimated`, `track.stationary` (worker) | `ANALYZE` / `EMBED` | `heavy_job` | OD-24, MIG-01, MIG-02, MIG-03, MIG-06 |
| IMG-13 | `GET /api/v1/incidents/{incident_id}/jobs` | List processing jobs in an incident | `require("incident.view")`; active incident member | UC-02, FR-IM-06 | `?cursor=&limit=&job_type=&status=&session_id=` | 200, 401, 403, 404, 422 | No | — | — | `read` | — |
| IMG-14 | `GET /api/v1/incidents/{incident_id}/jobs/{job_id}` | Get job progress, error code, skipped low-GSD images, and linked `inference_runs` | `require("incident.view")`; active incident member | UC-02, UC-08, FR-IM-06/07, FR-PD-06 | Path: `job_id` (UUID) | 200, 401, 403, 404 | No | — | — | `read` | MIG-06 |
| IMG-15 | `POST /api/v1/incidents/{incident_id}/jobs/{job_id}/retry` | Insert a new `QUEUED` `processing_jobs` row with `retried_from_job_id` (never updates the `FAILED` row); returns new `status_url` | `require("analysis.run")`; active incident member; source `status == FAILED` | UC-02 (alt 5a), FR-IM-06 | Path: `job_id` (UUID) | 202, 401, 403, 404, 409, 503 | Yes | `job.progress`, `job.finished` (worker) | retry original `job_type` | `heavy_job` | OD-06, MIG-03, MIG-06 |
| IMG-16 | `GET /api/v1/ai-models` | List registered AI models, tasks, versions, digests, and evaluation metrics | Authenticated staff | UC-19, FR-IM-07, NFR-DQ-05/06 | `?cursor=&limit=&task=&is_active=` | 200, 401, 422 | No | — | — | `read` | MIG-10 |
| IMG-17 | `POST /api/v1/admin/ai-models` | Register a new AI model version (`is_active = false`) | `require("model.manage")`; Platform Admin; unique `(name, version)` | UC-19, FR-IM-07, NFR-MT-02 | `name` (1..100), `version` (1..40), `task` (enum), `architecture` (1..120), `training_datasets` (0..20), `weights_uri?`, `weights_sha256?` (64 hex), `metrics?` (JSON) | 201, 401, 403, 409, 422 | No | — | — | `admin` | MIG-10 |
| IMG-18 | `PATCH /api/v1/admin/ai-models/{model_id}` | Attach or update weights URI/digest and held-out evaluation metrics on an inactive model | `require("model.manage")`; Platform Admin; `is_active == false` | UC-19, NFR-DQ-05/06 | `weights_uri?`, `weights_sha256?` (64 hex), `metrics?` (JSON), `training_datasets?` | 200, 401, 403, 404, 409, 422 | No | — | — | `admin` | MIG-10 |
| IMG-19 | `POST /api/v1/admin/ai-models/{model_id}/activate` | Atomically activate a model for its `task` (deactivating prior active model; supports rollback) | `require("model.manage")`; Platform Admin; requires `weights_uri`, `weights_sha256`, and held-out `metrics` | UC-19, NFR-DQ-05/06, NFR-MT-02 | Path: `model_id` (UUID) | 200, 401, 403, 404, 409, 422 | No | — | — | `admin` | MIG-10 |
| IMG-20 | `GET /api/v1/incidents/{incident_id}/capture-sessions/{session_id}/upload-intents/{intent_id}` | Poll capture-image upload intent status (`PENDING..EXPIRED`), `reject_code`, and `result_id` (`image_id`); status URL for `IMG-05` | `require("imagery.upload")`; active incident member; owns intent | UC-02, FR-IM-01/03, B13 | Path: `session_id`, `intent_id` (UUID) | 200, 401, 403, 404 | No | — | — | `read` | MIG-07 |
| IMG-21 | `POST /api/v1/incidents/{incident_id}/import-upload-intents` | Create quarantine upload intent (single PUT or multipart with `s3_upload_id`) for `RASTER_PRODUCT` (`IMG-11`) or `BASE_MAP_IMPORT` (`BLD-03`, `RD-05`) | `require("analysis.run")`; active incident member | UC-02, UC-12, IR-SW-02, DEC-06 | `purpose` (`RASTER_PRODUCT\|BASE_MAP_IMPORT`), `declared_mime`, `size_bytes` (1..2147483648), `multipart?` (bool), `client_sha256?` (64 hex) | 201, 401, 403, 404, 409, 413, 422 | Yes | — | — | `upload` | MIG-03, MIG-07 |
| IMG-22 | `POST /api/v1/incidents/{incident_id}/import-upload-intents/{intent_id}/complete` | Finalize import upload (calls S3 `CompleteMultipartUpload` first if multipart), queue quarantine validation, return `202` with `IMG-23` status URL | `require("analysis.run")`; active incident member; owns intent | UC-02, IR-SW-02, DEC-06 | `multipart_etags?` (list of `{part_number, etag}` if multipart) | 202, 401, 403, 404, 409, 422 | Yes | — | validate_upload (`upload_intents`) | `upload` | MIG-03, MIG-07 |
| IMG-23 | `GET /api/v1/incidents/{incident_id}/import-upload-intents/{intent_id}` | Poll import upload intent status (`PENDING..EXPIRED`), `reject_code`, and `result_id`; status URL for `IMG-22` | `require("analysis.run")`; active incident member; owns intent | UC-02, IR-SW-02, B13 | Path: `intent_id` (UUID) | 200, 401, 403, 404 | No | — | — | `read` | MIG-07 |
| IMG-24 | `GET /api/v1/incidents/{incident_id}/layers` | Report which incident map layers have data, their freshness timestamps, and status (including `"AI unavailable"`) | `require("incident.view")`; active incident member | UC-02, UC-12, FR-MR-01..04, IR-UI-06, NFR-RL-04 | Path: `incident_id` (UUID) | 200, 401, 403, 404 | No | — | — | `read` | — |
| IMG-25 | `GET /api/v1/incidents/{incident_id}/map` | One GeoJSON document with every layer the caller may see on the incident map (areas, buildings, roads, hazards, facilities, missions, cases, SOS, routes) | `require("incident.view")`; active incident member with operations access; row-level security decides which rows appear | UC-04, UC-12, FR-MR-01..04 | Path: `incident_id` (UUID) | 200, 401, 403, 404 | No | — | — | `read` | — |

### State rules

- **`session_status` (`UPLOADING`, `PROCESSING`, `READY`, `FAILED`):**
  - `[*]` -> `UPLOADING` (`IMG-02`); `UPLOADING` or `READY` -> `PROCESSING` when `IMG-12` queues analysis; worker sets `PROCESSING` -> `READY` or `FAILED`; `FAILED` -> `PROCESSING` on retry (`IMG-15`).
  - **Rejected with `409`:** Creating new upload intents (`IMG-04`) while `status == PROCESSING`; queuing `ANALYZE` (`IMG-12`) on a session with zero valid geolocated images or already `PROCESSING`.
- **`job_status` (`QUEUED`, `RUNNING`, `SUCCEEDED`, `FAILED`):**
  - Available `job_type` values are `ANALYZE`, `REPORT`, `EMBED`, `IMPORT_BUILDINGS`, `IMPORT_ROADS`, and `REGISTER_RASTER` (`MIG-06`). `STITCH` is rejected with `422` problem code `job_type_disabled` (`OD-24`), and requesting an unpromoted `model_task` returns `422` `task_disabled`. Upload validation is tracked in `platform.upload_intents`, not `processing_jobs`.
  - `[*]` -> `QUEUED` (`IMG-12`, `IMG-11`, `BLD-03`, `RD-05`, `RP-10`); worker claims `QUEUED` -> `RUNNING` -> `SUCCEEDED` or `FAILED`. Retrying a `FAILED` job (`IMG-15`) inserts a **new** `QUEUED` `processing_jobs` row with `retried_from_job_id` set (never mutates the `FAILED` row).
  - **Rejected with `409`:** Retrying a job whose status is `QUEUED`, `RUNNING`, or `SUCCEEDED`.
- **`ai_models.is_active`:**
  - Registers as `is_active = false` (`IMG-17`). `IMG-19` swaps `is_active` inside one transaction so `ai_models_one_active_per_task_uq` always holds; historical `inference_runs` are untouched.
  - **Rejected with `409` / `422`:** Activating a model missing `weights_uri`, `weights_sha256`, or held-out `metrics` (`422`); editing an already active model (`IMG-18`, `409`); registering a duplicate `(name, version)` (`409`).
- **Upload intents (`platform.upload_intents`, `MIG-07`):**
  - Statuses: `PENDING`, `UPLOADED`, `VERIFYING`, `ACCEPTED`, `REJECTED`, `EXPIRED`.
  - `[*]` -> `PENDING` (`IMG-04`, `IMG-21`, `CIT-06`, `CIT-11`; multipart uploads record `s3_upload_id`) -> `UPLOADED` (`IMG-05`, `IMG-22`, `CIT-07`, `CIT-12`, calling S3 `CompleteMultipartUpload` first when `s3_upload_id IS NOT NULL`) -> `VERIFYING` (worker runs magic-byte, pixel-cap, and per-session SHA-256 checks) -> `ACCEPTED` (`result_id` set) or `REJECTED` (`reject_code` set). Abandoned intents expire `PENDING` -> `EXPIRED`.
  - **Rejected with `409`:** Completing an intent not in `PENDING`; duplicate `sha256` within the same capture session (`OD-29`, `MIG-17`, reported cleanly as `REJECTED` with `reject_code` per `UC-02` alt 3b).

---

## 4. Citizens (`citizens`)

Owns `citizens`, `citizen_requests`, `citizen_request_media`, and `media_files`, plus `platform.citizen_otp_challenges` and `platform.citizen_sessions` (`MIG-05`), `platform.upload_intents` (`MIG-07`), and missing rejection/blocking columns (`MIG-16`). Serves `UC-10` and `UC-17`, plus staff photo uploads used in `UC-06`, `UC-07`, `UC-09`, and `UC-13` (`FR-FC-04`, `FR-FC-06`–`13`, `FR-PT-07`, `IR-SW-06`, `NFR-PV-01`).

| ID | Method and path | Purpose | Guard (permission + object checks) | Serves (UC / FR) | Request body or query (key fields with bounds) | Success and error codes | Idem. | Events | Job | Bucket | Blocked by |
|---|---|---|---|---|---|---|---|---|---|---|---|
| CIT-01 | `POST /api/v1/citizen/auth/otp/request` | Send a 6-digit SMS OTP for a citizen phone number (5-min TTL, HMAC-hashed); sent directly after commit, never queued, so the code is never stored | Public; per-phone and per-IP rate limits | UC-10, FR-FC-06, IR-SW-06 | `phone` (E.164, 8..16 chars), `preferred_language?` (`ar\|en`) | 200, 422, 429, 503 | No | — | — | `otp_send` | MIG-05 |
| CIT-02 | `POST /api/v1/citizen/auth/otp/verify` | Verify OTP (max 5 tries, single-use), create/load citizen via `platform.register_citizen`, issue citizen session | Public; rejects `is_blocked == true` with `403` | UC-10, UC-17, FR-FC-06/11 | `challenge_id` (UUID), `phone` (E.164), `code` (6 digits) | 200, 401, 403, 409, 422, 429 | No | — | — | `otp_verify` | OD-09, MIG-05 |
| CIT-03 | `POST /api/v1/citizen/auth/logout` | Revoke active citizen session | Citizen session (`rescuevision_citizen`) | FR-FC-06 | — | 200, 401 | No | — | — | `citizen_write` | MIG-05 |
| CIT-04 | `GET /api/v1/citizen/me` | Read citizen's own minimal profile (`preferred_language`, `phone_verified_at`) | Citizen session (`rescuevision_citizen`, own row) | UC-10, NFR-PV-01 | — | 200, 401, 403 | No | — | — | `read` | MIG-05 |
| CIT-05 | `PATCH /api/v1/citizen/me` | Update citizen's own `preferred_language` | Citizen session (`rescuevision_citizen`, `not is_blocked`) | IR-UI-07 | `preferred_language` (`ar\|en`) | 200, 401, 403, 422 | No | — | — | `citizen_write` | MIG-05 |
| CIT-06 | `POST /api/v1/citizen/media/upload-intents` | Issue `REQUEST_PHOTO` quarantine upload URL (single PUT or multipart with `s3_upload_id`) | Citizen session (`rescuevision_citizen`, `not is_blocked`) | UC-10, FR-FC-07 | `declared_mime` (`image/jpeg\|image/png\|image/webp`), `size_bytes` (1..15728640), `multipart?` (bool) | 201, 401, 403, 409, 413, 422 | Yes | — | — | `upload` | MIG-03, MIG-05, MIG-07 |
| CIT-07 | `POST /api/v1/citizen/media/upload-intents/{intent_id}/complete` | Finalize citizen photo upload (calls `CompleteMultipartUpload` first if multipart), queue quarantine validation, return `202` with `CIT-24` status URL | Citizen session; owns intent; `not is_blocked` | UC-10, FR-FC-07 | `multipart_etags?` (if multipart) | 202, 401, 403, 404, 409, 422 | Yes | — | validate_upload (`upload_intents`) | `upload` | MIG-03, MIG-05, MIG-07 |
| CIT-08 | `POST /api/v1/citizen/requests` | Submit citizen request; trigger auto-matches active incident, checks duplicates | Citizen session (`rescuevision_citizen`, `not is_blocked`); strict 4-field privacy (`NFR-PV-01`) | UC-10, FR-FC-07/08/09, NFR-PV-01 | `request_type` (enum), `location` (Point), `location_accuracy_m` (>0..10000), `people_count?` (1..500), `description?` (<=1000), `media_ids?` (0..5 UUIDs) | 201, 401, 403, 409, 422 | Yes | `citizen_request.received` (if matched) | — | `citizen_write` | MIG-01, MIG-03, MIG-05 |
| CIT-09 | `GET /api/v1/citizen/requests` | List citizen's own submitted requests and status | Citizen session (`rescuevision_citizen`, own rows only) | UC-10, FR-FC-07/13 | `?cursor=&limit=&status=` | 200, 401, 403, 422 | No | — | — | `read` | MIG-05 |
| CIT-10 | `GET /api/v1/citizen/requests/{request_id}` | Read status and rejection/outcome message of one own request | Citizen session (`rescuevision_citizen`, own row only) | UC-10, FR-FC-10/13 | Path: `request_id` (UUID) | 200, 401, 403, 404 | No | — | — | `read` | MIG-05, MIG-16 |
| CIT-11 | `POST /api/v1/media/upload-intents` | Issue staff photo quarantine upload URL (single PUT or multipart with `s3_upload_id`) | Permission by purpose: `HAZARD_PHOTO` -> `require("hazard.report")`, `CASE_PHOTO` -> `require("case.update")` or `case.verify`, `SOS_PHOTO` -> `require("sos.raise")`; active incident member (`incident_id` in body) | UC-06, UC-07, UC-09, UC-13, FR-FC-04 | `purpose` (`CASE_PHOTO\|SOS_PHOTO\|HAZARD_PHOTO`), `incident_id` (UUID), `declared_mime` (`image/jpeg\|image/png\|image/webp`), `size_bytes` (1..15728640), `multipart?` (bool) | 201, 401, 403, 404, 409, 413, 422 | Yes | — | — | `upload` | MIG-03, MIG-07 |
| CIT-12 | `POST /api/v1/media/upload-intents/{intent_id}/complete` | Finalize staff photo upload (calls `CompleteMultipartUpload` first if multipart), queue quarantine validation, return `202` with `CIT-25` status URL | Authenticated staff; owns intent | UC-06, UC-07, UC-09, UC-13, FR-FC-04 | `multipart_etags?` (if multipart) | 202, 401, 403, 404, 409, 422 | Yes | — | validate_upload (`upload_intents`) | `upload` | MIG-03, MIG-07 |
| CIT-13 | `GET /api/v1/media/{media_id}/download-url` | Issue short-lived pre-signed GET URL for an authorized `media_files` row | Authenticated staff; RLS visible media (own upload, citizen request, case event, SOS, hazard) | UC-06, UC-07, UC-10, UC-13 | Path: `media_id` (UUID) | 200, 401, 403, 404 | No | — | — | `read` | OD-12, MIG-14 |
| CIT-14 | `GET /api/v1/incidents/{incident_id}/citizen-requests` | List citizen requests matched to an incident for staff review | `require("case.verify")`; active incident member | UC-10, FR-FC-10 | `?bbox=&cursor=&limit=&status=&request_type=` | 200, 401, 403, 404, 422 | No | — | — | `read` | — |
| CIT-15 | `GET /api/v1/incidents/{incident_id}/citizen-requests/{request_id}` | Get full citizen request detail, photos, and likely duplicate candidates | `require("case.verify")`; active incident member | UC-10, FR-FC-09/10 | Path: `request_id` (UUID) | 200, 401, 403, 404 | No | — | — | `read` | — |
| CIT-16 | `POST /api/v1/incidents/{incident_id}/citizen-requests/{request_id}/verify` | Verify request and convert to `VERIFIED` case, link to existing case, hazard, or road observation | `require("case.verify")`; participating agency member; `status IN (RECEIVED, VERIFYING)` | UC-06 (alt 3a), UC-10, FR-FC-10, FR-PT-07, FR-MR-07, FR-HZ-01 | `outcome` (`NEW_CASE\|LINK_CASE\|HAZARD\|ROAD_OBSERVATION`), `existing_case_id?`, `people_count?`, `triage?`, `hazard_type?`, `severity?`, `segment_id?`, `road_condition?`, `water_depth_cm?` | 200, 401, 403, 404, 409, 422 | No | `citizen_request.updated`, plus `case.created`/`case.updated` or `hazard.reported`+`alert.raised` or `road.condition_changed` | — | `write` | OD-27, OD-31, MIG-01, MIG-02 |
| CIT-17 | `POST /api/v1/incidents/{incident_id}/citizen-requests/{request_id}/reject` | Reject a citizen request with mandatory `rejection_reason` and notify citizen | `require("case.verify")`; participating agency member; `status IN (RECEIVED, VERIFYING)` | UC-10 (alt 4a), FR-FC-13 | `reason` (3..500) | 200, 401, 403, 404, 409, 422 | No | `citizen_request.updated` | send_sms_status (optional) | `write` | OD-27, MIG-01, MIG-16 |
| CIT-18 | `POST /api/v1/incidents/{incident_id}/citizen-requests/{request_id}/duplicate` | Mark a citizen request as `DUPLICATE` of an earlier original request | `require("case.verify")`; participating agency member; `duplicate_of_id != request_id` | UC-10 (alt 3b), FR-FC-09 | `duplicate_of_id` (UUID) | 200, 401, 403, 404, 409, 422 | No | `citizen_request.updated` | — | `write` | OD-27, MIG-01 |
| CIT-19 | `GET /api/v1/admin/citizen-requests/unmatched` | List citizen requests outside all active incident areas (`incident_id IS NULL`) | `require("case.verify")`; Platform Admin | UC-10 (alt 3a), FR-FC-12 | `?cursor=&limit=&request_type=` | 200, 401, 403, 422 | No | — | — | `admin` | OD-04 |
| CIT-20 | `POST /api/v1/admin/citizen-requests/{request_id}/triage` | Attach an unmatched citizen request to an active incident or reject it | `require("case.verify")`; Platform Admin; `incident_id IS NULL` | UC-10 (alt 3a), FR-FC-12 | `action` (`ASSIGN_INCIDENT\|REJECT`), `incident_id?` (UUID), `reason?` (3..500) | 200, 401, 403, 404, 409, 422 | No | `citizen_request.received` (if assigned) | — | `admin` | OD-04, MIG-01, MIG-16 |
| CIT-21 | `GET /api/v1/admin/citizens/{citizen_id}/requests` | View a citizen's request history and rejections before blocking | `MISSING PERMISSION` (OD-05: Agency Admin in UC-17 vs Platform Admin in RLS) | UC-17, FR-FC-11 | `?cursor=&limit=` | 200, 401, 403, 404, 422 | No | — | — | `admin` | OD-05, MIG-16 |
| CIT-22 | `POST /api/v1/admin/citizens/{citizen_id}/block` | Block an abusive citizen account (`is_blocked = true`), record reason/actor/time, revoke sessions | `MISSING PERMISSION` (OD-05) | UC-17, FR-FC-11 | `reason` (3..500) | 200, 401, 403, 404, 409, 422 | No | — | — | `admin` | OD-05, MIG-05, MIG-16 |
| CIT-23 | `POST /api/v1/admin/citizens/{citizen_id}/unblock` | Unblock a blocked citizen account (`is_blocked = false`) | `MISSING PERMISSION` (OD-05) | UC-17, FR-FC-11 | `reason?` (<=500) | 200, 401, 403, 404, 409, 422 | No | — | — | `admin` | OD-05, MIG-16 |
| CIT-24 | `GET /api/v1/citizen/media/upload-intents/{intent_id}` | Poll citizen photo upload intent status (`PENDING..EXPIRED`), `reject_code`, and `result_id` (`media_id`); status URL for `CIT-07` | Citizen session (`rescuevision_citizen`, owns intent) | UC-10, FR-FC-07, B13 | Path: `intent_id` (UUID) | 200, 401, 403, 404 | No | — | — | `read` | MIG-05, MIG-07 |
| CIT-25 | `GET /api/v1/media/upload-intents/{intent_id}` | Poll staff photo upload intent status (`PENDING..EXPIRED`), `reject_code`, and `result_id` (`media_id`); status URL for `CIT-12` | Authenticated staff; owns intent | UC-06, UC-07, UC-09, UC-13, B13 | Path: `intent_id` (UUID) | 200, 401, 403, 404 | No | — | — | `read` | MIG-07 |

### State rules

- **`citizen_request_status` (`RECEIVED`, `VERIFYING`, `VERIFIED`, `DUPLICATE`, `REJECTED`, `CONVERTED`):**
  - `[*]` -> `RECEIVED` (`CIT-08`); optional `RECEIVED` -> `VERIFYING` (reserved for analyst claim; see Open points).
  - `RECEIVED` or `VERIFYING` -> `CONVERTED` (when `CIT-16` creates a new case, hazard, or road observation), `VERIFIED` (when `CIT-16` verifies/links to an existing case), `DUPLICATE` (`CIT-18`, sets `duplicate_of_id NOT NULL`), or `REJECTED` (`CIT-17`, requires `rejection_reason`).
  - **Rejected with `409`:** Any transition out of `VERIFIED`, `CONVERTED`, `DUPLICATE`, or `REJECTED`; marking a request a duplicate of itself or of another `DUPLICATE`; attaching an incident via `CIT-20` when `incident_id` is already set.
- **`citizens.is_blocked`:**
  - `false` -> `true` (`CIT-22`, records `blocked_reason`, `blocked_at`, `blocked_by` and revokes all `platform.citizen_sessions`; subsequent `CIT-02` and `CIT-05`–`CIT-08` return `403`); `true` -> `false` (`CIT-23`).
  - **Rejected with `409`:** Blocking an already blocked citizen or unblocking an active citizen.
- **Upload intents (`platform.upload_intents`, `MIG-07`):**
  - Citizen (`CIT-06`, `CIT-07`, `CIT-24`) and staff (`CIT-11`, `CIT-12`, `CIT-25`) media uploads follow the same lifecycle `PENDING -> UPLOADED -> VERIFYING -> ACCEPTED | REJECTED` (or `PENDING -> EXPIRED`); `result_id` holds `media_files.id` once `ACCEPTED`.

---

## 5. Buildings (`buildings`)

Owns `buildings`, `building_assessments`, `cost_profiles`, `cost_profile_unit_rates`, `cost_profile_repair_ratios`, and `cost_estimates`, plus the `building_assessments` correction-reason column (`MIG-09`). Serves `UC-03`, `UC-02` (base footprint import), and `UC-12` (damage layer) (`FR-DC-01`–`13`, `IR-SW-02`, `NFR-SF-04`, `NFR-MT-01`).

| ID | Method and path | Purpose | Guard (permission + object checks) | Serves (UC / FR) | Request body or query (key fields with bounds) | Success and error codes | Idem. | Events | Job | Bucket | Blocked by |
|---|---|---|---|---|---|---|---|---|---|---|---|
| BLD-01 | `GET /api/v1/incidents/{incident_id}/buildings` | List buildings with current damage grade, review status, and latest cost range | `require("incident.view")`; active incident member | UC-03, UC-12, FR-DC-01/12 | `?bbox=&cursor=&limit=&damage_grade=&review_status=&occupancy=&zone_id=` | 200, 401, 403, 404, 422 | No | — | — | `read` | — |
| BLD-02 | `POST /api/v1/incidents/{incident_id}/buildings` | Manually add a building footprint (`source = MANUAL`) | `require("analysis.run")`; active incident member | UC-03, FR-DC-01 | `footprint` (Polygon), `floors?` (1..200), `height_m?` (>0..1000), `occupancy?`, `construction?`, `est_occupants?` (>=0), `address?` (<=300) | 201, 401, 403, 404, 409, 422 | No | — | — | `write` | — |
| BLD-03 | `POST /api/v1/incidents/{incident_id}/buildings/import` | Queue async import of OSM/Overture building footprints clipped to AoI (optional accepted `BASE_MAP_IMPORT` `intent_id` from `IMG-21`–`IMG-23`) | `require("analysis.run")`; active incident member | UC-02, FR-DC-01, IR-SW-02 | `source` (`OSM\|OVERTURE`), `intent_id?` (UUID, `BASE_MAP_IMPORT`) | 202, 401, 403, 404, 409, 422, 503 | Yes | `layer.available` (worker) | `IMPORT_BUILDINGS` | `heavy_job` | MIG-01, MIG-02, MIG-03, MIG-06, MIG-07 |
| BLD-04 | `GET /api/v1/incidents/{incident_id}/buildings/{building_id}` | Get building detail, current assessment (probabilities, model, review), latest cost + disclaimer | `require("incident.view")`; active incident member | UC-03, UC-15, FR-DC-02..05/10, NFR-SF-04 | Path: `building_id` (UUID) | 200, 401, 403, 404 | No | — | — | `read` | — |
| BLD-05 | `PATCH /api/v1/incidents/{incident_id}/buildings/{building_id}` | Edit building structural attributes (`floors`, `occupancy`, `construction`, `address`) | `require("analysis.run")`; active incident member | UC-03, FR-DC-01/08 | `floors?` (1..200), `height_m?` (>0), `occupancy?`, `construction?`, `est_occupants?` (>=0), `address?` (<=300) | 200, 401, 403, 404, 422 | No | — | — | `write` | — |
| BLD-06 | `GET /api/v1/incidents/{incident_id}/buildings/{building_id}/imagery` | Return before/after imagery refs and signed URLs (or `pre_event: null` + notice) | `require("incident.view")`; active incident member | UC-03 (alt 3a), FR-DC-04/12 | Path: `building_id` (UUID) | 200, 401, 403, 404 | No | — | — | `read` | — |
| BLD-07 | `GET /api/v1/incidents/{incident_id}/buildings/{building_id}/assessments` | List full versioned assessment history (current, retired, pending proposals) | `require("incident.view")`; active incident member | UC-03, FR-DC-06, FR-IM-08 | `?cursor=&limit=` | 200, 401, 403, 404, 422 | No | — | — | `read` | — |
| BLD-08 | `POST /api/v1/incidents/{incident_id}/buildings/{building_id}/assessments/{assessment_id}/review` | Confirm, correct (with mandatory reason), or reject a damage assessment; recalculates cost | `require("assessment.review")`; participating agency member | UC-03, FR-DC-06/07/08, FR-IM-08 | `decision` (`CONFIRMED\|CORRECTED\|REJECTED`), `damage_grade?` (required if `CORRECTED`), `reason?` (3..500, required if `CORRECTED\|REJECTED`), `cost_profile_id?` | 200, 401, 403, 404, 409, 422 | No | `assessment.reviewed`, `cost.estimated` (if recalculated) | — | `write` | OD-27, MIG-01, MIG-09 |
| BLD-09 | `POST /api/v1/incidents/{incident_id}/buildings/{building_id}/assessments/propose` | Field responder proposes a `FIELD_INSPECTION` grade (`is_current = false`, `PENDING`) for Analyst review | `MISSING PERMISSION` (`OD-26`: new `assessment.propose` for `FIELD_RESPONDER`) | UC-03 (alt 4a), FR-DC-05/07 | `damage_grade` (enum), `reason` (3..500) | 201, 401, 403, 404, 409, 422 | Yes | `assessment.created` | — | `write` | OD-26, MIG-01, MIG-03, MIG-09 |
| BLD-10 | `GET /api/v1/incidents/{incident_id}/buildings/{building_id}/cost-estimates` | List immutable cost estimate snapshots with assumptions and indicative disclaimer | `require("incident.view")`; active incident member | UC-03, FR-DC-10/11, NFR-SF-04 | `?cursor=&limit=` | 200, 401, 403, 404, 422 | No | — | — | `read` | — |
| BLD-11 | `POST /api/v1/incidents/{incident_id}/buildings/{building_id}/cost-estimates` | Compute and append a new immutable cost snapshot (returns unavailable reason if rate missing) | `require("assessment.review")`; active incident member; building has current assessment | UC-03 (alt 3b), FR-DC-08/10/11 | `cost_profile_id` (UUID), `default_floors?` (1..200) | 201, 401, 403, 404, 409, 422 | No | `cost.estimated` | — | `write` | MIG-01 |
| BLD-12 | `GET /api/v1/incidents/{incident_id}/damage-summary` | Aggregate grade counts (AI vs human-confirmed, incl. `UNCLASSIFIED`) and cost ranges per zone and total | `require("incident.view")`; active incident member | UC-03, FR-DC-13, FR-RP-09 | `?zone_id=` (optional UUID) | 200, 401, 403, 404, 422 | No | — | — | `read` | — |
| BLD-13 | `GET /api/v1/cost-profiles` | List regional restoration cost profiles | Authenticated staff | UC-03, FR-DC-09 | `?cursor=&limit=&region=&currency=` | 200, 401, 422 | No | — | — | `read` | — |
| BLD-14 | `GET /api/v1/cost-profiles/{profile_id}` | Get one cost profile with all unit rates and repair ratios | Authenticated staff | UC-03, FR-DC-09 | Path: `profile_id` (UUID) | 200, 401, 404 | No | — | — | `read` | — |
| BLD-15 | `POST /api/v1/cost-profiles` | Create a new cost profile with unit rates and repair ratios | `require("cost.edit_profile")` | UC-03, FR-DC-09, NFR-MT-01 | `name` (1..120), `region` (1..120), `currency` (ISO-4217 3 chars), `source` (1..300), `valid_from` (date), `unit_rates` (0..40), `repair_ratios` (0..5) | 201, 401, 403, 409, 422 | No | — | — | `admin` | — |
| BLD-16 | `PATCH /api/v1/cost-profiles/{profile_id}` | Edit profile metadata and upsert unit rates or repair ratios (never mutates `cost_estimates`) | `require("cost.edit_profile")` | UC-03, FR-DC-09/11, NFR-MT-01 | `name?`, `region?`, `source?`, `valid_from?`, `unit_rates?` (`low <= high`), `repair_ratios?` (`0 <= low <= high <= 1`) | 200, 401, 403, 404, 409, 422 | No | — | — | `admin` | — |

### State rules

- **`review_status` (`PENDING`, `CONFIRMED`, `CORRECTED`, `REJECTED`):**
  - AI worker inserts `is_current = true`, `review_status = PENDING`, `reviewed_at = NULL`. Field proposals (`BLD-09`) insert `is_current = false`, `review_status = PENDING`.
  - `PENDING` -> `CONFIRMED` (`BLD-08`, sets `reviewed_by`, `reviewed_at`; if confirming a non-current field proposal, inserts a new `is_current = true` confirmed row so the `BEFORE INSERT` trigger `retire_previous_assessment()` retires the previous current row; never promotes by `UPDATE`).
  - `PENDING` or `CONFIRMED` -> `CORRECTED` (`BLD-08`, preserves original AI verdict in history, inserts new `is_current = true` row with `review_status = CORRECTED`, `reason`, `reviewed_by`, `reviewed_at`, and appends a new `cost_estimates` snapshot).
  - `PENDING` -> `REJECTED` (`BLD-08`, sets `reviewed_by`, `reviewed_at`, `reason`).
  - **Rejected with `409`:** Confirming or rejecting an assessment that is not `PENDING`; correcting without a `reason` (`422`); computing a cost estimate (`BLD-11`) when the building has no current assessment (`409`).
- **`cost_estimates`:** Append-only immutable snapshots; no `PATCH` or `DELETE` endpoint exists (`FR-DC-11`).

---

## 6. Roads (`roads`)

Owns `road_nodes`, `road_segments`, and `road_condition_observations`. Serves `UC-04` (road state), `UC-09` (alt 2a blocked road report), and `UC-12` (roads map layer) (`FR-MR-06`, `FR-MR-07`, `FR-MR-11`, `IR-SW-02`, `NFR-SF-03`).

| ID | Method and path | Purpose | Guard (permission + object checks) | Serves (UC / FR) | Request body or query (key fields with bounds) | Success and error codes | Idem. | Events | Job | Bucket | Blocked by |
|---|---|---|---|---|---|---|---|---|---|---|---|
| RD-01 | `GET /api/v1/incidents/{incident_id}/roads` | Viewport (`?bbox=`), nearest-segment (`?near=`), or paginated read of road segments and conditions | `require("incident.view")`; active incident member | UC-04, UC-07, UC-09, UC-12, FR-MR-06 | `?bbox=&near=lon,lat&radius_m=25&cursor=&limit=&condition=&road_class=&closed_only=` | 200, 401, 403, 404, 422 | No | — | — | `read` | — |
| RD-02 | `GET /api/v1/incidents/{incident_id}/roads/{segment_id}` | Get one road segment with current condition, water depth, routing cost, and active closing alerts | `require("incident.view")`; active incident member | UC-04, UC-07, FR-MR-06, NFR-SF-03 | Path: `segment_id` (int64) | 200, 401, 403, 404 | No | — | — | `read` | — |
| RD-03 | `GET /api/v1/incidents/{incident_id}/roads/{segment_id}/observations` | List time-series road condition observations and provenance for a segment | `require("incident.view")`; active incident member | UC-04, FR-MR-07 | `?cursor=&limit=` | 200, 401, 403, 404, 422 | No | — | — | `read` | — |
| RD-04 | `POST /api/v1/incidents/{incident_id}/roads/{segment_id}/observations` | Record a staff/responder road condition observation; `SECURITY DEFINER` path recalculates routing cost and invalidates affected routes | `require("hazard.report")`; active incident member; `reported_by = me`; segment not `HAZARD_CLOSED` | UC-09 (alt 2a), FR-MR-07/11, NFR-SF-03 | `condition` (`CLEAR\|DAMAGED\|DEBRIS\|FLOODED\|BLOCKED\|UNKNOWN`), `water_depth_cm?` (0..2000, required if `FLOODED`), `observed_at?` | 201, 401, 403, 404, 409, 422 | Yes | `road.condition_changed`, `route.invalidated` (if impassable) | push_notify (if routes cut) | `write` | OD-30, MIG-01, MIG-02, MIG-03 |
| RD-05 | `POST /api/v1/incidents/{incident_id}/roads/import` | Queue async import of OSM/Overture road graph (`road_nodes` + `road_segments`) for AoI (optional accepted `BASE_MAP_IMPORT` `intent_id` from `IMG-21`–`IMG-23`) | `require("analysis.run")`; active incident member | UC-02, UC-04, IR-SW-02 | `source` (`OSM\|OVERTURE`), `intent_id?` (UUID, `BASE_MAP_IMPORT`) | 202, 401, 403, 404, 409, 422, 503 | Yes | `layer.available` (worker) | `IMPORT_ROADS` | `heavy_job` | MIG-01, MIG-02, MIG-03, MIG-06, MIG-07 |

### State rules

- **`road_condition` (`CLEAR`, `DAMAGED`, `DEBRIS`, `FLOODED`, `BLOCKED`, `HAZARD_CLOSED`, `UNKNOWN`):**
  - Default on import is `UNKNOWN` (passable in routing, flagged unverified per `UC-04` alt 3b).
  - Non-`HAZARD_CLOSED` segments transition freely among `CLEAR`, `DAMAGED`, `DEBRIS`, `FLOODED`, `BLOCKED`, `UNKNOWN` via `RD-04` (or AI/verified citizen observations); `RD-04` also recalculates `cost` / `reverse_cost` (`-1` for `BLOCKED`) and invalidates affected active routes (`FR-MR-11`).
  - Only the hazard engine sets `HAZARD_CLOSED` (and `cost = -1, reverse_cost = -1`), and only Commander alert resolution (`HZ-13` -> `resolve_compound_alert()`) restores the prior condition when no other live alert covers the segment (`NFR-SF-03`).
  - **Rejected with `409` / `422`:** Submitting `condition = HAZARD_CLOSED` via `RD-04` (`422`); attempting via `RD-04` to clear or overwrite a segment currently in `HAZARD_CLOSED` (`409`, `NFR-SF-03`).

---

## 7. Cases (`cases`)

Owns `person_detections`, `person_tracks`, `assistance_cases`, `case_events`, and `facilities`, plus `person_detections` review columns (`MIG-08`). Serves `UC-05`, `UC-06`, `UC-09` (field case updates), and `UC-12` (persons and cases layers) (`FR-PD-01`–`10`, `FR-PT-01`–`12`, `NFR-SF-01`, `NFR-PV-02`).

| ID | Method and path | Purpose | Guard (permission + object checks) | Serves (UC / FR) | Request body or query (key fields with bounds) | Success and error codes | Idem. | Events | Job | Bucket | Blocked by |
|---|---|---|---|---|---|---|---|---|---|---|---|
| CS-01 | `GET /api/v1/incidents/{incident_id}/detections` | List person detections (`?bbox=` or paginated; hides `REJECTED` by default) | `require("incident.view")`; active incident member | UC-05, UC-12, FR-PD-03/08/10 | `?bbox=&cursor=&limit=&visibility=&min_confidence=&posture=&review_status=&track_id=&image_id=` | 200, 401, 403, 404, 422 | No | — | — | `read` | MIG-08 |
| CS-02 | `GET /api/v1/incidents/{incident_id}/detections/{detection_id}` | Get detection detail (bbox, confidence, visibility, occlusion, posture, `location_error_m`, model, authorized source image ID for local cropping) | `require("incident.view")`; active incident member | UC-05, FR-PD-03/05/08/10 | Path: `detection_id` (int64) | 200, 401, 403, 404 | No | — | — | `read` | MIG-08 |
| CS-03 | `POST /api/v1/incidents/{incident_id}/detections/{detection_id}/review` | Confirm or dismiss (`CONFIRMED\|REJECTED`) a person detection while preserving AI fields and track link | `require("case.verify")`; participating agency member | UC-05, FR-PD-09, FR-IM-08 | `decision` (`CONFIRMED\|REJECTED`), `note?` (<=500) | 200, 401, 403, 404, 409, 422 | No | `detection.reviewed` | — | `write` | OD-07, OD-27, MIG-01, MIG-08 |
| CS-04 | `GET /api/v1/incidents/{incident_id}/tracks` | List person tracks (`?sort=priority` orders `STATIONARY` first; returns `age_seconds` and `is_outdated`) | `require("incident.view")`; active incident member | UC-06, UC-12, FR-PT-02..05 | `?bbox=&cursor=&limit=&movement_state=&sort=priority\|last_seen&outdated_only=` | 200, 401, 403, 404, 422 | No | — | — | `read` | — |
| CS-05 | `GET /api/v1/incidents/{incident_id}/tracks/{track_id}` | Get track path, ordered detections, `age_seconds`/`is_outdated`, and nearby citizen-request link candidates | `require("incident.view")`; active incident member | UC-06, FR-PT-02/05 | Path: `track_id` (UUID) | 200, 401, 403, 404 | No | — | — | `read` | — |
| CS-06 | `POST /api/v1/incidents/{incident_id}/tracks/{track_id}/convert-to-case` | Convert a track to an assistance case (`source = AI_DETECTION`; suggests nearby citizen request with `409` unless `force_create=true`) | `require("case.verify")`; participating agency member; track not already converted | UC-06, FR-PT-06/09 | `people_count` (1..500, default 1), `building_id?`, `triage?`, `force_create` (bool, default false) | 201, 401, 403, 404, 409, 422 | No | `case.created` | — | `write` | OD-17, OD-27, MIG-01, MIG-15 |
| CS-07 | `GET /api/v1/incidents/{incident_id}/cases` | List assistance cases with `triage_colour` and `inside_danger_zone` (`v_open_cases`) | `require("incident.view")`; active incident member | UC-06, UC-12, FR-PT-09/10 | `?bbox=&cursor=&limit=&status=&triage=&source=&assigned_mission_id=&open_only=` | 200, 401, 403, 404, 422 | No | — | — | `read` | — |
| CS-08 | `GET /api/v1/me/cases` | List open/assigned assistance cases on signed-in responder's active missions | `require("incident.view")`; `assigned_mission_id IN my_mission_ids` | UC-09, FR-FC-01 | `?cursor=&limit=&status=&incident_id=` | 200, 401, 403, 422 | No | — | — | `read` | — |
| CS-09 | `POST /api/v1/incidents/{incident_id}/cases` | Create a field responder-reported assistance case (`source = RESPONDER_REPORT`, starts `VERIFIED`) | `require("hazard.report")`; active incident member; `reported_by = me` | UC-09, FR-PT-07, FR-FC-04/05 | `location` (Point), `location_error_m` (>0..10000), `people_count` (1..500), `triage?`, `building_id?`, `note?` (<=1000) | 201, 401, 403, 404, 409, 422 | Yes | `case.created` | — | `write` | MIG-01, MIG-03, MIG-15 |
| CS-10 | `GET /api/v1/incidents/{incident_id}/cases/{case_id}` | Get full case detail (source links, building, mission, facility, triage, `inside_danger_zone`, staleness) | `require("incident.view")`; active incident member | UC-06, UC-09, FR-PT-05..11 | Path: `case_id` (UUID) | 200, 401, 403, 404 | No | — | — | `read` | — |
| CS-11 | `PATCH /api/v1/incidents/{incident_id}/cases/{case_id}` | Edit case fields (`people_count`, `location`, `building_id`, `transported_to_facility_id`; verifiers also `track_id`, `citizen_request_id`, `priority_score`) | `require("case.verify")` + participating agency member OR (`require("case.update")` + assigned mission, column-guarded) | UC-06 (alt 3a), UC-09, FR-PT-08/11 | `people_count?` (1..500), `location?`, `location_error_m?` (>0), `building_id?`, `transported_to_facility_id?`, `track_id?`, `citizen_request_id?`, `priority_score?` | 200, 401, 403, 404, 409, 422 | Yes | `case.updated` | — | `write` | OD-27, OD-33, MIG-01, MIG-03 |
| CS-12 | `POST /api/v1/incidents/{incident_id}/cases/{case_id}/verify` | Confirm a `DETECTED` case (`DETECTED -> VERIFIED`; sets `verified_by`, `verified_at`) | `require("case.verify")`; participating agency member; `status == DETECTED` | UC-06, FR-PT-09, NFR-SF-01 | `note?` (<=500) | 200, 401, 403, 404, 409, 422 | No | `case.updated` | — | `write` | OD-17, OD-27, MIG-01, MIG-15 |
| CS-13 | `POST /api/v1/incidents/{incident_id}/cases/{case_id}/assign` | Assign a `VERIFIED` case to a mission (`VERIFIED -> ASSIGNED`; rejects `DETECTED` with `409`) | `require("case.verify")` + `require("mission.assign")`; participating agency member; `status == VERIFIED`; mission in same incident | UC-06, FR-PT-09, NFR-SF-01 | `mission_id` (UUID) | 200, 401, 403, 404, 409, 422 | No | `case.updated` | push_notify | `write` | OD-27, MIG-01, MIG-02, MIG-15 |
| CS-14 | `POST /api/v1/incidents/{incident_id}/cases/{case_id}/triage` | Record or update START triage category (`IMMEDIATE`, `DELAYED`, `MINOR`, `EXPECTANT`) | `require("case.triage")` + (`case.verify` on participating agency OR (`case.update` + assigned mission)); case open | UC-06, UC-09, FR-PT-08 | `triage` (`IMMEDIATE\|DELAYED\|MINOR\|EXPECTANT`), `people_count?` (1..500), `note?` (<=500) | 200, 401, 403, 404, 409, 422 | Yes | `case.updated` | — | `write` | OD-27, MIG-01, MIG-03, MIG-15 |
| CS-15 | `POST /api/v1/incidents/{incident_id}/cases/{case_id}/status` | Transition case status (`EN_ROUTE`, `ON_SCENE`, `RESCUED`, `TRANSPORTED`, `DECEASED`, `FALSE_ALARM`); optionally sets `triage` and `transported_to_facility_id` | `require("case.update")` + assigned mission (OR `require("case.verify")` + participating agency; `DETECTED -> FALSE_ALARM` requires `case.verify`; `triage` requires `case.triage`) | UC-06, UC-09, FR-PT-08/10/11 | `status` (enum), `triage?` (enum), `transported_to_facility_id?` (required if `TRANSPORTED`), `note?` (<=500) | 200, 401, 403, 404, 409, 422 | Yes | `case.updated` or `case.closed` | — | `write` | OD-17, OD-27, MIG-01, MIG-03, MIG-15 |
| CS-16 | `GET /api/v1/incidents/{incident_id}/cases/{case_id}/events` | List immutable `case_events` timeline (status, triage, notes, photos, location) | `require("incident.view")`; active incident member | UC-06, FR-PT-10 | `?cursor=&limit=&event_type=` | 200, 401, 403, 404, 422 | No | — | — | `read` | — |
| CS-17 | `POST /api/v1/incidents/{incident_id}/cases/{case_id}/events` | Append a `NOTE`, `PHOTO` (`media_id`), or `LOCATION` event to a case | `require("incident.view")`; active incident member (`case.verify` or assigned mission); `actor_id = me` | UC-06, UC-09, FR-PT-10 | `event_type` (`NOTE\|PHOTO\|LOCATION`), `note?` (<=1000), `media_id?` (required if `PHOTO`) | 201, 401, 403, 404, 409, 422 | Yes | `case.updated` | — | `write` | MIG-01, MIG-03 |
| CS-18 | `GET /api/v1/facilities` | List hospitals, field hospitals, shelters, and stations with available capacity | Authenticated staff | UC-04, UC-06, FR-PT-11/12 | `?cursor=&limit=&facility_type=&near=lon,lat&has_capacity=` | 200, 401, 422 | No | — | — | `read` | — |
| CS-19 | `POST /api/v1/facilities` | Register a receiving facility for caller's agency (or Platform Admin) | `require("team.manage")`; own agency or Platform Admin | UC-16, FR-PT-12 | `name` (1..160), `facility_type` (enum), `geom` (Point), `capacity_total?` (>=0), `capacity_available?` (<=total) | 201, 401, 403, 422 | No | — | — | `admin` | — |
| CS-20 | `PATCH /api/v1/facilities/{facility_id}` | Update facility attributes and `capacity_available` / `capacity_total` | `require("team.manage")`; own agency or Platform Admin | UC-16, FR-PT-12 | `name?`, `geom?`, `capacity_total?` (>=0), `capacity_available?` (<=total) | 200, 401, 403, 404, 422 | No | — | — | `admin` | — |

### State rules

- **`case_status` (`DETECTED`, `VERIFIED`, `ASSIGNED`, `EN_ROUTE`, `ON_SCENE`, `RESCUED`, `TRANSPORTED`, `DECEASED`, `FALSE_ALARM`; `fig5-22` + `OD-17`):**
  - Entry: `[*]` -> `DETECTED` (`CS-06`, AI track — or `VERIFIED` pending `OD-17`); `[*]` -> `VERIFIED` (`CIT-16` verified citizen request, `CS-09` responder report).
  - Verification and assignment: `DETECTED` -> `VERIFIED` (`CS-12`), `DETECTED` -> `FALSE_ALARM` (`CS-15`, sets `closed_at`), `VERIFIED` -> `ASSIGNED` (`CS-13`).
  - Field progression (`CS-15`): `ASSIGNED` -> `EN_ROUTE` (or directly `ASSIGNED` -> `ON_SCENE` per `fig5-18`), `EN_ROUTE` -> `ON_SCENE`, `ON_SCENE` -> `RESCUED` or `DECEASED` (sets `closed_at`), `RESCUED` -> `TRANSPORTED` (requires `transported_to_facility_id NOT NULL`). Note: under the frozen DB CHECK `assistance_cases_closed_states`, entering `RESCUED` must set `closed_at = now()` while still permitting `RESCUED` -> `TRANSPORTED` until `OD-17` decides whether to relax the CHECK.
  - **Rejected with `409`:** Assigning a `DETECTED` case (`CS-13`, `NFR-SF-01`); verifying a non-`DETECTED` case (`CS-12`); transitioning to `TRANSPORTED` without `transported_to_facility_id` (`422`); any transition out of `TRANSPORTED`, `DECEASED`, or `FALSE_ALARM`; backward transitions or skipping `ASSIGNED` before `ON_SCENE`.
- **`person_detections.review_status` (`MIG-08`, `OD-07`):**
  - Worker inserts `PENDING` (unconfirmed); `CS-03` transitions `PENDING` -> `CONFIRMED` or `REJECTED` (and allows re-review `CONFIRMED` <-> `REJECTED` with audit trail); original AI fields remain immutable.

---

## 8. Hazards (`hazards`)

Owns `hazards`, `infrastructure_assets`, `hazard_rules`, `compound_alerts`, and `compound_alert_sources`, and writes `alert_closed_segments` through `evaluate_hazard_rules()` / `resolve_compound_alert()` (`MIG-11`), plus hazard photo linkage (`MIG-14`). Serves `UC-07`, `UC-14`, `UC-20`, `UC-09` (field hazard reports), and `UC-12` (hazards and alerts layers) (`FR-HZ-01`–`13`, `FR-MR-11`, `IR-SW-04`, `NFR-PF-04`, `NFR-SF-02`, `NFR-SF-03`, `NFR-MT-01`).

| ID | Method and path | Purpose | Guard (permission + object checks) | Serves (UC / FR) | Request body or query (key fields with bounds) | Success and error codes | Idem. | Events | Job | Bucket | Blocked by |
|---|---|---|---|---|---|---|---|---|---|---|---|
| HZ-01 | `GET /api/v1/incidents/{incident_id}/hazards` | List hazards in an incident (`?bbox=` or paginated) | `require("incident.view")`; active incident member | UC-07, UC-12, FR-HZ-01 | `?bbox=&cursor=&limit=&hazard_type=&status=&origin=&min_severity=` | 200, 401, 403, 404, 422 | No | — | — | `read` | — |
| HZ-02 | `POST /api/v1/incidents/{incident_id}/hazards` | Report a field hazard (`origin = RESPONDER_REPORTED`) and run `evaluate_hazard_rules()` in one tx | `require("hazard.report")`; active incident member; `reported_by = me` | UC-07, UC-09, FR-HZ-01/04..09, FR-FC-04/05 | `hazard_type` (enum), `geom` (Point/Polygon), `location_error_m` (>0..10000), `severity` (1..5), `attributes?` (JSON, e.g. `water_depth_cm`), `media_id?`, `expires_at?` | 201, 401, 403, 404, 409, 422 | Yes | `hazard.reported`; if rule fires: `alert.raised`, `roads.closed`, `route.invalidated` | push_notify (critical if alert fires) | `write` | OD-01, OD-12, MIG-01, MIG-02, MIG-03, MIG-11, MIG-14, MIG-16 |
| HZ-03 | `GET /api/v1/incidents/{incident_id}/hazards/{hazard_id}` | Get hazard detail, linked photo URL (if any), and triggered alerts | `require("incident.view")`; active incident member | UC-07, FR-HZ-01/10 | Path: `hazard_id` (UUID) | 200, 401, 403, 404 | No | — | — | `read` | OD-12, MIG-14 |
| HZ-04 | `POST /api/v1/incidents/{incident_id}/hazards/{hazard_id}/status` | Confirm, mitigate, or expire a hazard; runs `evaluate_hazard_rules()` on `CONFIRMED` | `require("case.verify")` OR `require("alert.resolve")`; active incident member | UC-07, FR-HZ-01/04 | `status` (`CONFIRMED\|MITIGATED\|EXPIRED`), `note?` (<=500) | 200, 401, 403, 404, 409, 422 | No | `hazard.updated`; if rule fires: `alert.raised`, `roads.closed`, `route.invalidated` | push_notify (if alert fires) | `write` | OD-18, MIG-01, MIG-02, MIG-11 |
| HZ-05 | `GET /api/v1/incidents/{incident_id}/infrastructure-assets` | List power lines, transformers, substations, gas pipelines, and fuel stations | `require("incident.view")`; active incident member | UC-12, UC-14, FR-HZ-02 | `?bbox=&cursor=&limit=&asset_type=&power_state=` | 200, 401, 403, 404, 422 | No | — | — | `read` | — |
| HZ-06 | `POST /api/v1/incidents/{incident_id}/infrastructure-assets` | Record an infrastructure asset (defaults `power_state = UNKNOWN`) and run `evaluate_hazard_rules()` | `require("analysis.run")` OR `require("alert.resolve")`; active incident member | UC-14, FR-HZ-02/04/06 | `asset_type` (enum), `geom` (Point/LineString/Polygon), `voltage_kv?` (>=0..1500), `operator?` (<=120), `power_state?` (default `UNKNOWN`) | 201, 401, 403, 404, 422 | No | `asset.updated`; if rule fires: `alert.raised`, `roads.closed`, `route.invalidated` | push_notify (if alert fires) | `write` | MIG-01, MIG-02, MIG-11 |
| HZ-07 | `PATCH /api/v1/incidents/{incident_id}/infrastructure-assets/{asset_id}` | Edit asset geometry, voltage, or operator (re-evaluates rules if `geom` changes) | `require("analysis.run")` OR `require("alert.resolve")`; active incident member | UC-14, FR-HZ-02/04 | `geom?`, `voltage_kv?` (>=0..1500), `operator?` (<=120) | 200, 401, 403, 404, 422 | No | `asset.updated`; if rule fires: `alert.raised`, `roads.closed`, `route.invalidated` | — | `write` | MIG-01, MIG-11 |
| HZ-08 | `POST /api/v1/incidents/{incident_id}/infrastructure-assets/{asset_id}/power-state` | Update `power_state` (`UNKNOWN\|ENERGIZED\|DE_ENERGIZED`), set `state_updated_at`, run `evaluate_hazard_rules()` | `require("analysis.run")` OR `require("alert.resolve")`; active incident member | UC-07, UC-14, FR-HZ-03/04/06 | `power_state` (`UNKNOWN\|ENERGIZED\|DE_ENERGIZED`), `note?` (<=300) | 200, 401, 403, 404, 422 | No | `asset.updated`; if rule fires: `alert.raised`, `roads.closed`, `route.invalidated` | push_notify (if alert fires) | `write` | MIG-01, MIG-02, MIG-11 |
| HZ-09 | `POST /api/v1/integrations/utility/power-states` | Ingest signed utility power-state feed via narrow `SECURITY DEFINER` function on API role (never worker session) and evaluate affected incidents | No user session. `RV-Signature` HMAC-SHA256 (5-min window, replayed signatures refused through `platform.utility_feed_replays`); per-operator key and owned-asset check inside `platform.apply_utility_power_states` (OD-37, MIG-18) | UC-07, UC-14, FR-HZ-03/04, IR-SW-04 | `updates` (1..100 items: `asset_id` UUID, `power_state` enum, `observed_at` timestamptz) | 200, 401, 403, 422 | No (signature replay check instead) | `asset.updated`; if rule fires: `alert.raised`, `roads.closed`, `route.invalidated` | push_notify (if alert fires) | `utility_feed` | OD-37, MIG-01, MIG-02, MIG-11, MIG-18 |
| HZ-17 | `GET /api/v1/alerts/active` | Active alert summaries with incident IDs and names, newest first, excluding historical and closed incidents | `require("incident.view")`, active participation or platform admin | IR-UI-04 | `?cursor=&limit=` | 200, 401, 403, 422 | No | — | — | `read` | — |
| HZ-10 | `GET /api/v1/incidents/{incident_id}/alerts` | List compound alerts (`?status=ACTIVE` drives persistent console banner, `IR-UI-04`) | `require("incident.view")`; active incident member | UC-07, UC-12, FR-HZ-10, IR-UI-04 | `?bbox=&cursor=&limit=&status=&min_severity=` | 200, 401, 403, 404, 422 | No | — | — | `read` | — |
| HZ-11 | `GET /api/v1/incidents/{incident_id}/alerts/{alert_id}` | Get alert detail: rule, source hazards & assets (flagging `UNKNOWN` as energised), distance, danger zone, closed roads | `require("incident.view")`; active incident member | UC-07, FR-HZ-06/10, NFR-US-04 | Path: `alert_id` (UUID) | 200, 401, 403, 404 | No | — | — | `read` | — |
| HZ-12 | `POST /api/v1/incidents/{incident_id}/alerts/{alert_id}/acknowledge` | Commander acknowledges an `ACTIVE` alert (`ACTIVE -> ACKNOWLEDGED`) | `require("alert.resolve")`; participating agency member; `status == ACTIVE` | UC-07, FR-HZ-11, IR-UI-04 | — | 200, 401, 403, 404, 409 | No | `alert.acknowledged` | — | `write` | OD-02, OD-27, MIG-01 |
| HZ-13 | `POST /api/v1/incidents/{incident_id}/alerts/{alert_id}/resolve` | Commander resolves (`RESOLVED`) or marks `FALSE_ALARM` via `resolve_compound_alert()`; reopens non-overlapping roads | `require("alert.resolve")`; participating agency member; `status IN (ACTIVE, ACKNOWLEDGED)` | UC-07, FR-HZ-11/12, NFR-SF-03 | `resolution_note` (3..500), `false_alarm` (bool, default false) | 200, 401, 403, 404, 409, 422 | No | `alert.resolved`, `roads.reopened` (if >0 reopened) | — | `write` | OD-02, OD-27, MIG-01, MIG-11 |
| HZ-14 | `GET /api/v1/hazard-rules` | List compound-hazard rules | Authenticated staff | UC-20, FR-HZ-13 | `?cursor=&limit=&is_active=&primary_hazard_type=` | 200, 401, 422 | No | — | — | `read` | — |
| HZ-15 | `POST /api/v1/admin/hazard-rules` | Create a data-driven compound-hazard rule without code changes | `require("rule.manage")`; Platform Admin | UC-20, FR-HZ-13, NFR-MT-01 | `code` (1..64), `name` (1..120), `description` (1..500), `primary_hazard_type`, `secondary_kind`, `secondary_types` (1..10), `max_distance_m` (>=0..5000), `danger_buffer_m` (>=0..5000), `resulting_severity` (1..5), `closes_roads` (bool), `warning_template` (1..500) | 201, 401, 403, 409, 422 | No | — | — | `admin` | — |
| HZ-16 | `PATCH /api/v1/admin/hazard-rules/{rule_id}` | Edit rule distances, severity, road-closure flag, warning template, or `is_active` | `require("rule.manage")`; Platform Admin | UC-20, FR-HZ-13, NFR-MT-01 | `name?`, `description?`, `secondary_types?`, `max_distance_m?` (>=0..5000), `danger_buffer_m?` (>=0..5000), `resulting_severity?` (1..5), `closes_roads?`, `warning_template?`, `is_active?` | 200, 401, 403, 404, 422 | No | — | — | `admin` | — |

### State rules

- **`alert_status` (`ACTIVE`, `ACKNOWLEDGED`, `RESOLVED`, `FALSE_ALARM`; `fig5-23`):**
  - `[*]` -> `ACTIVE` (created only by `evaluate_hazard_rules()`, triggered from `HZ-02`, `HZ-04`, `HZ-06`–`HZ-09`, `CIT-16`, or AI hazard worker).
  - `ACTIVE` -> `ACKNOWLEDGED` (`HZ-12`, Commander `alert.resolve` only, sets `acknowledged_by`, `acknowledged_at`).
  - `ACTIVE` or `ACKNOWLEDGED` -> `RESOLVED` (`HZ-13`, `false_alarm=false`) or `FALSE_ALARM` (`HZ-13`, `false_alarm=true`); sets `resolved_by`, `resolved_at`, `resolution_note` and reopens segments not covered by another live alert (`MIG-11` fixes overlapping closure order).
  - **Rejected with `409`:** Acknowledging an alert not in `ACTIVE`; resolving or marking false alarm an alert already in `RESOLVED` or `FALSE_ALARM`; any reopening of closed roads outside `HZ-13`.
- **`hazard_status` (`SUSPECTED`, `CONFIRMED`, `MITIGATED`, `EXPIRED`):**
  - `[*]` -> `SUSPECTED` (AI detections, or `CONFIRMED` for responder-reported hazards); `SUSPECTED` -> `CONFIRMED`, `MITIGATED`, or `EXPIRED` (`HZ-04`); `CONFIRMED` -> `MITIGATED` or `EXPIRED` (`HZ-04`).
  - **Rejected with `409`:** Transitioning out of `MITIGATED` or `EXPIRED`.
- **`power_state` (`UNKNOWN`, `ENERGIZED`, `DE_ENERGIZED`):**
  - Defaults to `UNKNOWN` on `HZ-06`; any state may transition to any other state via `HZ-08` / `HZ-09`. Both `UNKNOWN` and `ENERGIZED` are treated as energised by `evaluate_hazard_rules()` (`FR-HZ-06`, `NFR-SF-02`).

---

## 9. Routing (`routing`)

Owns `routes` and `route_segments`, and reads `alert_closed_segments` for route invalidation and blocking-closure diagnostics. Serves `UC-04`, `UC-07` (invalidation and re-route), `UC-09` (mobile active route), and `UC-12` (routes layer) (`FR-MR-08`–`13`, `NFR-PF-03`, `NFR-US-03`).

| ID | Method and path | Purpose | Guard (permission + object checks) | Serves (UC / FR) | Request body or query (key fields with bounds) | Success and error codes | Idem. | Events | Job | Bucket | Blocked by |
|---|---|---|---|---|---|---|---|---|---|---|---|
| RT-01 | `POST /api/v1/incidents/{incident_id}/routes/plan` | Compute primary + up to 2 alternative routes via pgRouting for a vehicle; returns `blocking_segments` if no safe route | `require("route.plan")`; active incident member | UC-04, UC-06 (alt 5a), UC-07, FR-MR-08..12, NFR-PF-03, NFR-US-03 | `mission_id?`, `vehicle_id?` (or inferred from mission), `origin` (Point), `destination?` (Point), `destination_case_id?` XOR `destination_facility_id?`, `algorithm` (`ASTAR\|DIJKSTRA`, default `ASTAR`) | 200, 401, 403, 404, 422, 503 | No | — | — | `write` | — |
| RT-02 | `POST /api/v1/incidents/{incident_id}/routes` | Confirm and store chosen route (`status = ACTIVE`), supersede prior active mission route, dispatch to responder | `require("route.plan")`; active incident member; re-checks segments passable and `water_depth_cm <= vehicle.max_water_depth_cm` (`409` if closed/flooded) | UC-04, FR-MR-08/09/13 | `mission_id` (UUID), `vehicle_id?` (UUID; inferred from mission's single active assignment when unambiguous, required otherwise), `origin`, `destination`, `destination_case_id?` XOR `destination_facility_id?`, `algorithm`, `rank` (1..3), `segment_ids` (1..5000 int64s) | 201, 401, 403, 404, 409, 422 | No | `route.planned` | push_notify (`ROUTE_CHANGED`) | `write` | MIG-01, MIG-02 |
| RT-03 | `GET /api/v1/incidents/{incident_id}/routes` | List routes in an incident (filter by mission, status, or invalidating alert) | `require("incident.view")`; active incident member | UC-04, UC-07, UC-12, FR-MR-11 | `?cursor=&limit=&mission_id=&status=&invalidated_by_alert_id=` | 200, 401, 403, 404, 422 | No | — | — | `read` | — |
| RT-04 | `GET /api/v1/incidents/{incident_id}/routes/{route_id}` | Get route geometry, ordered segments, unverified (`UNKNOWN`) flags, and invalidation alert detail | `require("incident.view")`; active incident member | UC-04, UC-07, FR-MR-10/11 | Path: `route_id` (UUID) | 200, 401, 403, 404 | No | — | — | `read` | — |
| RT-05 | `GET /api/v1/me/missions/{mission_id}/route` | Fetch active (or recently invalidated, with warning) route for responder's assigned mission | `require("incident.view")`; `mission_id IN my_mission_ids` | UC-04, UC-09, FR-MR-11/13, FR-FC-01 | Path: `mission_id` (UUID) | 200, 401, 403, 404 | No | — | — | `read` | — |

### State rules

- **`route_status` (`ACTIVE`, `SUPERSEDED`, `INVALIDATED`):**
  - `[*]` -> `ACTIVE` (`RT-02`, persisting ordered `route_segments`).
  - `ACTIVE` -> `SUPERSEDED` (automatically in `RT-02` when a newer route is confirmed for the same `mission_id`).
  - `ACTIVE` -> `INVALIDATED` (automatically by `evaluate_hazard_rules()` setting `invalidated_by_alert_id`, or by `RD-04` when a segment becomes impassable).
  - **Rejected with `409`:** Confirming a route (`RT-02`) whose segments became `BLOCKED`, `HAZARD_CLOSED`, or deeper than the vehicle's `max_water_depth_cm` since planning (`RT-01`); `SUPERSEDED` and `INVALIDATED` are terminal with no re-activation endpoint.

---

## 10. Reports (`reports`)

Owns `reports`, `report_shares`, and `image_embeddings`, plus `reports` commentary and review-note columns (`MIG-09`). Serves `UC-08`, `UC-15`, and GeoJSON interoperability export (`FR-RP-01`–`11`, `IR-CM-05`, `NFR-SF-04`).

| ID | Method and path | Purpose | Guard (permission + object checks) | Serves (UC / FR) | Request body or query (key fields with bounds) | Success and error codes | Idem. | Events | Job | Bucket | Blocked by |
|---|---|---|---|---|---|---|---|---|---|---|---|
| RP-01 | `GET /api/v1/incidents/{incident_id}/reports` | List visible reports (own-agency drafts, approved/published, and reports shared with caller's agency) | `require("incident.view")`; active incident member or shared agency | UC-08, FR-RP-04/06 | `?cursor=&limit=&report_type=&status=` | 200, 401, 403, 404, 422 | No | — | — | `read` | — |
| RP-02 | `POST /api/v1/incidents/{incident_id}/reports` | Generate a `DRAFT` report freezing `stats_snapshot` (AI vs confirmed, model versions, coverage gaps, disclaimer) | `require("report.generate")`; active incident member; `generated_by = me` | UC-08, FR-RP-01..04/09, NFR-SF-04 | `report_type` (enum), `title` (1..200), `period_from?`, `period_to?` (`>= period_from`), `scope_zone_id?`, `mission_id?` (for `MISSION_AFTER_ACTION`), `locale` (`en\|ar`) | 201, 401, 403, 404, 422 | No | `report.updated` | — | `write` | MIG-01 |
| RP-03 | `GET /api/v1/incidents/{incident_id}/reports/{report_id}` | Get report detail, frozen `stats_snapshot`, commentary, review note, shares list, and PDF status | `require("incident.view")`; authoring agency (`DRAFT`/`PENDING_APPROVAL`) OR incident member (`APPROVED`/`PUBLISHED`) OR shared agency | UC-08, FR-RP-02/03/06/09 | Path: `report_id` (UUID) | 200, 401, 403, 404 | No | — | — | `read` | MIG-09 |
| RP-04 | `PATCH /api/v1/incidents/{incident_id}/reports/{report_id}` | Edit `title` or `commentary` on a `DRAFT` report (`stats_snapshot` immutable) | `require("report.generate")`; authoring agency; `status == DRAFT` | UC-08, FR-RP-02 | `title?` (1..200), `commentary?` (<=10000) | 200, 401, 403, 404, 409, 422 | No | `report.updated` | — | `write` | OD-03, MIG-01, MIG-09 |
| RP-05 | `POST /api/v1/incidents/{incident_id}/reports/{report_id}/submit` | Submit a `DRAFT` report for Commander approval (`DRAFT -> PENDING_APPROVAL`) | `require("report.generate")`; authoring agency; `status == DRAFT` | UC-08, FR-RP-04 | Path: `report_id` (UUID) | 200, 401, 403, 404, 409 | No | `report.updated` | — | `write` | OD-03, MIG-01 |
| RP-06 | `POST /api/v1/incidents/{incident_id}/reports/{report_id}/return` | Commander returns a `PENDING_APPROVAL` report to `DRAFT` with mandatory comment | `require("report.approve")`; participating authoring agency; `status == PENDING_APPROVAL` | UC-08 (alt 4a), FR-RP-11 | `review_note` (3..2000) | 200, 401, 403, 404, 409, 422 | No | `report.updated` | — | `write` | OD-27, MIG-01, MIG-09 |
| RP-07 | `POST /api/v1/incidents/{incident_id}/reports/{report_id}/approve` | Commander approves a `PENDING_APPROVAL` report (`PENDING_APPROVAL -> APPROVED`) | `require("report.approve")`; participating authoring agency; `status == PENDING_APPROVAL` | UC-08, FR-RP-04/05 | `review_note?` (<=2000) | 200, 401, 403, 404, 409, 422 | No | `report.updated` | — | `write` | OD-27, MIG-01 |
| RP-08 | `POST /api/v1/incidents/{incident_id}/reports/{report_id}/publish` | Commander publishes an `APPROVED` report (`APPROVED -> PUBLISHED`) | `require("report.approve")`; participating authoring agency; `status == APPROVED` | UC-08, FR-RP-04/06 | Path: `report_id` (UUID) | 200, 401, 403, 404, 409 | No | `report.updated` | — | `write` | OD-27, MIG-01 |
| RP-09 | `POST /api/v1/incidents/{incident_id}/reports/{report_id}/shares` | Share a `PUBLISHED` report with one or more target agencies | `require("report.share")`; participating authoring agency; `status == PUBLISHED` | UC-08, FR-RP-06 | `agency_ids` (1..20 UUIDs) | 201, 401, 403, 404, 409, 422 | No | `report.updated` | — | `write` | OD-27, MIG-01 |
| RP-10 | `POST /api/v1/incidents/{incident_id}/reports/{report_id}/export-pdf` | Queue async `REPORT` PDF rendering job (maps, tables, charts, disclaimer) from frozen snapshot | `require("report.generate")`; visible report | UC-08, FR-RP-07/08, IR-UI-07 | `locale` (`en\|ar`, default `en`) | 202, 401, 403, 404, 409, 422, 503 | Yes | `job.progress`, `job.finished`, `report.updated` (worker) | `REPORT` | `heavy_job` | OD-06, MIG-01, MIG-02, MIG-03, MIG-06 |
| RP-11 | `GET /api/v1/incidents/{incident_id}/reports/{report_id}/pdf` | Return short-lived pre-signed SeaweedFS download URL for rendered PDF (`404` if not yet rendered) | `require("incident.view")`; visible report | UC-08, FR-RP-07 | Path: `report_id` (UUID) | 200, 401, 403, 404 | No | — | — | `read` | — |
| RP-12 | `POST /api/v1/incidents/{incident_id}/similar-incidents` | Find top-k visually similar historical incidents via pgvector cosine search on `image_embeddings` | `require("incident.view")`; active incident member | UC-15, FR-RP-10 | `image_id?` XOR `building_id?`, `limit` (1..20, default 5) | 200, 401, 403, 404, 422 | No | — | — | `read` | — |
| RP-13 | `GET /api/v1/incidents/{incident_id}/exports/geojson` | Export an incident map layer as bounded RFC 7946 GeoJSON in `EPSG:4326` (no citizen PII or dismissed detections) | `require("incident.view")`; active incident member | UC-12, IR-CM-04/05 | `?layer=buildings\|roads\|hazards\|alerts\|zones\|cases\|tracks&bbox=` | 200, 401, 403, 404, 413, 422 | No | — | — | `read` | — |
| RP-14 | `GET /api/v1/reports/shared` | Discover published reports explicitly shared with the current agency | `require("incident.view")` and RLS | UC-08 | `?cursor=&limit=&report_type=&status=` | 200, 401, 403, 422 | No | — | — | `read` | — |

### State rules

- **`report_status` (`DRAFT`, `PENDING_APPROVAL`, `APPROVED`, `PUBLISHED`; `fig5-23`):**
  - `[*]` -> `DRAFT` (`RP-02`, freezes `stats_snapshot` permanently; visible only to authoring agency).
  - `DRAFT` -> `PENDING_APPROVAL` (`RP-05`, blocked by `OD-03`).
  - `PENDING_APPROVAL` -> `DRAFT` (`RP-06`, Commander returns with mandatory `review_note`; `stats_snapshot` stays frozen).
  - `PENDING_APPROVAL` -> `APPROVED` (`RP-07`, Commander only, sets `approved_by`, `approved_at`; visible to all active incident agencies).
  - `APPROVED` -> `PUBLISHED` (`RP-08`, Commander only; terminal and immutable; unlocks sharing via `RP-09`).
  - **Rejected with `409`:** Editing commentary (`RP-04`) or submitting (`RP-05`) outside `DRAFT`; returning (`RP-06`) or approving (`RP-07`) outside `PENDING_APPROVAL`; publishing (`RP-08`) outside `APPROVED`; sharing (`RP-09`) before `PUBLISHED`; any state transition out of `PUBLISHED`.

---

## 11. Events (`events`)

Cross-cutting live-update channel (not a domain package). Owns `platform.incident_event_counters`, `platform.incident_events` (`MIG-01`), and `platform.outbox` (`MIG-02`). Serves real-time console updates and mobile offline catch-up across `UC-01`–`UC-14` (`FR-FC-05`, `IR-CM-02`, `NFR-PF-02`, `NFR-PF-04`, `NFR-PF-05`, `NFR-MT-04`, `DEC-08`, `B12`, `C2`).

| ID | Method and path | Purpose | Guard (permission + object checks) | Serves (UC / FR) | Request body or query (key fields with bounds) | Success and error codes | Idem. | Events | Job | Bucket | Blocked by |
|---|---|---|---|---|---|---|---|---|---|---|---|
| EV-01 | `GET /api/v1/incidents/{incident_id}/events` | One handler declaring both `200` media types in OpenAPI: `?since=` returns JSON `{events, next_since, resync_required}` whatever `Accept` says; otherwise `Accept: text/event-stream` streams SSE (heartbeat every 15 s, which also re-checks the session and the membership); anything else is 406 `not_acceptable` | Any signed-in staff user who may see the incident (`core.access.incident_member`: an active member agency, a historical incident's reader, or the platform admin); 404 `incident_not_found` otherwise. Membership is checked directly for event access. All seeded staff roles hold `incident.view` | UC-01..14, FR-FC-05, IR-CM-02, NFR-PF-02/04/05, NFR-MT-04 | SSE: `Accept: text/event-stream`, `Last-Event-ID?` header (digits, int64) or `?after=` (int64 >= 0); neither starts at the incident's head. JSON: `?since=` (int64 >= 0), `&limit=` (1..100, default 25, rule B3); `since` with `after` is 422 | 200, 401, 404, 406, 422, 429 (`rate_limited`, `too_many_streams`), 503 (`streams_full`) | No | Streams or pages the incident's events (incl. `resync.required`) | — | `read` (both), plus 5 streams per user and 200 per process | MIG-01, MIG-19 |

Note: `EV-02` is reserved (merged into `EV-01`).

### State rules

- **Per-incident cursor (`MIG-01`, `C2`, `B12`):**
  - Every visible state change increments `platform.incident_event_counters.last_seq` inside the same database transaction and appends an immutable `platform.incident_events` row, guaranteeing gap-free commit order.
  - Events carrying restricted audiences (authoring-agency draft `report.updated`, starting-Analyst `job.progress`, targeted `sos.raised` / `assignment.created`) are filtered per subscriber while still advancing `Last-Event-ID`.
  - If `Last-Event-ID`, `?after=`, or `?since=` precedes the retained event window, `EV-01` emits `resync.required` (SSE) or returns `resync_required: true` (JSON) so the client performs a full state refresh.
  - **Rejected with `422` / `429` / `503`:** Non-numeric or negative cursor (`422`); per-user open SSE stream limit exceeded (`429`); global SSE connection cap reached (`503`).

---

## Coverage by use case and screen

### Use cases (`UC-01` to `UC-20`)

| Use case | Endpoint IDs | Gaps or blockers |
|---|---|---|
| UC-01 Open an incident and bring in partner agencies | ID-16, INC-01..08, EV-01 | Support agency self-withdrawal blocked by `OD-11`; participating-agency rule `OD-27`; no self-join request flow for alt 3a (Open point #5). |
| UC-02 Upload imagery and run analysis | IMG-01..15, IMG-20..24, BLD-03, RD-05, EV-01 | Image GPS edit/exclude blocked by `OD-25` and `MIG-17`; per-session dedup `OD-29`; live stitching disabled (`OD-24`, `DEC-06`, replaced by `IMG-11`); `MIG-06`, `MIG-07`. |
| UC-03 Review building damage and restoration cost | BLD-01, BLD-04..16, EV-01 | Field responder grade proposal (`BLD-09`, alt 4a) blocked by `OD-26`; correction reason needs `MIG-09`; cost-profile role mismatch (Open point #1). |
| UC-04 Plan a rescue route for a vehicle | ID-32, RD-01..02, RT-01..05, EV-01 | None (synchronous pgRouting; `MIG-01`/`MIG-02` for dispatch events). |
| UC-05 Review a partially visible person detection | CS-01..03, IMG-07, EV-01 | Blocked by `OD-07`, `OD-27`, and `MIG-08` (no review columns or UPDATE RLS on `person_detections`). |
| UC-06 Turn a stationary track into an assistance case | CS-04..18, CIT-16, CIT-25, RT-01, EV-01 | Initial status (`DETECTED` vs `VERIFIED`) and `RESCUED` closed-state check governed by `OD-17`; participating-agency rule `OD-27`; `building_id` column guard `OD-33`; history trigger actor/note `MIG-15`. |
| UC-07 Respond to an Electrified Water alert | CIT-11..12, CIT-25, HZ-02..04, HZ-08..13, RD-01..02, RT-03, INC-30, EV-01 | Blocked by `OD-01` (responder RLS on hazard engine), `OD-02` (Analyst RLS on alerts), `OD-12`/`MIG-14` (flood photo link), `OD-18`, `OD-27`, `MIG-11` (overlapping reopen bug), and `MIG-16` (`hazards.location_error_m`). |
| UC-08 Generate, approve and share a report | RP-01..11, IMG-14, ID-16, EV-01 | Blocked by `OD-03` (Analyst draft edit/submit RLS), `OD-06` (job insert RLS for Commander/Agency Admin), `OD-27`, and `MIG-09` (commentary/review note). |
| UC-09 Carry out a mission in the field | ID-12..13, INC-14, INC-16, INC-18, INC-21, INC-23, INC-26, RT-05, CS-08..11, CS-14..17, CIT-11..12, CIT-25, HZ-02, RD-01, RD-04, BLD-09, EV-01 | Offline replay needs `MIG-03`; hazard report needs `OD-01`/`OD-12`/`MIG-16`; road observation side effects need `OD-30`; field building proposal needs `OD-26`; assignment response/case `building_id` guards need `OD-33`/`OD-34`/`MIG-16`. |
| UC-10 Submit and verify a citizen request | CIT-01..10, CIT-13..20, CIT-24, EV-01 | Blocked by `OD-09` (citizen creation), `OD-04` (Platform Admin unmatched requests), `OD-31` (hazard/road conversion RLS), `MIG-05` (OTP/sessions), `MIG-07` (quarantine uploads), and `MIG-16` (`rejection_reason`). |
| UC-11 Create and assign a mission | ID-19, ID-25, ID-28, ID-32, INC-13..22, INC-30, EV-01 | Mission cancel/decline transitions need `OD-28`; assignment response guard needs `OD-34`/`MIG-16`; history trigger actor/note needs `MIG-15`; assignment push needs `MIG-02`. |
| UC-12 Monitor the incident on the map | ID-14, INC-03, INC-09..12, INC-24, IMG-10, IMG-24, BLD-01, RD-01, CS-01, CS-04, CS-07, HZ-01, HZ-05, HZ-10, RT-03, RP-13, EV-01 | View preset needs `MIG-12`; live SSE needs `MIG-01`. |
| UC-13 Raise and respond to an SOS | CIT-11..13, CIT-25, INC-26..31, EV-01 | Offline SOS needs `MIG-03`; push delivery needs `MIG-02`; `location_error_m`/`resolution_note` need `MIG-16`. |
| UC-14 Record infrastructure assets and power state | HZ-05..10, EV-01 | Overlapping closure and hazard engine fixes in `MIG-11`; utility feed (`HZ-09`) needs `OD-37` and `MIG-18`. |
| UC-15 Find similar past incidents | RP-12, INC-01, IMG-07, BLD-04 | None (requires worker-populated `image_embeddings`). |
| UC-16 Manage agency users, teams and vehicles | ID-15, ID-19..34, CS-18..20 | Platform Admin team/vehicle management blocked by `OD-10`; invite/MFA/suspend-revoke flows need `MIG-04`. |
| UC-17 Block an abusive citizen account | CIT-21..23 | Blocked by `OD-05` (`MISSING PERMISSION`; Agency Admin vs Platform Admin RLS conflict) and `MIG-16` (`blocked_reason`/`blocked_at`/`blocked_by`). |
| UC-18 Manage agencies and their administrators | ID-16..19, ID-21, ID-23..24, ID-35 | Invite/MFA/suspend-revoke flows need `MIG-04`. |
| UC-19 Register and activate an AI model | IMG-16..19 | Active-model digest and metrics guard needs `MIG-10`. |
| UC-20 Configure compound-hazard rules | HZ-14..16 | None. |

### Screens (`w0`–`w9`, `m0`–`m5`, `c0`–`c2`)

| Screen | Endpoint IDs | Gaps or notes |
|---|---|---|
| `w0` Web sign-in | ID-01, ID-02, ID-05, ID-06, ID-07 | Needs `MIG-04`. |
| `w1` Incident list | ID-08, ID-14, ID-16, INC-01..03, INC-06..08, INC-30..31 | Needs `MIG-12` (`ID-14`). |
| `w2` Incident map (2D/3D) | ID-14, INC-03, INC-09..12, INC-24, IMG-01..15, IMG-20..24, BLD-01..12, RD-01..05, CS-01, CS-04, CS-07, HZ-01..08, HZ-10, RT-03, RP-12..13, EV-01 | `fig5-12` has no separate screens for imagery upload/jobs (`UC-02`), building damage review (`UC-03`), assets (`UC-14`), or similar incidents (`UC-15`); served as drawers/panels from `w2`. |
| `w3` Detection review | CS-01..06, IMG-07, EV-01 | Blocked by `OD-07`, `OD-27`, `MIG-08`. |
| `w4` Assistance-case view | CS-07, CS-10..18, CIT-13..18, INC-13, EV-01 | Also hosts the citizen-request verification queue (`UC-10`, not a separate screen in `fig5-12`); `OD-31`. |
| `w5` Route planner | ID-32, INC-13, RD-01..02, CS-07, CS-18, RT-01..04, EV-01 | None. |
| `w6` Response status board | ID-25, ID-28, ID-32, INC-13, INC-15..22, INC-24, INC-27..29, CS-07, CS-13, EV-01 | Needs `OD-28`, `MIG-15`. |
| `w7` Alert detail + persistent banner | HZ-10..13, HZ-03, HZ-05, HZ-08, RD-01..02, RT-03, EV-01 | Blocked by `OD-02`, `OD-27`, `MIG-11`. |
| `w8` Report workspace | RP-01..12, IMG-14, ID-16, EV-01 | Blocked by `OD-03`, `OD-06`, `OD-27`, `MIG-09`. |
| `w9` Administration | ID-15..35, IMG-16..19, HZ-14..16, BLD-13..16, CIT-19..23, CS-18..20 | Blocked by `OD-04`, `OD-05`, `OD-10`, `MIG-10`, `MIG-16`. |
| `m0` Mobile sign-in | ID-01..04, ID-08, ID-12..13 | Needs `MIG-04`. |
| `m1` My missions | INC-14, INC-16, INC-21, INC-30..31, EV-01 | Needs `OD-34`, `MIG-01`, `MIG-03`, `MIG-16`. |
| `m2` Mission detail and route | INC-16, INC-18, INC-23, CS-08, RT-05, HZ-10, EV-01 | Needs `MIG-01`, `MIG-03`, `MIG-15`. |
| `m3` Case update | CS-08, CS-10..11, CS-14..18, CIT-11..13, CIT-25, EV-01 | Needs `OD-17`, `OD-33`, `MIG-03`, `MIG-07`, `MIG-15`. |
| `m4` Field report | CIT-11..12, CIT-25, HZ-02, RD-01, RD-04, CS-09, BLD-01, BLD-09, EV-01 | Blocked by `OD-01`, `OD-12`, `OD-26`, `OD-30`, `MIG-03`, `MIG-07`, `MIG-14`, `MIG-16`. |
| `m5` SOS | CIT-11..12, CIT-25, INC-26..27, EV-01 | Needs `MIG-02`, `MIG-03`, `MIG-07`, `MIG-16`. |
| `c0` Phone and one-time code | CIT-01..05 | Blocked by `OD-09`, `MIG-05`. |
| `c1` Request form | CIT-04, CIT-06..08, CIT-24 | Needs `MIG-03`, `MIG-05`, `MIG-07`. |
| `c2` Request status | CIT-09..10 | Needs `MIG-05`, `MIG-16`. |

---

## Open points

1. **Cost profile editing role mismatch (`BLD-15`, `BLD-16`):** `FR-DC-09` names Commander as the actor, whereas reference seed grants `cost.edit_profile` to Analyst and Platform Admin, not Commander (`database/seed/01_reference_data.sql:48-57`). This catalogue follows the database permission `cost.edit_profile`.
2. **Cross-agency `reports_approve` RLS (`RP-06`–`RP-08`):** Once a report is `APPROVED` or `PUBLISHED`, any participating agency's Commander passes `reports_approve` RLS (`database/schema/15_security.sql:676-678`). The API service layer enforces authoring-agency ownership; confirm whether `15_security.sql` should also be tightened.
3. **Missing column guard on `notifications_mark_read` (`INC-31`):** `notifications_mark_read` allows updating any column on own notifications (`database/schema/15_security.sql:656-657`). The API restricts updates to `read_at`; confirm whether a column guard belongs in `15_security.sql`.
4. **`citizen_request_status` `VERIFYING` and `VERIFIED` vs `CONVERTED` (`CIT-16`):** `01_types.sql:73` defines six values including `VERIFYING`, `VERIFIED`, and `CONVERTED`, but no UC specifies a separate claim step or distinguishes `VERIFIED` from `CONVERTED` (`database/schema/05_citizens_media.sql:36`). Clarify whether a `POST .../claim` (`RECEIVED -> VERIFYING`) endpoint is wanted.
5. **AoI overlap "join existing incident" flow (`INC-02`):** `UC-01` alt 3a offers to join an overlapping active incident, but `FR-AC-04` and `incident_agencies_lead_manage` allow only the lead agency to invite partners (`database/schema/15_security.sql:400-406`). Clarify whether `INC-02` `409` simply returns the overlapping incident/lead agency contact or needs a join-request workflow.
6. **Unmatched citizen request resolution (`CIT-20`):** `FR-FC-12` shows unmatched requests (`incident_id IS NULL`) to Platform Admin without specifying exact actions (`database/schema/05_citizens_media.sql:30`). `CIT-20` proposes `ASSIGN_INCIDENT` and `REJECT`; confirm with owner alongside `OD-04`.
7. **`buildings.footprint` geometry mismatch (`BLD-02`, `BLD-03`):** `06_buildings_cost.sql:9` defines `Polygon`, whereas `fig5-14` shows `MultiPolygon` (`docs/documentation/chapter5/figures/src/`). Importers must split OSM/Overture multipolygons or migrate the column.
8. **`v_incident_damage_summary` ignores `UNCLASSIFIED` (`BLD-12`):** `13_views.sql:16-27` counts only the four graded states plus `NULL`, and `01_reference_data.sql:100-101` omits an `UNCLASSIFIED` repair ratio . `BLD-12` must query `buildings`/`building_assessments` directly to include `UNCLASSIFIED` and AI-vs-confirmed counts (`FR-RP-09`).
9. **Facility capacity updates (`CS-19`, `CS-20`):** Hospitals are non-user stakeholders (report, chapter 3) and `facilities_manage` RLS restricts edits to `team.manage` (`database/schema/15_security.sql:547-551`). Confirm whether Agency Admin (`team.manage`) owns capacity updates or whether Commanders/Analysts also need access.
10. **Runtime editing of `view_presets` (`ID-14`):** `DEC-12` (`docs/DECISIONS.md:18`) and `docs/DATABASE.md:39` specify role/agency presets, with no UC for runtime editing. Confirm whether presets are read-only seeded data (`ID-14`) or also need Platform Admin `PATCH` endpoints.
11. **`UC-06` duplicate-person suggestion contract (`CS-06`):** `fig5-17` shows the API suggesting an existing citizen request instead of creating a new case from a track (`docs/documentation/chapter5/figures/src/`). `CS-06` uses `409 Conflict` with candidate IDs unless `force_create = true`; confirm if `200` preview is preferred.

### RD-01 to RD-05 implementation

Road reads use a viewport, a bounded nearby point search or keyset pagination.
Observation times in the future are refused. Late samples stay in history and
cannot change current costs. A hazard closure returns 409. OD-30 is pending,
so only participating staff with hazard.report, analysis.run and route.plan
can submit an observation. Other reporters receive 403
`road_effects_owner_required` before any row is inserted.

RD-05 takes a caller-owned accepted BASE_MAP_IMPORT intent for this incident,
defaulting to the most recent one. The write bucket and server-wide heavy job
limit both apply. A missing source returns 409. The worker accepts normalized
OSM or Overture GeoJSON for an empty incident graph.

### HZ-01 through HZ-09 under current policies

The hazard and asset APIs accept GeoJSON inside the incident area. Hazard
reports require a location error of at least 0.01 metres. The first supported
attribute is water_depth_cm. OD-01 keeps responder evaluation behind a 403
hazard_engine_owner_required. A participating analyst can report and evaluate
in one transaction. OD-12 keeps photo attachments behind a 403
hazard_media_owner_required. Neither refusal leaves a partial hazard.

The utility integration always returns 403 utility_owner_required until OD-37
authorizes operator access and replay persistence. A separate IP bucket
limits attempts to 60 per minute. No operator is accepted or trusted yet.

### HZ-10 through HZ-13

Alert detail includes source identifiers, power states, a flag for assets
treated as energized, minimum source separation in metres when available,
and segments closed by this alert. An acknowledgment only accepts ACTIVE.
Resolution accepts ACTIVE or ACKNOWLEDGED and records the caller, outcome
and note. The response counts segments reopened after overlap checks.

### RT-01 through RT-05

Origin and destination must lie in the incident and snap to a node within
500 metres. Specify a vehicle or an own-agency mission with one unambiguous
assigned vehicle. A missing depth limit permits no water. Blocked and
hazard-closed edges are never used. Route confirmation recomputes the chosen
rank while holding locks on the supplied edges. If it no longer matches,
the write returns 409. The assigned-route read excludes declined and
released responders. An empty plan includes up to 100 incident blockers.

### Rule administration

Secondary operands must be distinct asset or hazard type codes matching the
operand kind. ROAD accepts only ANY. The warning template supports {street}.
Changing the primary type or operand kind requires creating a new rule.
Only platform administrators with rule.manage may change or deactivate rules.

### CS-01 through CS-05 under current policies

Review returns detection_review_owner_required until OD-07. Detail returns
the image identifier and bounding box. Use the authorized original for local cropping. No second private object is stored.
Track detail returns the latest 200 non-rejected detections in time order
and at most 10 nearby request IDs already visible under the caller's RLS.
The provisional stale interval is five minutes.

### CIT-01 through CIT-05

The OTP exchange returns a bearer token and expiry for an existing unblocked
account. After successful phone proof, a new number receives 403
citizen_registration_owner_required pending OD-09. The citizen profile
returns language and verification time only. It accepts only a language edit.

### Citizen intake implementation (6.3)

CIT-06 to CIT-10 and CIT-24 use the citizen connection. The server matches by location.
An unmatched submission remains visible to its author. The status read includes the rejection
reason. Delivery of a separate rejection notification is pending a citizen messaging provider.

CIT-13 signs an RLS-visible accepted object for 60 seconds and sets Cache-Control to private,
no-store. CIT-14 to CIT-18 use staff sessions and case.verify. A reviewer may choose NEW_CASE
(CONVERTED), LINK_CASE (VERIFIED, only an open case with no existing link), reject with
a reason, or mark an earlier original in the same incident. Duplicate candidates cover the
ten most recent earlier requests of the same type within 50 metres. HAZARD and ROAD_OBSERVATION
return 403 citizen_conversion_owner_required pending OD-31. CIT-19 and CIT-20 return
403 unmatched_owner_required to a platform administrator pending OD-04.

CIT-21 to CIT-23 use the admin budget. Agency staff receive permission_denied. The platform
administrator receives citizen_moderation_owner_required (403) pending the OD-05 grant.
These calls never look up citizen identity, disclose history, or change an account.

### Assistance cases and receiving facilities (6.5)

CS-06 to CS-20 use server-side incident scope. A human explicitly converts a track after
reviewing its evidence. Nearby open cases within 50 metres require force_create. Force
never bypasses an existing track link or permits a track with only rejected detections.
Track age beyond five minutes marks the last known position as outdated. This threshold
is provisional. The separate detection review write still awaits OD-07.

A field report, detail edit, START triage, progression and timeline append require an
Idempotency-Key. Staff can edit people count, location and accuracy, receiving facility
and, for a verifier, building. Source links are established at creation or in citizen
review. CS-17 LOCATION requires a location point. RESCUED closes the case under OD-17
and permits only subsequent TRANSPORTED with a receiving facility. CS-18 orders by
distance in metres when near is present. Agency administrators manage their agency's
facilities and platform administrators can select an agency.

IMG-01 to IMG-03 and IMG-06 to IMG-09 use the incident-scoped capture inventory.
Session detail includes the count of validated, missing-GPS and excluded images, raster
count and duplicates from the caller's upload intents. Downloads are opt-in, restricted
to the selected raw image and expire after 60 seconds. GPS correction and exclusion return
403 image_update_owner_required until OD-25 is approved.

IMG-16 to IMG-19 return the model digest and metrics without the object key. Weights
are relative models/ keys ending in .onnx, supplied with a lowercase SHA-256 digest.
The registry accepts up to 100 named, finite numeric evaluation scores. Replacing a
digest clears previous scores unless the request includes replacement metrics. Atomic
activation serializes by task. Reactivate a prior complete version to roll back.

IMG-12 through IMG-15 expose the durable worker queue. Submission and retry use the
write rate limit in addition to the server-wide heavy queue limit. This first ANALYZE
path accepts one DAMAGE_CLASSIFICATION task and a post-event session with a registered
orthomosaic. A before/after model, STITCH and unpromoted tasks are unavailable.
The 202 receipt names the status URL. A retry creates a new job linked to the failed row.

### Building decisions and costs (8.6)

BLD-01 to BLD-16 use the incident read and write budgets or the profile admin budget.
Footprints must be valid polygons of 1 to 1,000,000 square metres inside the incident.
The GeoJSON export returns an application/geo+json FeatureCollection object with up to 5,000 features. Each feature has a string id, geometry and a category property.

The import path requires an accepted BASE_MAP_IMPORT intent and normalized GeoJSON
features with string identifiers. The worker clips footprints to the incident and keeps
single polygons. Before/after imagery returns the newest intersecting frame per phase.

Only pending assessments can be reviewed. Corrections and rejections require a reason.
An optional profile on review requests an estimate. An unavailable estimate leaves the
review intact and returns a null estimate. Explicit computation returns 409 if the
confirmed grade, floors, rates or ratio cannot yield a bounded cost. Snapshots preserve
the rates, currency, source and floor assumption. BLD-09 returns the explicit OD-26
refusal without creating a field proposal.

### Precomputed products and map exports

IMG-11 queues a hash check against the requesting analyst's accepted upload. A GeoTIFF must match the supplied rectangular WGS84 extent. A 3D Tiles ZIP must contain a tileset and its self-contained GLB files, stored without compression. Mesh bounds are supplied by the producer. The worker publishes the layer only after registering the product. IMG-10 signs download links for 60 seconds for incident-scoped objects. RP-13 returns feature identifiers, geometries and categories only. Narrow the bounding box if a result exceeds 5,000 features, 100,000 points or 5 MiB.

### Report generation and PDF availability

RP-02 takes a single PostgreSQL snapshot. Its building inventory includes unclassified footprints and separates pending proposals from current human decisions. The period filters assessment and case creation times. Zone filters apply to buildings and cases. Mission reports add mission status to the incident totals. Costs use the latest estimate per current assessment, grouped by currency. Models are incident-wide within the period, limited to the first 100 distinct versions in name order.

RP-10 uses the account write budget and the shared queue limit. Until OD-06 changes processing_jobs_request, only a participating report generator with analysis.run can enqueue. Other participating report generators receive 403 report_queue_owner_required. The worker requires DejaVu Sans on Linux. It renders summary bars, figures, model versions, commentary and the review disclaimer. Geographic map rendering remains outstanding. RP-11 signs only a key scoped to the incident and report for 60 seconds.

### Report decisions and sharing

Only participating commanders of the authoring agency can change a draft under the current grants. RP-04 and RP-05 return 403 report_draft_owner_required to authors who need OD-03. Edits, submission, return, approval and publication invalidate the prior PDF. Return requires a review note. Sharing accepts up to 20 distinct active agencies after publication. Recipients can read the shared report without joining the incident.

### Visual similarity

RP-12 returns incident IDs and cosine similarity from the active embedding model. Supply an image or a building, never both. A scene query compares only scenes and a building crop compares only crops. Missing or excluded sources return 404. Only visible historical incidents qualify. The API and worker default RV_EMBEDDINGS_ENABLED to false and the switch expires on 30 June 2027. Disabled requests return 409 task_disabled. For IMG-12 EMBED with tasks [IMAGE_EMBEDDING], omit building_id to encode eligible scene frames. Supply one building_id to encode its bounding window on the latest covering post-event orthomosaic in session_id. The worker verifies the source digest, requires complete coverage and a window at most 1024 pixels on either axis, and removes the temporary object after inference. The result is a BUILDING_CROP vector with a model-pinned inference run. Only an explicit RP-12 request compares it to historical building vectors.

### MFA sign-in sequence

Enrolled users receive only challenge_token from ID-01. Submit the challenge to ID-02 once. Restart ID-01 after an incorrect or expired proof. Unenrolled privileged accounts receive 403 mfa_enrollment_required on operational calls until ID-10 and ID-11 complete. ID-08 exposes mfa_enabled. Recovery codes are sixteen lowercase hexadecimal characters.

### Report revision preconditions

RP-03 and all report detail responses expose an opaque revision. Send this 64-character lowercase hexadecimal value in X-Report-Revision on RP-04 through RP-09. The console always supplies it. Older clients may omit it. The service checks authorization first, locks the row, then compares the current report and ordered recipient set. A mismatch returns 409 conflict without a write or event. Reload and review before retrying.

### Model review preconditions

For IMG-19 the console sends the opaque revision returned by IMG-16 in X-Model-Revision. The server checks it after locking the task and candidate and before deactivating the current model. Any evidence change invalidates review, returning 409 conflict. Older clients may omit this header. The response never exposes the weights location.

### IMG-10 mask provenance

Existing DAMAGE_MASK, CHANGE_MASK and FLOOD_MASK products include nullable provenance. A successful producing run, a valid recorded model digest, an incident-matched job and a source raster in the same incident are required. The evidence includes run_id, source_raster_id (post-event input), task, model_name, model_version and the digest recorded during inference. Never infer provenance from the currently active weights. The classifier contract returns bounding boxes and class probabilities. Pixel masks require a separate model producer.
