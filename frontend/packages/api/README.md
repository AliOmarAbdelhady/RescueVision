# Shared gateway

Run `pnpm generate:api` from frontend after a merged contract update.
The generator reads ../contracts offline. Commit generated files, then run
`pnpm test` to regenerate in a temporary directory and compare every output.

Keep both locale catalogues in sync with every `message_key` in
`contracts/problems.json`. Profile responses include `mfa_enabled`. Team
members include nullable `full_name` and `role_code`, and SOS responses
include nullable `media_id`. Keep these fields in response fixtures even
when the corresponding values are unavailable.

Create a gateway per principal and discard it on sign-out. Web supplies the
console origin and the browser transport. Mobile supplies its authorized API
origin, bearer reader and transport. Never put a token in a query key. Use
the typed hooks in screens. Explicitly invalidate affected keys after a
confirmed command. No operation is retried by the transport.

Use ApiError.key for bilingual messages and validationFor for form errors.
Treat an unknown response as a failure. A duplicate in flight is rejected
locally. An expired key needs human reconciliation. The throttle retains
Retry-After plus jitter and keeps SOS separate. No client-side pause counts
as a receipt.

## Live incident updates

useLiveIncident shares one subscription per QueryClient, actor, agency,
channel and incident. The last active consumer releases the stream. It owns the
abort signal, resumes after JSON catch-up, and invalidates incident data
before advancing the decimal cursor. A stream interruption shows stale
state. Only a 401, 403 or 404 from the event transport or active incident
detail stops reconnects and drops scoped snapshots. Child failures stay
on the affected queries. The stream remains open and shows stale until
the next successful event or heartbeat reconciliation.
Unsupported payloads never become application data. A client with no
streaming body falls back to bounded JSON reconciliation.

## Agency and user administration

directory(client, profile) reads agencies, people, roles and the audit log,
and sends ID-17, ID-18 and ID-21 to ID-24 plus the invitation resend. Its
cache keys carry the signed-in user and agency. Every success body is checked
against the generated contract validators in generated/directory.gen.ts, so a
malformed reply is an error, never data. Path IDs must be UUIDs before any
request is sent. Showing or hiding a control is presentation only: the server
decides who may manage whom.

teams(client, profile) covers ID-25 to ID-34 with the same checks. Team,
member and vehicle writes need team.manage and an agency (OD-10). Screens
explain that refusal instead of sending a request that will be denied.

lifecycle(client, scope) covers INC-02 and INC-04 to INC-08. A confirmed
write invalidates every incident list and detail held for the same actor.
Overlap is never confirmed automatically: the person must choose to
resubmit with confirm_overlap.

zones(client, scope, incident) covers INC-09 to INC-12. Its keys sit under
the incident scope, so live events refresh zones and a lost scope drops them.

missions(client, scope, incident) covers INC-13 and INC-15 to INC-19 under
the incident scope. A status change takes an Idempotency-Key that the screen
keeps for one intended change, reuses on retry, and replaces only after
success or a reused or expired key.
Assignment and release (INC-20, INC-22) belong to the owning agency's
assigner. Responses (INC-21) carry their own Idempotency-Key.

## Retried commands

intent() keeps one Idempotency-Key per intended command body (B5). A retry
of the same body reuses the key, a changed body gets a new one, and success
or an idempotency_key_reused or idempotency_key_expired reply ends the intent.

mine(client, scope) lists the signed-in responder's missions (GET
/api/v1/me/missions) and sends an accept or decline response for one
assignment. useScopeChanges(scope) refreshes every cached read of that actor
after a write.

## View presets

usePreset(client, scope) reads the ID-14 layout for the user's agency type
and role. Beyond the generated contract check, placed() refuses a layout
whose widgets share a position or repeat, or whose filters have unsafe names
or values (InvalidPreset). Widgets come back ordered by row, then column.
A preset only arranges the screen: the server still authorizes every call.

## Offline field commands

outbox(db) is the saved command queue for field writes (M2–M5, B5). It runs
on any SQLite connection behind the small Database interface: the Expo app
adapts expo-sqlite in apps/mobile/src/services/outbox.ts, and the tests use
node:sqlite, so the same SQL is tested. A command is validated against the
generated contract schema, then saved with its own Idempotency-Key, exact
path, exact body and payload version before it is sent. Lanes are FIFO, and
SOS has its own lane. A replay always uses the original key and body. A
command expires seven days after it was first queued and is never replayed
after that. Rejections, an unreadable saved version and a clock rollback go
to review, and a lost sign-in pauses the lane. The allowlist includes sos.raise (INC-26) and positions.submit
(INC-23). The latter accepts one to 50 fixes with timezone-aware timestamps.
Only an explicit foreground sharePosition call can send a position. It
selects one incident for one actor. A partial receipt is unconfirmed.

sos(client, scope, incident) lists an incident's SOS alerts newest first
(INC-27) and acknowledges or resolves one (INC-28, INC-29). Those two writes
carry no Idempotency-Key: a repeat is refused as sos_transition and is never
applied twice.

## Notifications

inbox(client, scope) reads the signed-in user's notifications (INC-30), all
or unread only, and marks them read (INC-31) by displayed unread ID only. Bulk
confirmation is available for up to 100 unread rows. Larger selections keep
individual actions. Keys carry the actor. Titles
and bodies that are catalogue keys (notifications.<kind>.title and .body)
are translated by the screen; hazard-rule text is shown as written.
The inbox stays outside the preset. For readers with incident.view, a preset
without dispatch keeps incident navigation available for inbox links and map selection.

## Responder positions

positions(client, scope, incident) reads the paginated latest positions
inside a validated bounding box (INC-24). History (INC-25) is a separate
selection of one responder across the incident. The web panel requests the
preceding hour, fixed across pages. No request is issued for each row. Both
queries are scoped to the actor, agency and incident and drop inactive
results immediately. The incident stream refreshes these reads. No precise
coordinates are included in the browser route.

### Road reads (RD-01 to RD-03)

Search an incident with an explicit validated viewport, optionally restricting
results to closed roads. The server decides closure. Select a segment for
details and closing alert IDs before loading its paginated observations.
Every request uses the incident scope. Segment IDs are positive int64 in the
API. Reject unsafe JS integers before exposing a link to a different segment.
The generated transport widens coordinate tuples to arrays. Runtime validators
require exactly two bounded coordinates per point and at least two points.

RD-04 posts an explicit condition and optional depth for a selected segment
in a participating, open incident. Flood depth is required and bounded to
0–2000 cm. Reuse the command key on retry. A receipt confirms the observation
only. Reload road conditions, closures and history from authorized queries.
Responders see the OD-30 refusal. The API remains authoritative for every write.

## Staff second factor

Use `begin` for ID-01. A challenge exposes only a single-use ID-02 verify
operation and cancellation. Cancel on abandonment. A failed server proof
requires a fresh login. Legacy `login` rejects challenges. Only a verified
session can install mobile credentials and request ID-08.
Use `needsEnrollment` before mounting protected content. Handle ID-10 and
ID-11 through `enrollment` in the same session within five minutes.
Keep setup keys and recovery codes in transient view state only. Refresh
ID-08 before opening protected content. Never log or cache proofs.

Mobile mission, inbox, incident picker and SOS response reads retain at most
two cursor pages. A shifted list exposes a restart operation that resets the
exact query to its initial cursor. Web lists keep their existing behavior.

## Staff media

Use staffMedia with the authenticated actor and incident, a configured
HTTPS object origin, and the platform object transport. A draft owns one
immutable JPEG, PNG or WebP (1 byte through 15 MiB) plus separate creation
and completion keys. Retry the same draft after an interruption. It checks
CIT-25 first and replays creation only while pending. A fresh file or expired
intent requires a new draft and keys. Never treat completion as acceptance.

Only an accepted result for the draft, actor, purpose and incident may be
attached. CIT-13 requests a new authorized grant on each read. Only the
requested incident media path and configured origin may receive the object
request. Drop the returned blob on scope change and abort on unmount.
The signed URL stays out of Query, storage, navigation and diagnostics.

The citizen client owns a separate credential store and an anonymous phone
proof gateway. Requesting a code returns a verification function bound to that
request. A replacement request or sign-out invalidates earlier proofs. Only
the citizen bearer, expiry and random local queue namespace go to secure storage. Restore and verification
both require a fresh profile before opening citizen screens. Logout clears
local credentials even when remote revocation fails. A proof has no stable
actor ID, so its cache and pending work must never cross into another proof.

CIT-08 uses a dedicated SQLite lane with a random proof UUID, an empty
incident column (the server matches incidents) and one unresolved submission
at a time. A retry targets the selected command within that proof. Its body
and idempotency key remain unchanged. Only a valid request ID confirms
submission. Confirmation says nothing about verification or dispatch.

Capture uploads (IMG-04,05,20) bind one file to separate creation and
completion keys for the open panel. Resume pending multipart transfers
using a fresh grant for the same intent. Only completed parts with valid
ETags are skipped. After an interrupted completion repeat just that
command. Keep the file, keys and ETags in memory and never persist signed
addresses. Closing the panel ends local retry. Only the status read can
confirm acceptance. Browser storage CORS must expose ETag.

The disk restart test in `src/outbox.test.ts` closes and reopens a temporary
SQLite file before send, after interrupting the local receipt write and
after confirmation. It checks actor isolation, unchanged request bytes
and idempotency key, and no retry after confirmation. This covers local
replay only. Device termination and server deduplication need separate runs.

IMG-10 previews reauthorize the selected page and product. The range reader
returns only a byte count and a bounded read method. One grant allows 64
requests and 80 MiB in total, with a 64 MiB limit per member. Require exact
206 ranges, unencoded bodies and stable ETag and length. Close the preview
to abort. Reopen to renew after expiry. Keep the HTTPS storage origin equal
to the console origin as specified in docs/DEPLOY.md.

Latest positions retain the local receipt time of their individual page.
The dispatch list adds elapsed time to the server age, so fetching another
cursor cannot reset an older responder's five-minute warning.
