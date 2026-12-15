# Events and live updates

Every change a user can see becomes an event in the incident's event log, written in the same transaction as the change ([ARCHITECTURE.md](../ARCHITECTURE.md#how-parts-talk), C2, DEC-08). The web console receives events over Server-Sent Events; the mobile app catches up with `GET /events?since=`. Push notifications are a separate, best-effort path for people whose app is closed.

Built in roadmap step 2.7 (log, SSE, catch-up) and used by every later step.

## Envelope (C2)

```json
{
  "id": 1842,
  "schema_version": 1,
  "incident_id": "0193...",
  "type": "alert.raised",
  "occurred_at": "2026-12-14T09:21:07.512Z",
  "correlation_id": "0193...",
  "payload": { "alert_id": "0193...", "severity": 5, "rule_code": "ELECTRIFIED_WATER" }
}
```

- `id` is the per-incident cursor from `platform.append_event()`: gap-free in commit order (MIG-01).
- Payloads carry IDs and the few fields a client needs to update what it shows (status, severity, geometry for the map). Details are fetched through the API, which authorizes again. No names, phone numbers or free text in payloads.
- Each payload has a Pydantic model in `events/schemas.py`. They are exported as JSON Schema to `contracts/events/` with example fixtures that the web and mobile tests replay (C2 gate).
- A payload change that would break an old client gets a new `schema_version`; old versions are still produced while old mobile clients can reconnect (C4).

## Audience

The report sends some events only to some people (Table 3-47: job progress to the analyst who started it, SOS to the team leader and the commander). RLS decides which incidents a user may see; the `audience` column decides which events inside that incident they receive. An event is delivered when the user may see the incident **and** matches at least one entry:

| Audience entry | Matches |
|---|---|
| `{"all": true}` | every user whose agency actively participates |
| `{"agency": "<id>"}` | users of that agency (for example a draft report) |
| `{"users": ["<id>", ...]}` | named users (assignees, the job requester, a team leader) |
| `{"permission": "<code>"}` | users holding that permission (for example `sos.respond`) |

The SSE endpoint filters with the same function as RLS so the two walls cannot disagree.

## Event catalogue

| Type | Raised when (endpoint or job) | Audience | Push | Requirement |
|---|---|---|---|---|
| `incident.updated` | incident edited, contained or closed | all | no | FR-AC-03 |
| `participation.changed` | agency invited, joins or is withdrawn by the lead | all (active members). The invited agency is not yet a member, so it learns through a notification row and push, and sees the invitation in its incident list | invited agency's commanders (notification) | FR-AC-04, FR-AC-05 |
| `zone.changed` | zone drawn, edited or removed | all | no | FR-MR-05 |
| `mission.created`, `mission.updated` | mission created or its status changes | the mission's agency; assignees | assignees on status change | FR-AC-06, FR-AC-09 |
| `assignment.created` | team or responder assigned | assignees; the mission's agency | yes | FR-FC-01 |
| `assignment.responded` | assignee accepts or declines | the mission's agency | commander | UC-11 |
| `position.updated` | position batch accepted (at most one per responder per 5 s) | all | no | FR-FC-02, NFR-PF-02 |
| `sos.raised`, `sos.acknowledged`, `sos.resolved` | SOS raised, acknowledged, resolved | team leader; permission `sos.respond`; the raiser | yes (critical) for raised | FR-FC-03 |
| `case.created`, `case.updated`, `case.closed` | case created, verified, assigned, status or triage changes, closed | all; assigned responders | assignees on assign | FR-PT-09, FR-PT-10 |
| `track.stationary` | a track becomes stationary | permission `case.verify` | no | FR-PT-04 |
| `detection.reviewed` | detection confirmed or dismissed | permission `case.verify` | no | FR-PD-10 |
| `assessment.created`, `assessment.reviewed` | AI proposes or a person confirms or corrects a grade | all | no | FR-DC-06, FR-DC-07 |
| `cost.estimated` | cost estimate computed | all | no | FR-DC-08 |
| `job.progress`, `job.finished` | job progress (at least every 30 s) and end | the requester | requester on finish | FR-IM-06, NFR-PF-05 |
| `layer.available` | a new map layer (mask, orthomosaic, 3D) is ready | all | no | FR-MR-01 |
| `hazard.reported`, `hazard.updated` | hazard reported, confirmed, mitigated, expired | all | no | FR-HZ-02 |
| `asset.updated` | asset added or power state changed | all | no | FR-HZ-03 |
| `alert.raised` | engine creates an alert | all | responders in or near the zone (priority) | FR-HZ-09, NFR-PF-04 |
| `alert.acknowledged`, `alert.resolved` | commander acknowledges, resolves or marks false alarm | all | no | FR-HZ-11 |
| `road.condition_changed` | observation changes a segment | all | no | FR-MR-07 |
| `roads.closed`, `roads.reopened` | alert closes segments, resolution reopens them | all | no | FR-HZ-08, FR-HZ-12 |
| `route.planned` | route saved for a vehicle or mission | the mission's agency; assignees | assignees | FR-MR-10 |
| `route.invalidated` | a segment on an active route closes | assignees of the route; the mission's agency | yes (priority) | FR-MR-11 |
| `citizen_request.received`, `citizen_request.updated` | citizen submits; staff verify, reject, mark duplicate, convert | permission `case.verify` | no | FR-FC-08, FR-FC-10 |
| `report.updated` | report draft, submitted, approved, published, shared | authoring agency until approved, then all | approver on submit | FR-RP-04 to FR-RP-06 |
| `resync.required` | the client's cursor is older than the retention window | the client that asked | no | C2 |

The citizen channel has no stream. A citizen sees the status of their own requests by reading them (FR-FC-10); an SMS can tell them when the status changes.

## One endpoint, two answers (EV-01)

`GET /api/v1/incidents/{incident_id}/events` is one route. One handler branches:

- `?since=<cursor>` present: JSON catch-up (below), whatever the `Accept` header says.
- otherwise, `Accept: text/event-stream`: the SSE stream.
- otherwise: 406.

Because one function cannot be both a JSON coroutine and an async generator, the handler is a normal coroutine that returns either a `JSONResponse` or an `EventSourceResponse` wrapping an async generator that formats each frame with `fastapi.sse.format_sse_event`. FastAPI's automatic SSE features (encoding, pings, schema) apply only to generator routes, so this handler sends its own heartbeats and declares both response types (`application/json` and `text/event-stream`) in `responses={200: ...}`. The contract gate checks that the generated TypeScript client handles both. If this proves awkward in step 2.7, the fallback is a separate route for catch-up.

## SSE stream (B12)

Built in `events/stream.py` on Starlette's `StreamingResponse` (FastAPI's `EventSourceResponse` only applies to generator routes); frames are written with `fastapi.sse.format_sse_event`.

1. **Open:** the session is resolved (401), the user must be able to see the incident (404), and the stream takes a slot: at most 5 per user (429 `too_many_streams`) and 200 per process (503 `streams_full`), both with `Retry-After: 5`. The cursor is `Last-Event-ID` (digits only, else 422 `invalid_cursor`), else `?after=`, else the incident's head. The first frame is `: open` with `id:` and `retry: 3000`.
2. **Rounds:** a stream holds no database connection while it waits or sends. Each round is one short unit of work as the user: `platform.session_is_live` (MIG-19: the same session, not revoked or expired, the user still active; it does not slide the web idle window, so an open console still times out), `incident_member`, then the next page of 100 events after the cursor, filtered by RLS and the audience exactly like the catch-up (`events.service.read_page`). A round runs on every wake-up (at most every 0.25 s) and at least once per heartbeat, so a withdrawal, a suspension or a revoked session ends the stream within one heartbeat (15 s).
3. **Live:** one dedicated asyncpg connection per API process (the app login, refused like the pools if it could bypass RLS) runs `LISTEN incident_events`. `append_event` calls `pg_notify('incident_events', incident_id)` at commit (only the ID). A wake-up only makes the incident's streams read sooner: rows always come from the table, so a missed notification, or a listener that is down, delays an event by at most one heartbeat. The listener reconnects with back-off (1 s doubling to 30 s) and wakes every stream when it reconnects.
4. **Heartbeat** every 15 seconds: `: heartbeat` then `id: <cursor>`. Under the WHATWG rules the `id:` field sets the last event ID even when no event is dispatched, so a browser that received only filtered-out events resumes after them, not before.
5. **Resync:** a cursor older than the retained events (`after + 1 < min_retained_seq`) or newer than the head gets one `resync.required` frame, `{"type", "incident_id", "next_since"}`, whose `id:` is the head, and the stream ends. The client reloads the incident; the browser's automatic reconnection then continues from the head.
6. **Bounded buffers:** every frame must be accepted within 10 seconds (the transport's buffer plus one frame); otherwise the stream ends and the client reconnects with `Last-Event-ID`. A client that hangs up frees its slot at once.
7. **Shutdown:** the app's shutdown closes every stream. Uvicorn waits `RV_SHUTDOWN_GRACE_S` (10 s) for open requests and then cancels them; either way clients resume with `Last-Event-ID`, so nothing is lost.

Settings: `RV_SSE_HEARTBEAT_S`, `RV_SSE_SEND_TIMEOUT_S`, `RV_SSE_MIN_READ_INTERVAL_S`, `RV_SSE_MAX_STREAMS_PER_USER`, `RV_SSE_MAX_STREAMS`, `RV_SHUTDOWN_GRACE_S`.

Caddy for this route: `flush_interval -1`, no compression, no buffering; the response sets `Cache-Control: no-store` and `X-Accel-Buffering: no` (B14).

## Mobile catch-up (flow 3)

`GET /api/v1/incidents/{incident_id}/events?since=<cursor>&limit=<1..100>` (default 25, maximum 100, rule B3) returns `{ "events": [...], "next_since": <cursor>, "resync_required": false }`, filtered exactly like the stream. A full page's `next_since` is its last event; otherwise it is the head, so it moves past events this user does not receive. Events with an `expires_at` in the past (positions, OD-20) are not returned even before retention deletes them. On `"resync_required": true` the client reloads the incident and continues from `next_since` (the head). The app calls it after reconnecting and after sending its offline queue, then clears "not sent" marks only for commands the server confirmed (M2).

## Appending

A domain service calls `events.service.append(session, NewEvent(...))` in its own unit of work, as its last statement before commit (the counter row stays locked until then): the incident, the payload model, the audience entries (`ToEveryone`, `ToAgency`, `ToUsers`, `ToPermission`) and the request's correlation ID. The database refuses a user whose agency does not actively take part in a live incident, an invalid audience and a payload over 16 KiB.

## Contract (C2)

`uv run rescuevision-events ../contracts/events` writes `events.schema.json` (the envelope, the catch-up answer, the `resync.required` frame and every payload with its type and version) and `fixtures/` (a recorded stream and catch-up answers). A contract test fails when the committed files differ from the code, when a payload model is defined outside `events/schemas.py`, or when the generated TypeScript client does not type both answers of EV-01.

An invited agency lacks append rights both before and after a decline. Until the owner provides that capability, the lead console refreshes incident detail to see declined invitations. The live stream closes when active participation ends. Support self-withdrawal remains blocked by OD-11.

## Retention and resync

Events are kept 30 days, position events 24 hours (OD-20), unless the owner sets other periods (OD-35). A periodic worker task deletes expired rows in small batches through an owner-approved function and moves the incident's `min_retained_seq` forward. Deleting position events leaves gaps in the stored cursors; that is fine, because clients only compare cursors, and a cursor at or above `min_retained_seq` still replays everything that remains. A client below it gets `resync.required` (stream) or `"resync_required": true` (catch-up) and reloads the incident's current state through the API.

## Tests

- Cursor allocation in commit order with two concurrent transactions (MIG-01 check plus an API-level test).
- Replay from every cursor position: no loss, no duplicate.
- Audience: one test per audience kind proving that a non-matching user never receives the event, through SSE and through `since`.
- Withdrawal, suspension and a revoked session close the stream within one heartbeat.
- A missed `NOTIFY` (simulated) still delivers on the next wake-up or heartbeat.
- Heartbeat: a client that receives only filtered-out events resumes after them, not before (proves the heartbeat moves the cursor).
- Resync: after the retention task runs (clock advanced), an old cursor gets `resync.required`; a cursor at `min_retained_seq` does not.
- One route: `?since` returns JSON even with `Accept: text/event-stream`; no `since` and `Accept: application/json` returns 406.
- A Caddy-level test proves the stream is not buffered or compressed (B14).
- The same fixture stream replays identically on web and mobile (`contracts/events/`).
- Through Caddy: events arrive unbuffered (roadmap 5.7 and 8.8 flow tests run through the proxy).
- A short page advances past trailing hidden events. An event committed after the head was read appears exactly once on the next page.
- Each notification is consumed before the next read. A lost connection wakes subscribers before reconnecting, and application shutdown closes the hub.

### Missions and assignments (3.4)

The owning agency receives `mission.created`, `mission.updated`,
`assignment.created` and `assignment.responded`. Events carry identifiers and
the relevant status or response. Readers fetch notes and targets through the
authorized detail and history routes. Assignment creation and decline enqueue
a PUSH outbox item for delivery in phase 4. A repeated idempotency key reuses
the original response and emits no second event or outbox item.

### Field events (3.5)

A position batch emits at most one `position.updated` per responder and
incident in five seconds. The event expires after 24 hours and contains only
the responder identifier. Clients refresh the latest marker through INC-24.
The SOS raiser, their current team leader and staff with `sos.respond` receive
the SOS identifier. Messages, location and resolution notes stay out of events.

Road observations publish road.condition_changed with the segment ID only
when the current projection changes. A newly cut route emits route.invalidated
to the mission agency or, for a personal route, the requester. The road import
worker emits layer.available after installing the incident graph.

Alert acknowledgment and resolution each publish one event. Resolution
includes the false_alarm flag. A roads.reopened event carries the count only
when the database actually restores at least one road.

### Flow 2 integration

The integration test runs a real Uvicorn server behind the pinned Caddy image,
with the database and a fake push provider. An analyst reports the flood under
OD-01. The commander follows the SSE stream and dispatches the detour. The
responder reads the invalidated route and its replacement. The test repeats
with the proxy limited to a quarter of one CPU. AI services are absent.

The incident trigger publishes citizen_request.received for matched submissions only.
Staff review appends citizen_request.updated for case.verify holders in the same transaction
as any case.created or case.updated event. No citizen bearer session can join the staff stream.

Case changes publish case.created, case.updated and case.closed with the case UUID.
The timeline holds the actor and the underlying details. Clients refetch visible cases.

### Offline replay contract (7.1)

Keep one Idempotency-Key with each queued payload. Retry under the same account and
incident after sign-in, keeping order and original field values. A retained expired key
returns 409 idempotency_key_expired. Once its receipt is deleted the API cannot tell it
from a new key. The mobile client must quarantine unsent items aged seven days or more
and request a human review of current conditions. The server does not drop an SOS on a
client-supplied time alone. For replay compatibility see tests/fixtures/offline/sos-v1.json.

After replay, read events from the stored since position and advance only to next_since
after applying the entire page. When resync_required is true, refresh the incident snapshot.

Flow three replays the responder queue twice over Caddy. The field hazard command returns
403 hazard_engine_owner_required under OD-01. It cannot delay the later case status or
SOS. A separately authenticated analyst can independently file a confirmed hazard. The
commander catches up from the previous cursor and sees each committed change once.

An ANALYZE attempt publishes job.progress for completed windows. A successful installation
adds layer.available for damage in the same transaction as the proposals. job.finished
records a terminal outcome only for the current lease holder.

Review and cost writes publish assessment.reviewed and cost.estimated with the affected
resource identifiers only. Building import publishes layer.available after insertion.

Workers send job.progress at each successful 15-second heartbeat to the submitting user. Percentages may repeat while a long tile is processing. job.finished also uses the submitter audience. Layer changes remain incident-wide.
