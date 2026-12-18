# 07 · Storage and the owner policy change

D1–D6, B4, B8, B11. Proposed logical schema. Use UUID keys, UTC times, constrained states and immutable incident bindings. Avoid duplicating images, raster products or inference runs.

| New relation | Constraints and indexes |
|---|---|
| incident_assignments | Incident and agency FK to incident_agencies, user FK, role at grant, issuer, state, invited/accepted/expires/revoked times, reason and revision. One pending or active row per incident and user. Check expiry order. Index user, state, incident and agency roster. |
| ingest_batches | Incident, uploader, trimmed name (1–160), state, manifest hash, routing version, revision, reserved bytes, unique parent ID. Index incident, created time, ID. |
| ingest_files and ingest_parts | Unique batch and client token, archive parent and ordinal, server key, generation, expected and verified size, checksum, media facts, skip reason and duplicate link. Unique file, generation and part number. Store remote upload ID privately. |
| ingest_groups and group_inputs | Batch, phase, source, profile, session, coverage and corrections. Unique membership per primary group input. Index session, checksum within batch and coverage with GiST. |
| ingest_runs, ingest_steps and step_edges | Parent run unique per batch, frozen revision, cancellation generation, status and counters. Unique run, operation, input digest and recipe. Same-run dependency FKs, no self-edge, ascending topological rank. Index ready state and both edge directions. |
| step_attempts and ingest_artifacts | Unique step and attempt, unique processing job link, lease generation, remote receipt, input and output hashes, quality, product or run FK, storage key and review reference. Unique logical output per step, kind and shard. |
| ingest_reviews | For outputs lacking domain review only. Artifact, revision, reviewer, decision, reason, correction and time. Append-only history and one winning transition per expected version. |

Index every FK. Carry incident through composite parent keys or enforce same-incident joins with constrained writes. Lock participation and user on grant, serialize revocation against publication, and reject stale role or agency. Audit grants, corrections, publication, review and cancellation. Keep parent status outside the heavy queue. Each executable attempt creates its processing job and outbox atomically. Separate bulk receipts avoid stretching the legacy purpose, session and ten-minute expiry checks in `database/migrations/20261214001200_upload_intents.sql:5–32`.

## I3 · Exact proposed policy semantics for owner adoption

The owner must apply the same guards to migration-defined event and upload policies (`database/migrations/20261214000200_event_log.sql:250–266` and `database/migrations/20261214001200_upload_intents.sql:50–58`). Target `database/schema/15_security.sql:47–147,157–168,317–331,403–709` and the matching deployed policies. This is a specification for an owner change. All unspecified access remains denied. Define these predicates from the transaction identity only.

| Predicate | True exactly when |
|---|---|
| U | app.current_user_id() is present, active and undeleted |
| J(i) | U and the current agency is active and has ACTIVE participation in i |
| G(i) | A row exists for i, current agency, current user and current role with state ACTIVE, accepted_at at or before statement time, revoked_at null and expires_at null or strictly after statement time |
| V(i) | U and (platform admin or (incident.view and J(i) and (role in {COMMANDER, AGENCY_ADMIN} or (role in {ANALYST, FIELD_RESPONDER} and G(i))))) |
| W(i) | V(i) and J(i) and i is neither historical nor CLOSED |
| R(i) | V(i) and role in {COMMANDER, ANALYST} |
| Manager(i,a) | J(i) and V(i) and a equals current agency and role in {COMMANDER, AGENCY_ADMIN} and incident.assign |

1. Replace `app.visible_incident_ids()` with exactly the IDs satisfying V, empty array on no identity. Remove the historical union. Make `v_user_visible_incidents` security-invoker and return only current user paired with V. Restrict partner, led, shared report and own mission helpers to V, with non-declined, unreleased direct or current team membership for missions. Restrict invited IDs to the commander response operation. Use fixed-path, owner-controlled nonrecursive helpers with explicit execute grants. Never take a caller-selected identity.
2. Replace `incidents_read` with V(id) alone and `incident_agencies_read` with V(incident_id) and (role is commander or platform admin or row agency equals current agency). Remove the lead, invited and own-agency bypasses. Use a narrowly granted transactional declaration function for commander plus incident.create, own lead agency and own creator. Insert incident and ACTIVE lead before returning through V. No standalone creation or deletion by app role. Lead edits require W, commander, incident.create and current lead on both images of the row. Only a joined lead commander with incident.invite may invite. Only invited commanders may answer via a scoped function returning a receipt.
3. Assignment SELECT requires Manager or (V and self). Pending users see only an opaque account offer via a restricted function. Revoke direct assignment DML. Grant transition functions enforce 02 and Manager on old and new rows, except recipient response with matching pending offer and system expiry. Historical roster maintenance grants no operational writes.
4. Add restrictive SELECT guards to every incident table, intersecting existing domain policies. Require V for headers, R for operational imagery, jobs, embeddings, reports and ingest, and V plus existing audience plus subject access for events. Platform gets explicit read-only administrative metadata projections. Agency admins get headers and own roster only. For field objects require V and (R or responder with own task, own submission or authorized nearby alert as applicable). Child rows require a visible parent via EXISTS. No generic responder read of incident contents.
5. Move the share alternative **inside** the R guard for reports. Require readable parent for report_shares. For notifications require self and either a genuine account-only notice without incident subject or V plus readable subject, including mark-read. Apply the same recipient test to delivery. Restrict event counters to V, upload intents to owner and applicable subject scope, including citizen-only paths separately. Reject null incident shortcuts for incident media.
6. For operational INSERT use W AND action AND object scope in WITH CHECK. For UPDATE use that conjunction in both USING and WITH CHECK, for DELETE in USING. Preserve column restrictions. Split permissive FOR ALL policies or add restrictive guards so UPDATE and ALL cannot broaden reads. Batch mutations additionally require analyst, own batch and imagery.upload, plus analysis.run for execution. Reviews require assessment.review and R. No app writes to attempts, outputs or lease state.
7. Enable RLS on every new table. Exclude them from blanket service and analytics policies. No citizen or analytics grants on new rows. Give worker only scoped claim, read-input, publish and cleanup operations tied to current lease and initiating user's continued authority. Keep worker off assignment management. Preserve isolated citizen self-service. Test security-definer paths, partitions and direct grants separately.

## Cutover and proof

Expand with timeouts and concurrent indexes. Backfill only signed-off rosters, using active mission links as review candidates. Dry-run per-user set differences, including history, and resolve missing active responders before cutover. Deploy compatible readers, drain old streams and workers, switch policies atomically, invalidate caches and verify under real logins. Contract obsolete paths in a later release. On failure disable ingest and fail closed, roll forward with corrected grants. Never restore agency-wide visibility as rollback.

**Acceptance** — Run as app with each identity in 02 on a reused connection, then citizen, worker and readonly. Assert exact SELECT sets and rejected INSERT, UPDATE and DELETE across two agencies, invited lead peers, revoked grants, expired grants at equality, historical rows, shared PDFs, notifications, view, helpers, parent swaps and event replay. Race withdrawal against promotion. Verify fresh install and upgraded schema agree.
