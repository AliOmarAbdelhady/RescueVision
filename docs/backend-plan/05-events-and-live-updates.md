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
| `participation.changed` | agency invited, joins, declines or withdraws | all (active members). The invited agency is not yet a member, so it learns through a notification row and push, and sees the invitation in its incident list | invited agency's commanders (notification) | FR-AC-04, FR-AC-05 |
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

Uses FastAPI's built-in SSE response.

1. **Open:** check the session and incident membership (404 if not a member); count the stream against the per-user and global limits (B6); read `Last-Event-ID` (header) or `?after=`.
2. **Replay:** read events after the cursor in pages of 100, filtered by audience. If the cursor is lower than the incident's `min_retained_seq` (MIG-01), send `resync.required` and close.
3. **Live:** one dedicated asyncpg connection per API process runs `LISTEN incident_events`. `append_event` calls `pg_notify('incident_events', incident_id)` (only the ID, never data). On a wake-up, each open stream of that incident reads new rows from its cursor. The notification is only a hint: rows are always read from the table, so nothing is lost if a notification is missed.
4. **Heartbeat** every 15 seconds: a comment line plus an `id:` field set to the last scanned cursor (`: heartbeat` then `id: 1842`, then a blank line). Under the WHATWG rules the `id:` field sets the last event ID even when no event is dispatched (no `data`), so a browser that received nothing (all filtered) still resumes from the right place. Some non-browser SSE parsers only record `id` on dispatched events, so the mobile app and the tests use a parser checked against this; if one fails, the heartbeat becomes `event: heartbeat` with `data: {}`, which clients ignore.
5. **Re-check** membership and session every 30 seconds and on every wake-up; close the stream when either is gone.
6. **Bounded buffers:** each stream has a small queue; a slow client is closed and reconnects with `Last-Event-ID`.
7. **Shutdown:** on container stop, close streams cleanly so clients reconnect to the new process.

Caddy for this route: `flush_interval -1`, no compression, no buffering; the response sets `Cache-Control: no-store` and `X-Accel-Buffering: no` (B14).

## Mobile catch-up (flow 3)

`GET /api/v1/incidents/{incident_id}/events?since=<cursor>&limit=<1..100>` (default 25, maximum 100, rule B3) returns `{ "events": [...], "next_since": <cursor>, "resync_required": false }`, filtered exactly like the stream. The app calls it after reconnecting and after sending its offline queue, then clears "not sent" marks only for commands the server confirmed (M2).

## Retention and resync

Events are kept 30 days, position events 24 hours (OD-20), unless the owner sets other periods (OD-35). A periodic worker task deletes expired rows in small batches through an owner-approved function and moves the incident's `min_retained_seq` forward. Deleting position events leaves gaps in the stored cursors; that is fine, because clients only compare cursors, and a cursor at or above `min_retained_seq` still replays everything that remains. A client below it gets `resync.required` (stream) or `"resync_required": true` (catch-up) and reloads the incident's current state through the API.

## Tests

- Cursor allocation in commit order with two concurrent transactions (MIG-01 check plus an API-level test).
- Replay from every cursor position: no loss, no duplicate.
- Audience: one test per audience kind proving that a non-matching user never receives the event, through SSE and through `since`.
- Withdrawal and suspension close the stream within one re-check interval (fake clock).
- A missed `NOTIFY` (simulated) still delivers on the next wake-up or heartbeat.
- Heartbeat: a client that receives only filtered-out events resumes after them, not before (proves the heartbeat moves the cursor).
- Resync: after the retention task runs (clock advanced), an old cursor gets `resync.required`; a cursor at `min_retained_seq` does not.
- One route: `?since` returns JSON even with `Accept: text/event-stream`; no `since` and `Accept: application/json` returns 406.
- A Caddy-level test proves the stream is not buffered or compressed (B14).
- The same fixture stream replays identically on web and mobile (`contracts/events/`).
- Through Caddy: events arrive unbuffered (roadmap 5.7 and 8.8 flow tests run through the proxy).
