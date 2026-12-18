# 06 · Additive contracts

C1–C4, B1–B6, B9–B13. Proposed paths under `/api/v1`. Let **I** mean `/incidents/{incident_id}` and **B** mean `I/ingest-batches/{batch_id}`. Land generated OpenAPI and event fixtures in a separate contract commit before consumers. Preserve manual calls and offline payloads. Reuse existing incident name fields for declaration and lead edits.

| Method and path | Request → response | Allow / deny fixture |
|---|---|---|
| GET /incidents and GET I | Scope before filters → permitted headers and capabilities | Assigned analyst / hidden ID absent and detail 404 |
| GET /me/invitations | Account inbox → minimal opaque offers | Recipient / peer sees none |
| POST /me/invitations/{id}/response | Accept or decline, version → receipt | Recipient or invited agency commander by kind / expired or wrong recipient |
| GET I/assignments and GET I/assignment-candidates | Status or search → own agency roster or eligible staff | Roster manager / partner manager querying foreign agency |
| POST I/assignments | User ID, direct or invite, expiry → 201 grant or offer | Manager / outsider, self or ineligible role |
| POST I/assignments/{id}/revoke | Version and reason → closed grant | Same agency manager / different agency |
| GET I/ingest-batches and GET B | Cursor or ID → summary, revision, counts, parent, allowed actions | Assigned analyst or joined commander / responder |
| POST I/ingest-batches | Name → 201 draft and parent ID | Assigned uploader / commander |
| PATCH B | Name and revision → updated summary | Current uploader / peer |
| POST B/files | Bounded client IDs, sizes, checksums, hints, optional product target → per-file receipts | Uploader / other batch owner |
| GET B/files and GET B/files/{id}/parts | Filter or cursor → exceptions or confirmed part numbers and checksums | Batch reader for files, owner for parts / foreign incident |
| POST B/files/{id}/sign | Bounded missing part numbers → fresh short-lived PUTs | Active owner / revoked owner |
| POST B/files/{id}/complete | Upload generation and manifest digest → 202 verification | Owner / mismatched object |
| POST B/preflight | Seal declared page set and revision → 202 inspection summary path | Owner / incomplete transfer |
| PATCH B/files/{id} | Correction, reason and revision → new plan revision | Owner before freeze / frozen plan |
| POST B/analyze | Expected plan digest and revision → 202 parent status URL | Owner with analysis permission / stale plan or read-only incident |
| GET B/steps and GET B/artifacts | Cursor, stage or state → progress or provenance and authorized links | Batch reader / removed user |
| POST B/steps/{id}/retry and POST B/resume | Attempt or waiting revision → 202 status | Authorized owner / already active or unapproved |
| POST B/cancel | Generation → 202 cancel receipt | Owner / peer or unrelated parent |

On resume, reconcile part numbers and sizes against storage before signing only missing parts. Complete multipart server-side from verified receipts. For single PUTs check generation and size before inspection. A waiting flight accepts only targeted supplemental products through files, sign and complete. Verify against its immutable input digest. Do not reopen original inputs. For review reuse existing domain commands where compatible. Add POST B/proposals/{id}/review for missing types with version, decision, correction and reason. Require assigned reviewer permission and object scope. Deny responder and stale decisions.

- Derive identity server-side. Reject unknown fields, unbounded arrays and arbitrary URLs. Use opaque stable cursors ordered by creation time and ID, default 25 and maximum 100. Keep query counts constant for 1 and 25 rows.
- Require Idempotency-Key on new mutations. Bind actor, operation, path and canonical body. Store receipt with effect. Reauthorize replays and regenerate ephemeral links separately. Return 409 on hash or revision conflict. Enforce a unique run per frozen revision even with different keys.
- Return 401 for invalid session, 404 for concealed objects, 403 for visible forbidden actions, 422 for invalid input, 429 for quota and 503 for saturation with Retry-After. Add localized problem codes and notification keys. Never return raw parser errors.

## Live delivery

Append version 1 events in the state transaction using the C2 incident counter and envelope. Keep events small and refetch authoritative details. Use `ingest.batch.changed` (batch, revision, state, counts), `ingest.step.changed` (parent, step, attempt, units, state, reason), `ingest.artifact.ready` (artifact, kind, layer revision), `ingest.proposal.changed` (proposal, review state) and `incident.assignment.changed` (grant ID, version, state, managers only). No signed links, coordinates or filenames. Account invitations use a separate inbox. Refresh My incidents on focus, reconnect and membership failure.

GET I/events with Last-Event-ID and JSON catch-up with since must apply identical object audiences. Deduplicate per incident and ID, advance through hidden gaps using next_since, reload snapshot on resync. Bound buffers and coalesce progress before appending. Preserve C3 input hash, units, CRS, model digest and deadline. Gate any unsupported request shape behind later contract work.

**Acceptance** — Register each method individually in the B4 matrix, including legacy routes, using all roles in 02. Exercise wrong parent, blocked account, expired session, replay and unknown fields. Replay fixtures on both clients, including an old client, revoked grant and lost stream.
