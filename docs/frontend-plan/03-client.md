# 03 · Shared client, identity and live state

Use the [source key](README.md) and [register](01-operations.md). Examples below specify implementation work. The workspace generator lives in `frontend/tooling/scripts/generate-api.ts`. Validate it against merged contracts before extending a wrapper. See [09](09-fix-roadmap.md) for the drift and subscription fixes.

## Contract boundary (C1, C2, C4, W4, X1)

1. Pin openapi-typescript and openapi-fetch in the workspace. Make `pnpm generate:api` deterministic against the **merged** `contracts/openapi.json` without network access. Commit generated types under `packages/api/src/generated`. Type each endpoint wrapper by path, method, parameters, content type and response status. Separate 204, JSON, binary, problem and streaming readers. Do not infer all errors from OpenAPI's 422 shape.
2. Generate pure types, Zod event validators and a problem-key union in `packages/contracts`. Test every event fixture against its version. Keep formatting, dates, coordinates and bounding math pure in `packages/utils`. Inject base URL, credential adapter, abortable transport, timer and streaming support from each app. Export typed hooks and key factories through the api entrypoint. Apps never import the transport.
3. In the frontend test script regenerate into a clean temporary directory and diff all outputs, including missing and extra files. Fail on differing methods, key headers, event payload versions, unhandled codes, missing translations or app type errors. Keep the prior queued payload fixtures and compile both apps. Compare actual responses through Caddy, including malformed JSON, 204, 422 and a non-JSON gateway failure. Surface errors through route and widget boundaries with a retry action, update time and safe correlation reference.

## Identity and privacy (W11, W12, M4)

- **Web.** ID-01 with email, password, `client_type=WEB` and optional device info. Use same-origin credentials through Caddy. The server sets `__Host-rv_session` (Secure, HttpOnly, SameSite=Lax, path /). Browser login and cookie writes need the console Origin and `Sec-Fetch-Site: same-origin`. Let the browser supply both. No client CSRF token, bearer injection, cross-origin dev bypass or Web Storage credentials. Rehydrate from ID-08, return to sign-in on expiry, and clear state on ID-04 or password-change sign-out (S `identity/router/__init__.py:50–74,103–118,143–171,196–234,296–303`, `core/auth.py:3–11,133–153`).
- **Staff Expo.** Use ID-01 MOBILE, `Authorization: Bearer <access_token>`, SecureStore for session secrets and expiries. Serialize ID-03 refresh with the refresh token. Atomically replace the credential pair, release waiting reads once and retry only replay-safe requests. Never loop on refresh or retry a human decision silently. Handle rejected rotation with reauthentication (same router:65–83,146–155,216–222, S roadmap:91).
- **Staff MFA (#90).** ID-01 may return only challenge_token. Never enter the app on a challenge. Restart login after failed verification because the challenge is consumed before code checking. Hold it in memory, call ID-02 with kind TOTP and six digits or RECOVERY and 16 lowercase hex characters, then install the resulting session. Web verification also checks same origin. If ID-08 shows mfa_enabled false for PLATFORM_ADMIN, AGENCY_ADMIN or COMMANDER, restrict navigation to profile read, ID-10 setup, ID-11 six-digit confirmation and logout. Handle mfa_enrollment_required the same way. Render the provisioning URI locally, show recovery codes once, never cache either and reload ID-08. Test both invalid and consumed codes (M identity/router/__init__.py:66–85,127,235–236,334–360, core/auth.py:183–196, identity/service/mfa.py:74–87,106–119, contracts/problems.json:637–657).
- **Citizen Expo.** CIT-01 takes E.164 phone (plus, nonzero first digit, 7–15 digits) and ar/en. CIT-02 takes challenge_id, same phone and six ASCII digits. Clear proof immediately. Store only the returned citizen bearer and expiry in its own namespace. Load CIT-04, update language with CIT-05, sign out with CIT-03. Repeat proof on expiry. Handle blocked, invalid, registration-required and SMS failure distinctly (S `citizens/schemas.py:14–49`, `citizens/service.py:64–106`, catalogue:597–602).
- On logout stop tracking, close streams, cancel in-flight work, revoke devices and sessions while credentials are available, and purge account SQLite rows, files, image caches, query data and secrets even if revocation fails. Report failed remote sign-out. Reject late responses from the old session generation. Never log tokens, user text, location, images, signed URLs, OTPs or invite links. No secrets in Vite or EXPO_PUBLIC settings. Render content as text under strict CSP, validate deep links, restrict media origins and strip credentials from object requests. Never interpret a preset or map label as executable content.

## Reads, writes and problems

Use TanStack Query keys comprising channel, actor, agency, incident, resource, filters, viewport and selection. Do not include credentials. Use infinite queries for `Page`, returning `items` and nullable `next_cursor`. Send the opaque signed value unchanged as `cursor` (max 2048), `limit` 1–100, default 25. Reset on scope, filter or sort change. Restart from page one on `invalid_cursor`. Do not synthesize offsets or issue detail calls per row (S `core/pagination.py:1–15,52–98,221–266`, P:553). Use list summaries until selection. Disable duplicate submissions, await results and invalidate affected lists and detail on confirmed writes. No optimistic safety changes.

Parse `application/problem+json` by status and catalogued code, validate `message_key` against generated `errors.<code>`, localize in both languages, and retain correlation_id for support. Map up to 50 validation `errors[].loc` and `type` entries to existing fields, with a form summary for unknown paths. Preserve inputs. Unknown codes and non-API failures use a translated generic failure. Never display raw exception text or invent a policy cause for a 404 (S `core/errors.py:3–7,121–143,187–198`). See [refusals](05-gaps.md).

Budget requests by account and bucket. S `core/ratelimit.py:1–28,113–141` gives these starting limits per minute unless stated.

| Scope | Buckets |
|---|---|
| Address | shared 600 except reserved SOS, auth_login 10, auth_refresh 60, auth_token 10, reset_request 5/hour, otp_send 10/hour, otp_verify 60, citizen_upload 60, citizen_read 300, citizen_write 60, utility_feed 60 |
| Staff account | read 300, write 60, position 30, upload 30, admin 30 |
| Reserved SOS | sos 120/address and 10/account |

On 429 `rate_limited` use `Retry-After` seconds as a minimum, pause the affected queue, show a countdown and add jitter. Recheck subsequent limits. Back off on missing headers and honor server delays on busy responses. Keep SOS independent. Never count a delayed write as sent (S `core/errors.py:80–85`, `core/passwords.py:129`, P:812, `incidents/router/field.py:17–22`).

## EV-01 and cache invalidation

Share one connection per principal, agency, channel and incident across active consumers, including m5 without an open route. A child query denial must stay local unless the session or incident itself has lost authority. Use a streaming adapter supporting headers, abort and incremental UTF-8 parsing on both platforms. Test on actual Expo development builds. Fall back to bounded authorized catch-up if streaming is unavailable.

1. Send `Accept: text/event-stream`. Without a cursor the server starts at head. Open before requesting snapshots and buffer invalidations while loading. Process open and heartbeat comments with IDs, blank-line boundaries, multiline data and server retry hints. Resume with decimal `Last-Event-ID` or `after`. The header wins. Keep 64-bit cursor precision with lossless parsing and decimal storage (S `events/router.py:33–54,83–127`, `events/stream.py:151–196`, `events/schemas.py:21–22,94–102`).
2. Check incident_id, id, type, schema_version, occurred_at, correlation_id and payload before applying. Deduplicate by incident and id. Persist only after invalidations are scheduled safely, keeping buffered events ordered. On interruption use capped exponential backoff with jitter, reconnect on foreground or restored network, and stop on revoked access. Quarantine unsupported versions, mark stale and reload authoritative data.
3. For JSON use `?since=<cursor>&limit=25` without after. Apply events in order, advance to `next_since` even across hidden events, continue full pages, then stream from that cursor. Never infer missing data from a sequence gap. For `resync_required` or `resync.required` clear scoped snapshots, buffer from returned next_since and rebuild before declaring live. Do the same on interrupted hydration (S `events/service.py:42–62`, `events/router.py:104–125`, E:1–90,911–930).

Each name below has schema version 1. E lines identify payloads. Groups are client-side invalidation rules, never extra server subscriptions or guarantees of delivery.

| Group | Event names | Refresh | E lines |
|---|---|---|---|
| Scope | incident.updated, participation.changed, zone.changed | list, membership, incident, zones. Suspend writes and purge revoked data | 485,641,881 |
| Mission | mission.created, mission.updated, assignment.created, assignment.responded | board, detail, my missions, history, inbox | 591,610,258,283 |
| Field | position.updated, sos.raised, sos.acknowledged, sos.resolved | coalesce latest positions by viewport, immediately refresh SOS | 670,843,824,862 |
| Cases | case.created, case.updated, case.closed, citizen_request.received, citizen_request.updated | case detail, timeline, staff intake and counters | 336,355,317,374,398 |
| Danger | hazard.reported, hazard.updated, asset.updated, alert.raised, alert.acknowledged, alert.resolved | hazard, asset, alert banner and road overlays | 447,466,239,171,152,190 |
| Routes | road.condition_changed, roads.closed, roads.reopened, route.planned, route.invalidated | roads, alternatives and assigned route. Stop invalid guidance immediately | 719,737,756,799,780 |
| Analysis | job.progress, job.finished, layer.available, assessment.reviewed, cost.estimated | jobs, layers, detections, tracks, building detail, summary and estimates | 536,508,560,214,422 |
| Reports | report.updated | list, detail, PDF readiness | 689 |

A position event carries user_id (E:670–688). Refresh bounded latest data in batches. Never derive coordinates from an event ID. Reconcile on focus even when the stream appears healthy.
