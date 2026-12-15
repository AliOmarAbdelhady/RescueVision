# Security and rate limits

RescueVision holds the locations of people who need help, of responders and of hazards. A leak or a wrong permission can put lives at risk, so security is built into the core first (roadmap phase 2) and checked by tests on every endpoint, not reviewed at the end. Every security-relevant PR names the OWASP ASVS 5 and API Top 10 controls it covers (T6).

## Two walls for every request

1. **Application wall:** `require("permission")` on the route, then object checks in the service (incident membership, own agency, own mission, authoring agency, allowed state transition). Deny by default (B4).
2. **Database wall:** the transaction sets `app.set_session_user()`, and RLS filters every row and blocks every write the policies do not allow (D-04). Column guards stop forbidden field changes.

Both must deny. Where the database wall is known to be too open, a test proves the application wall holds until the owner fixes the policy:

| Policy (`15_security.sql`) | Too open because | Decision |
|---|---|---|
| `compound_alerts_engine`, road segment writes | analysts can resolve alerts and reopen roads | OD-02 |
| `agencies_own_update` | an agency admin can change their agency's type | OD-36 |
| `reports_approve` | any `report.approve` holder of any participating agency can approve | OD-36 |
| `report_shares_share` | an unpublished report can be shared | OD-36 |
| `notifications_mark_read` | other columns of the notification can change | OD-36 |
| `mission_assignments` guard | allows assignees only `response`, so the new decline reason columns are refused | OD-34 |
| `assistance_cases.building_id` | a `case.verify` holder can point it at another incident's building | OD-33 |
| every incident write policy using `app.visible_incident_ids()` (`zones_write`, `missions_manage`, `hazards_report`, ...) | the function includes historical incidents, so any agency's role holder can write into a historical reference incident | OD-43 |
| `missions_assignee_update` through `app.my_mission_ids()` | a responder who declined the assignment can still update the mission | OD-43 |

## Sign-in and sessions

| Topic | Design |
|---|---|
| Passwords | Argon2id through `pwdlib`, at least OWASP's 19 MiB memory, 2 iterations, parallelism 1; hashing in a thread so the event loop never blocks; rehash on sign-in when parameters change. Minimum 12 characters, checked against a common-password list. |
| Sign-in lookup | `app.get_login(email)` (existing, already limited to `rescuevision_app` by `15_security.sql:264`; the only way to read a hash). Same error and similar timing for an unknown e-mail and a wrong password. |
| Lockout | Counters in `platform.user_security`: progressive delay (no wait for the first three failures, then 0.5 s doubling to at most 8 s before the 401 is sent), then a 15-minute lock after 10 failures with no gap of an hour; while locked, failures do not extend the lock and a correct password does not lift it. Per-IP limits on top, so an attacker cannot lock a commander out for long during a disaster. |
| Tokens | 32 random bytes, sent once, stored only as SHA-256 with a server pepper (NFR-SC-01). Format `<session id>.<secret>` so lookup is by ID; the hash comparison happens in SQL, which is safe because the hash is of a 256-bit secret. Sessions live in `platform.staff_sessions` (MIG-04). |
| Web | Cookie `__Host-rv_session`: `Secure`, `HttpOnly`, `SameSite=Lax`, `Path=/`, and **no `Domain` attribute** (the `__Host-` prefix requires it). Idle expiry 30 minutes that slides on every authenticated request (`platform.resolve_session`, NFR-SC-04), absolute expiry 12 hours. No tokens in browser storage (W11). |
| Mobile | Short-lived access token (15 minutes) and a rotating refresh token, both in SecureStore (M4), sent as `Authorization: Bearer`. Reusing an old refresh token revokes the whole session family. Refresh life covers a shift (for example 24 hours) so a phone that was offline can still send its queue. |
| Revocation | Sign-out, suspension and password change revoke sessions at once; the next request is 401, and open SSE streams close at the next re-check. |
| Invitations and resets | Single-use tokens (hashed) with expiry, by e-mail through `platform.accept_invitation` and `platform.reset_password`; the account becomes `ACTIVE` only when the invited user sets a password; a reset revokes every session. |
| MFA (OD-19, step 10.1) | TOTP (RFC 6238), each time step usable once, secret encrypted at rest, recovery codes hashed. Required for platform admins, agency admins and commanders. Between the password and the code the user holds a short `MFA_CHALLENGE` token (5 minutes, single use), not a session. |
| Citizens | Phone number and a 6-digit one-time code by SMS: stored as an HMAC, valid 5 minutes, 5 attempts, at most 3 sends per phone per 15 minutes and 10 per IP per hour, compared in constant time. Citizens get their own session on the `rescuevision_citizen` role and can reach only their own requests and photos. SMS codes are never used for staff. |

### As built (step 2.2)

- `core/tokens.py`: tokens are `<row id>.<secret>`, the secret 32 random bytes (43 URL-safe characters); the database keeps `HMAC-SHA256(RV_SESSION_TOKEN_PEPPER, secret)`. Anything that is not exactly that shape is refused before any query.
- `core/passwords.py`: Argon2id (19 MiB, 2 iterations, parallelism 1) in a worker thread, at most `RV_PASSWORD_HASH_CONCURRENCY` (4) at once. At most 64 requests wait for a slot, each for at most 5 s; beyond that the answer is 503 `busy` with `Retry-After: 2` (B13). Policy: 12 to 128 characters, at least 4 different characters, and not one of the 1,191 printable passwords of 12 characters or more in the NCSC list of the 100,000 most-used breached passwords (`core/common_passwords.txt`). A stored hash with older parameters is replaced at the next sign-in; an unknown e-mail or an unusable stored hash is checked against a dummy hash, so every failure costs one Argon2id check.
- Answers: unknown e-mail, wrong password, and a locked account with a wrong password: 401 `invalid_credentials`. Only with the right password: 403 `account_locked` or `account_inactive`. No transaction is open while a password is hashed; failures are committed before the answer.
- The progressive delay (none for three failures, then 0.5 s doubling to 8 s, staying at 8 s) is counted per e-mail in memory (`core/throttle.py`, keyed by a peppered hash, at most 50,000 addresses, one hour window) and is the same for unknown, inactive and active accounts, so its length reveals nothing. A right password clears it. The lockout itself (10 failures, 15 minutes) is counted in the database, for active accounts only: failures on an invited or suspended account are audited but never lock it, so nobody can lock an invitation before it is accepted.
- `core/auth.py`: a bearer header opens only a mobile session and the cookie only a web session; a malformed bearer header is 401 even next to a valid cookie. Session resolution commits on its own before the profile and permissions are read under the user's RLS identity.
- Web sign-in is itself a cookie-setting request, so it needs the console origin too (login CSRF).
- Password-reset requests answer 202 with no body at once and do the work after the response, so neither the answer nor its timing tells whether the account exists. The work runs as an app-owned job (`core/background.py`: at most 100 at once, 30 s each, failures logged, cancelled at shutdown), not as a Starlette background task, which would hold the connection and so show its duration to the next request on it. The e-mailed link carries the token in the URL fragment (`/reset-password#token=`), which browsers never send to a server.
- A password change (PATCH `/me`) needs the current password and ends every session of the user, including the current one (`signed_out: true`). A wrong current password counts as a failed sign-in (audited with `reason: wrong_current_password`, the same delay and lockout), and a lockout reached this way ends every session of the user (401). A current password without a new one is 422 `new_password_required`.
- Every string in a request body is free of ASCII control characters (`core/inputs.StrictInput`), so no NUL byte reaches PostgreSQL; e-mail addresses need a domain with a dot. Names and phone numbers are trimmed; a blank name is refused, a blank phone clears it, and a phone needs a digit.
- If the user is suspended after their session was resolved, a profile change, password change or sign-out everywhere answers 401 and changes nothing (the update returns the stored row, or nothing under RLS).
- Every response carries `Cache-Control: no-store` unless its route sets its own (`RequestContextMiddleware`); Caddy sets it too.
- Accepted: presenting a web token as a bearer header is refused (401), but session resolution has already moved that web session's idle deadline. Whoever holds the token could move it by using the cookie anyway, so this gives nothing away; checking the kind inside `platform.resolve_session` would need a new migration for no security gain.

### First administrator and staff management (step 3.1)

Run `rescuevision-admin invite-platform-admin --email ADDRESS --name NAME` in a private owner terminal with `RV_ADMIN_DATABASE_URL` (a postgresql+asyncpg owner DSN), `RV_SESSION_TOKEN_PEPPER` and `RV_CONSOLE_ORIGIN`. Keep the owner DSN out of the API and worker environments. Use the console origin and pepper configured for the API. Disable terminal recording and keep the one-time link out of logs.

The command creates an invited platform admin or replaces a seeded placeholder. It refuses other roles, deleted users and accounts with usable passwords. It replaces unused INVITE tokens, stores only a keyed digest for 72 hours and records INVITATION_SENT before printing the link once. Use password reset for existing credentials. Staff invitations and resends use the API after bootstrap.

Only the user, a manager in scope or a platform admin can see contact details and last sign-in. Agency administrators cannot change agency type or activation (OD-36). The owner still needs to decide whether deactivation should prevent staff sign-in.

### Agency resources (step 3.2)

The API enforces the existing OD-10 boundary. A user must have `team.manage` and an agency to make changes. Shared incident participation allows reads of partner resources. Managers cannot attach a partner team to a vehicle or add a partner responder to their team. A hidden resource yields 404. A visible team or vehicle owned by another agency yields 403 on writes. Lists use the read bucket and writes use the admin bucket.

### Incident writes (step 3.3)

OD-43 remains open at the database layer. The API checks live participation and rejects historical writes. Only an agency commander can declare an incident for their own agency. An invitation response checks the invitation itself because the agency has yet to join. A participating lead may invite or withdraw support. OD-11 still prevents a support agency from withdrawing itself. Zone mutations include the incident ID in their predicates and require valid geometry covered by the incident area.

## CSRF and browser rules

Cookie-authenticated writes (POST, PATCH, DELETE) must carry an `Origin` that matches the configured console origin and a `Sec-Fetch-Site` of `same-origin`; otherwise 403. Bearer-token requests are not cookie-based and skip this check. CORS allows only the configured origins. Caddy sets HSTS, a strict CSP, `X-Content-Type-Options: nosniff`, a frame policy and `Cache-Control: no-store` on API responses (B14).

## Utility feed (HZ-09)

Power companies push asset power states (IR-SW-04) without a user session. Each operator has a key ID and a shared secret (stored as a secret file, X4) and is bound to the assets it owns.

- Header `RV-Signature: keyId=<id>, ts=<unix seconds>, sig=<hex HMAC-SHA256>` over `ts + "." + method + "." + path + "." + sha256(body)`.
- Refused (401) when the key is unknown, the signature does not match (constant-time compare), or `ts` is more than 5 minutes from the server clock. Each `(keyId, sig)` is remembered for 10 minutes (the signature covers `ts`), so a replay is refused with 401. An inactive operator key is refused with 401.
- An update for an asset the operator does not own is 403. Unknown power state stays unknown and counts as energised (NFR-SF-02).
- Own rate-limit bucket `utility_feed`, and the call runs the hazard engine like a person's report. The database side (operators, owned assets, replay table, the `SECURITY DEFINER` function) is MIG-18 and OD-37; the API never touches protected rows for this call without that function.

## Input and output

- Every input model forbids unknown fields and bounds every string, number, list, geometry and bounding box (B2). Geometries must be valid, in SRID 4326, within the incident area where that applies, and below a vertex limit.
- Separate output models: a response never includes a column just because the table has it (OWASP API3). Citizen data appears only in endpoints for `case.verify` holders, and the phone number only where the use case needs it.
- Untrusted text (descriptions, notes) is stored and returned as plain text; the clients render it as text (W11).
- No SQL is built from strings (B1, Ruff `S608`). Filters and sorts come from allowlists.
- As built (step 2.4): `StrictInput`, the bounded field types, `BBox` and the list query models are described in [02](02-structure-and-core.md#pagination-filters-and-bounds). Query strings are bounded like bodies: an unknown parameter, `limit` above 100, a sort or filter value outside the allowlist, or a cursor over 512 characters is 422.

## Rate limits

One API process holds the counters in memory (OD-21); the durable counters in Postgres are the account failures behind the sign-in lockout (step 2.2) and, from step 6.2, the one-time-code counters. Over the limit: 429 `rate_limited` with `Retry-After` (whole seconds, rounded up). Saturated (queue, streams, heavy jobs): 503 with `Retry-After`.

How it is built (`core/ratelimit.py`, step 2.6; no extra library):

- Each route names one bucket with `dependencies=limited("<bucket>")`, and every router uses `route_class=LimitedRoute`, so the address check runs before FastAPI reads or parses the body. A test pins every `/api/` route to its bucket in a table written by hand, checks the limit dependencies come first and in order, and pins every bucket's rates, so a route that loses its bucket or moves to a looser one fails.
- Every request is first counted per client address, before the body is read, before the session lookup and before any database work, against a shared floor of 600 per minute and the bucket's own per-address rate. An IPv6 client is also counted per /64 network at 4 times those rates, so a host that owns a prefix cannot mint fresh budgets by changing address. A flood of forged tokens or malformed bodies is refused there. Buckets with an account rate are then counted per signed-in user, whatever address the user comes from.
- The limits count **attempts, not successes**: a request refused later (by its account limit, a bad body or a wrong password) has still used its place in the address limits, because it still cost work.
- `Retry-After` says when the gate that refused the request opens. A request refused at the address check may still meet its account limit when it comes back.
- The counters are GCRA (one due time per key), in exact integers on a monotonic clock: a key may spend its whole count at once, then one every `period / count`, with no rounding drift, and a change of the wall clock neither forgives nor invents debt. Within one check (the address check, or the account check), a refused request spends nothing there, and the rules of that check count a request against all of them or none. The two checks are separate: a request admitted by the address check has spent its place there even if its account check then refuses it.
- The store keeps at most 100,000 keys per class of rule, with sign-in and reset rules in a store of their own, so a flood of new addresses cannot push them out. When a store is full it first forgets keys whose limit has fully recovered (which loses nothing), and only then the least recently used one, logging `rate_limit_store_full`.
- The SOS bucket is reserved: it is not counted against the floor, so another bucket or a flood from the same address never blocks an SOS. It has its own generous per-address limit (120 per minute, before the session lookup, so a flood of forged SOS tokens never reaches the database) and its own per-account limit.
- The client address is the TCP peer. Only when the peer is in `RV_TRUSTED_PROXIES` (Caddy's address; at most 16 entries; host bits must be zero; networks wider than /16 for IPv4 or /64 for IPv6 are refused at start-up) is the right-most `X-Forwarded-For` hop that is not a trusted proxy used instead. Addresses are normalised (an IPv4-mapped IPv6 address is its IPv4 address, on both paths); a malformed, scoped or overlong hop, or a header over 1,024 bytes, falls back to the peer, and anyone else's `X-Forwarded-For` is ignored.
- The counters live in one process: running more than one API worker process multiplies every limit, so production runs one (OD-21). The in-memory counters are a first wall; the durable ones in Postgres are account failures (lockout, step 2.2) and, from step 6.2, one-time codes.

Starting budgets (measure on the real server before trusting them, as the area docs say):

| Bucket | Key | Limit | Notes |
|---|---|---|---|
| `auth_login` | IP; account | 10 per minute per IP; lockout per account | the lockout is durable (step 2.2) |
| floor | IP | 600 per minute per IP, shared by every route except SOS | stops one address flooding every bucket at once |
| `auth_refresh` | IP | 60 per minute per IP | |
| `auth_token` | IP | 10 per minute per IP, shared by `/auth/invitations/accept` and `/auth/password-reset/confirm` | each runs Argon2 before the token is checked, so bogus tokens must not buy free hashes |
| `reset_request` | IP; e-mail | 5 per hour per IP; 1 e-mail per address per 2 minutes, counted the same way whether or not the account exists | stops mail bombing and keeps reset jobs from filling the job runner, which refuses new work when full; the cooldown is spent only when the job is accepted; delivery moves to the outbox in step 4.2 |
| `otp_send` | phone; IP | 3 per 15 min per phone; 10 per hour per IP | durable; stops SMS pumping |
| `otp_verify` | challenge | 5 attempts | durable |
| `read` | account | 300 per minute | lists and map layers |
| `write` | account | 60 per minute | ordinary commands |
| `position` | account | 30 batches per minute | phones send batches (M5) |
| `sos` | IP; account | 120 per minute per IP; 10 per minute per account, **reserved**: never blocked by other buckets, by load shedding or by the queue limit | durable acceptance under 1 s (B13); load-tested in step 3.5 |
| `upload` | account | 30 intents per minute; size and type limits per purpose | |
| `heavy_job` | server | 1 running, queue depth 5 | 503 above the depth; built with the job queue in step 4.1 |
| `sse` | account; server | 5 streams per user; 200 per server | 429 per user, 503 per server; built with the stream in step 2.7 |
| `citizen_write` | citizen; IP | 5 requests per hour per citizen | |
| `admin` | account | 30 per minute | |
| `utility_feed` | operator key; IP | 60 per minute per operator | durable replay check (MIG-18) |

Request bodies are limited to 1 MiB at Caddy and in the app (413); files never pass through the API.

## Uploads

Private quarantine, server-generated keys, real-type checks, pixel and size limits, hashing and promotion by the worker before any processing ([06](06-jobs-uploads-and-ai.md#uploads-b7-nfr-rl-03)). Pre-signed URLs live 10 minutes and are bound to one key, one type and one size.

## Logging, audit and privacy

- Logs: IDs only; no tokens, passwords, phone numbers, names, exact coordinates or media URLs (X3). A sentinel test per module proves it.
- Audit: the database triggers record every change to the 27 audited tables with the actor and before and after values; no application role can change the audit log (NFR-SC-05, NFR-SC-06). The backend adds audit events for sign-in, sign-out, failed sign-in, lockout, MFA changes and permission denials on sensitive routes.
- Privacy: citizens give only a phone number, the request, the location and optional photos (NFR-PV-01); the platform never identifies people from images (NFR-PV-03); retention per data class (D6).

## OWASP API Security Top 10 (2023) mapping

| Risk | Control | Proof |
|---|---|---|
| API1 Broken object level authorization | membership and object checks in services + RLS | route matrix (`check-auth`), cross-agency tests on every object route |
| API2 Broken authentication | Argon2id, opaque hashed tokens, lockout, rotation and reuse detection, MFA | step 2.2 and 10.1 tests |
| API3 Broken object property level authorization | separate output models, `extra="forbid"`, column guards | unknown-field and writable-field tests |
| API4 Unrestricted resource consumption | rate limits, body limit, pagination maximum, SSE and job caps, pixel limits | step 2.6 tests, bad-file fixtures |
| API5 Broken function level authorization | `require()` on every route | route matrix |
| API6 Unrestricted access to sensitive business flows | idempotency, one-time-code send limits, human confirmation of AI results | steps 2.5, 6.2, A6 tests |
| API7 Server-side request forgery | no URL inputs; AI services take object keys only | contract tests reject URLs |
| API8 Security misconfiguration | Caddy headers, non-root read-only containers, no stack traces | edge tests (B14), O1 |
| API9 Improper inventory management | one `/api/v1`, OpenAPI as the only source, `oasdiff` | contract gate (1.5) |
| API10 Unsafe consumption of APIs | deadlines, bounded retries, circuit breaker, validation of AI responses | B10 fake-clock tests |

## Threats to test on purpose

- Another agency's user guesses an incident, case or report ID: 404, never 403, and no data.
- A withdrawn agency keeps an SSE stream open: closed at the next re-check.
- A responder edits a mission's target through PATCH: column guard rejects it.
- An analyst calls the alert resolve endpoint: 403 (application wall), and a database test documents OD-02 until it is fixed.
- A citizen sends extra personal fields: 422.
- A replayed SOS or field report: one effect.
- A file that claims to be a JPEG but is not, or is a decompression bomb: rejected before processing.
- A forged `X-Forwarded-For`: ignored.
- A tampered pagination cursor: 422.
- Cross-site request forgery: a form on another site posts to the API with the console's cookie: refused because `Origin` and `Sec-Fetch-Site` do not match (a request with neither header is also refused for cookie writes).
- A utility feed call with an old timestamp, a replayed signature or another operator's asset: refused.
- A suspended user's existing session, web and mobile: 401 on the next request, at both walls (OD-08).

### Mission commands (3.4)

Incident membership precedes mission lookup. The owning agency edits, assigns
and releases under the incident write lock. A responder can answer their own
pending assignment, or a team assignment as its current leader. A declined or
released assignment grants no write access under OD-43. A replay of an accepted
command can return its stored receipt without repeating the change. Historical
incidents refuse all commands. OD-43 remains open for database enforcement.
Only the owning command staff can cancel. Cancelling during work needs a
reason, passed through MIG-21 to history in the same transaction.

The read bucket covers lists, detail and history. All commands use the write
bucket. Mission status and assignment response require Idempotency-Key.

### Field commands (3.5)

INC-23 accepts 1–50 fixes under the position bucket. The actor comes from
the active session. The service rolls back the whole batch when any linked
mission lacks a current, non-declined assignment. Trail queries use a
half-open interval of at most 24 hours. Position markers become stale after
300 seconds. SOS writes use the reserved SOS bucket. Raising an alert commits
the alert, critical PUSH outbox entry, event and reusable receipt together.
Acknowledgement and resolution check the previous state in the update itself.
Resolving directly records acknowledgement by the same responder. Historical
incidents are read-only under OD-43.

The B13 loopback test starts Uvicorn, queues 10,000 pending JOB entries,
exhausts the shared floor, verifies an ordinary request receives 429, then
times the SOS response and checks durability from another connection.
This measures API acceptance. Push delivery and worker saturation need a
separate exercise once phase 4 is deployed.

### View presets (3.6)

ID-14 uses the read bucket. A staff session selects its own role and agency
type in one query. There is no caller-supplied role or agency parameter.
A layout is presentation data. Even if a preset contains the audit widget,
the audit API still requires its own permission.

### Processing queue (4.1)

The API role writes a processing job and JOB outbox entry in one transaction.
A sixth queued job receives 503 with Retry-After. One worker runs the heavy
queue with concurrency one. The relay takes at most 32 rows with SKIP LOCKED
and defers each identifier on the connection that records its dispatch.
The worker claims QUEUED work once. Heartbeats renew a 60-second lease every
15 seconds. An expired token cannot publish a result, including after the
next attempt starts. The default ceiling is three attempts. Explicit retries
of failed work get a new identifier and retain the link to the failed row.
The maintenance loop removes expired idempotency receipts in batches of 100.
Further personal-data retention requires OD-35.

### Devices and inbox (4.2)

Registration uses the write bucket and a required idempotency key.
Re-registering a token on the same account updates last_seen_at. A token
held by another account returns 409 without identifying its owner. Receipts
contain only a device identifier. Removing a device requires its owner.
The read bucket covers inbox queries. The write bucket covers mark-read,
which accepts at most 100 IDs or a timestamp and only sets read_at.

The worker uses a separate loop for delivery with a five-second attempt
deadline and at most five attempts. It resolves contact details from the
active user at dispatch. The development adapter logs only identifiers and
channel. Production without configured providers records a delivery error.
One-time codes and invitation or password-reset links stay out of the
outbox. Delivery of those secrets remains on the direct post-commit path.

Hazard writes require an active participant and a current incident. Engine
effects run under the staff database identity. The API refuses callers whose
database permissions cannot complete them. OD-01, OD-12 and OD-37 remain
unavailable, including utility requests with a signature header.

### Citizen sessions

OTP sends use durable sliding limits of three per phone in 15 minutes and
ten per address in an hour. Verification requires the challenge ID, normalized
phone and six digits. A new send consumes the previous challenge. The server
stores a challenge-bound HMAC and blinds both values with fresh randomness
before comparing them. Sessions expire after 24 hours. Logout revokes the
current session. The citizen database role has no direct access to OTP rows
or session hashes. Phone verification is separate from staff credentials.
The process returns 503 when no SMS provider is configured.

Citizen request submission uses five attempts per citizen per hour. Upload creation and
completion share 30 attempts per minute per citizen. Each is also subject to the matching
IP budget. The API stores receipts with identifiers only. Staff decision writes lock the
request before checking its state. Event payloads exclude descriptions and phone numbers.

The case service checks active agency participation on writes, assignment including
declines for field updates, and same-incident building and mission references. Facility
updates require team.manage. Timeline photo links require the current staff member's
accepted CASE_PHOTO intent for this incident. The OD-33 database guard is still pending.

Model listing uses the read budget. Model writes use the admin budget and require both
model.manage and PLATFORM_ADMIN. The registry validates evidence shape. The AI service
must still verify the digest of the loaded file, and human review of evaluation quality
remains required by A3.

### Report access

Report reads rely on report row security, including a separate published share for an agency outside an incident. Draft events address the authoring agency. The worker checks the requesting account, participating agency, job lease, report visibility and source document before publishing its private PDF. A report export stores only the job ID for idempotency.

Report lifecycle requests lock the report before checking its current status and the commander's agency. An approved report is visible across participating agencies, while publication and sharing still require the authoring agency. OD-36 remains open for equivalent database checks.

### Staff second factor

ID-01 returns a session for unenrolled users. PLATFORM_ADMIN, AGENCY_ADMIN and COMMANDER accounts must then enroll and confirm before performing operations. They may call GET /me to check enrollment or sign out. ID-10 returns a provisioning URI. ID-11 returns ten one-use recovery codes once. Both operations use the account write budget and no-store responses. Store the codes offline.

An enrolled account gets a five-minute challenge instead of a session. ID-02 uses the login IP budget, preserves the original client kind and enforces same-origin browser verification. One failed proof spends the challenge and counts against the durable login threshold. Recovery codes are account-bound HMAC digests. AES-GCM encrypts the authenticator seed with an account identifier as associated data. A version-specific HMAC label derives the encryption key from the session pepper. Rotating this secret requires re-encrypting seeds and replacing recovery digests first. No automatic factor reset is exposed.

INC-26 accepts an optional media_id from the result_id of the sender's accepted SOS_PHOTO intent in the same incident. The insert checks both the intent owner and the file uploader. Missing or mismatched photos return 404 without creating an alert or a notification. Send an urgent SOS immediately without waiting for media. An alert replay must keep its original payload.

### Privacy evidence

The checked-in Caddy configuration disables raw HTTP access logging, excludes HTTP runtime loggers and sets no-store for API responses. tests/api/test_edge_privacy.py sends a query sentinel on success, refusal and missing-path responses through the real proxy. tests/unit/test_logging.py covers MFA proofs, object keys, query strings and presigned URL arrays.

Receipt deletion is bounded to 100 expired rows per worker cycle. Pending multipart uploads expire after ten minutes. The cleanup queue aborts their storage upload and deletes the quarantine key. Data classes requiring a new schedule or privileged deletion function remain subject to OD-35. Do not treat the proposed schedule as a deployed retention policy.

### Review evidence and limits

Use the following evidence when reviewing ASVS 5 and API Top 10 controls. This is a local test inventory. Formal compliance, deployed infrastructure and external providers remain unverified.

| Control area | Local evidence | Remaining environment or owner check |
| --- | --- | --- |
| Object and function access, property visibility | Route matrices, citizen token matrix, database row-policy checks and contact filtering in test_admin | Review privileged grants and OD-43 before widening access |
| Authentication, sessions and recovery | Staff login, MFA, citizen challenge, expiry and session revocation suites | Configure secret rotation, real message delivery and OD-09 registration |
| Resource use and sensitive workflows | Route buckets, bounded lists, reserved SOS capacity, idempotency and outbox checks | Repeat load measurements on the deployment host and confirm the single-process budget |
| Input, file and external service boundaries | Typed inputs, upload quarantine tests and inference response contracts | Verify private storage, provider endpoints and network configuration |
| API inventory and configuration | Generated contracts, per-operation examples, live response validation and proxy headers | Compare deployed routes and proxy configuration with the checked-in versions |
| Data protection and logging | Package and proxy sentinels, expired receipt and abandoned upload cleanup | Approve OD-35 and verify backup encryption and deletion across storage replicas |
