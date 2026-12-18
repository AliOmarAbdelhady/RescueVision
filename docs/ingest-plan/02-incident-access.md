# 02 · Who sees an incident

Proposed I1–I3. B4, B8, B12, D2, D5, M2, M4. Apply [07](07-database.md) in the database and the same predicates in the API. A grant narrows the incident set. It never grants a permission.

| Identity | Allowed example | Denied example |
|---|---|---|
| Active platform admin | List every incident and inspect administrative status | Operational declaration, roster edits, analysis or approval even with seeded permissions |
| Agency admin | Headers of actively joined incidents, manage own agency roster | Other agency roster, accepting agency invite, imagery and operational reports under I1 |
| Commander | Joined operations, own roster, lead declaration and edit, agency response, authorized approval | Rename a supporting incident, assign partner staff or upload as analyst |
| Analyst | Assigned joined incidents, own batches, authorized assessments and reports | Other joined incident, assignment edits or changing another uploader's batch |
| Field responder | Assigned incident header, own active team or direct missions, linked cases and routes, nearby alerts and permitted field commands | Unassigned incident even with stale mission, another team's case, raw imagery, batch or report |
| Citizen | Own request and status through citizen routes | Staff list, incident stream or job |
| Anonymous, blocked or deleted | Public entry points only | Every protected operation including replay |

## Grant lifecycle

1. Lead commander creates the incident and active lead participation atomically. For an overlap, offer the existing incident only if visible. Otherwise offer a blind coordination request without identifying the other operation.
2. Lead invites another agency. Only its commanders get a minimal invitation receipt. Accept activates participation, decline closes the offer. Pending gives no map, staff list or stream. Partner commanders manage their own people.
3. Commander or agency admin with new `incident.assign` selects active analysts or responders from their own participating agency. Direct assignment is immediate and sends a generic notice. For optional invitations, show an opaque offer in the recipient's account. Only that recipient can accept or decline while valid. Recheck both parties and participation on acceptance. No self-grant or role change.
4. Require an active individual grant before mission assignment. Team selection previews eligible members and explicitly adds missing grants only with authority and confirmation. Recheck on team changes. Mission completion never adds or renews incident access.
5. Revoke on removal, expiry, account disablement, agency or role change and participation withdrawal. Close pending offers too. Record actor, reason, time and version. Rejoining requires fresh grants. Warn command about open tasks and arrange reassignment without delaying emergency revocation.
6. Restrict closed and historical incidents to reads. Provision reference rosters administratively at migration, or via audited roster management for participating agencies. No implicit global history. A reference without participants stays platform-only.

## Enforce at every boundary

| Surface | Required intersection |
|---|---|
| Lists, counts, dashboards, exports, map tiles, bounds and 3D | Filter before aggregation, pagination and signing. Include incident and principal in cache keys. Validate every parent and child ID. |
| Search and similarity | Authorize query source and candidate incidents before ranking, snippets, counts or thumbnails. Drop revoked references on refresh. |
| Jobs, uploads, downloads, retries and stored command responses | Recheck before signing, replay, completion, dispatch and result commit. On lost authority stop work and quarantine late outputs. Another assigned analyst may start a new authorized batch. |
| Reports, shares, PDFs and notifications | Intersect incident and object visibility even after sharing. Check recipient at enqueue, delivery, inbox read and link open. Push carries no incident details. |
| Live, catch-up and phone | Recheck session, grant and audience each page and before flush. Drop buffered data and close on loss. Invalidate cached queries, layers, cursors and offline commands. Reauthorize before replay. |

**Acceptance** — Give one analyst two of twelve joined incidents. Check exact IDs and counts across all surfaces. Remove one while streaming, uploading and fetching a report. Require the next authorization check to deny all three, including retry with a previously successful key. Repeat for agency withdrawal and account suspension.
