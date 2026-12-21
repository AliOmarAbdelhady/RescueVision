# feature: missions (mobile)

Assigned cases/areas for this responder. Scope: mission list, mission/area detail,
status transitions (assigned → in-progress → done), links into `case/[id]` route.
Data via `useMissions` / `useMission(id)` hooks from `@rescuevision/api`.

RT-05 opens on request and uses the authenticated Expo streaming transport for incident updates.
Show ordered segments in groups of 25 only with a live stream, open participating incident,
open mission and matching active route. A withdrawn, superseded or invalidated route has no
directions. The numbered timeline continues across pages. Numbers indicate travel
order, and unverified segments carry a text warning. Leaving the foreground
closes the detail and its subscription. No offline navigation.

Open progress to read INC-19 history, current incident participation and the
saved INC-18 command. Confirm start or completion separately. Starting ends
assignment responses. Unconfirmed decisions stay in SQLite until an explicit
same-key retry or reconciliation. Check history before clearing a conflicting
or expired decision. Sign-out waits for a write and warns about pending work.

For team assignments, check only the selected team's paginated ID-28 roster.
The current actor must be an active leader of that team to see the response
controls. No roster is loaded per row. INC-21 rechecks authority on submission.

Assignment responses use the SQLite queue. An unresolved answer restores
the same choice and read-only decline note on reopen. Retry explicitly with
the original idempotency key. A withdrawn assignment in a visible mission
offers local review and removal only. Never replay an answer on mount.

My assigned cases uses CS-08 on demand with at most two pages in the
field list. Selection refreshes membership before a single CS-10 read.
A removed assignment or changed mission hides the location. Leaving the
foreground closes the list and selection.

The case toggle shares the signed list header with the SOS panel. The
collapsed section consumes no virtual rows. Only render a case footer
when another page is available, preserving the six-row initial window.

Open a current assigned case to read its CS-16 timeline. Display one
page at a time and restart from the first page when needed. Notes are
literal because CS-16 has no discriminator for system-authored text.
Reopening requires a fresh read before exposing any cached note.

The selected case shares its foreground incident stream with SOS and
routing. Incident reconciliation also refreshes active CS-08 pages for
the same actor and agency. A denied stream hides the case list until
the selection closes. Membership changes remove the detail and timeline.

For an assigned case, check active participation before updating START
triage or reporting en route, on scene, rescued or deceased. Confirm
explicitly. Save to the case queue before transmission and check the
refreshed case after delivery. Retry a pending change with its original
key or hold for review. Review removal is limited to the selected case.

RESCUED remains closed except for reporting TRANSPORTED. Select the
facility that actually received the patient from CS-18 and confirm
its name and ID. Available capacity is informational. An unconfirmed
transport can only retry against its original listed facility.

For open assigned cases, review a headcount or location correction before
confirming a CS-11 patch. A CS-17 note or location sighting instead appends
to the timeline. Enter coordinates manually for a reported sighting.
The exact pending choice is displayed before a retry.

The optional case photo uses the same picker as SOS with the distinct
CASE_PHOTO purpose. Hold one draft in the signed actor and agency view
for its incident and case. After a picker interruption, reopen the same
case and resume explicitly. Only a verified upload can be attached.
The queued CS-17 event stores the media ID, never file contents.

CS-09 field reports use the active incident selector and require both
incident.view and hazard.report. Save a count, point, accuracy and optional
note locally. Review one saved report at a time and explicitly send that
record. Closing the panel drops unsaved input. Reopen it to recover saved
work for the same actor and incident. Only a server receipt identifies the
created case. Set an unresolved report aside before removing it locally.

Route guidance requires idle reads for the mission list, selected mission,
incident access and assigned route. An offline pause can leave the previous
response in cache. Hide directions through the pause and refresh, and show
the stop warning if the resumed read reports invalidation.

Selecting a mission with incident.view subscribes to its existing live
stream and shows active and acknowledged warnings separately. Expand a
warning for power treatment and affected segments in groups of 25. The
field controls are read-only. A stale stream disables inspection and hides
previous detail. A denied read removes the affected warning data.

The other field reports panel explains OD-01, OD-12, OD-30 and OD-26
before data entry. It cannot save observations as people reports or write
to any queue. Removing report access hides both panels.

RT-05 lists each turn with its street name and length, and offers the route on
a street map in MapLibre Native. The basemap and its label glyphs come from the
console origin (`/maps/`), styled by `@rescuevision/ui/streets` from the theme
tokens. The map needs no
location permission and keeps no offline pack. The road segment list stays one
tap away and opens by itself when the service sends no turns. Reject degenerate, polar, wrapped and
oversized geometry. Keep ordered segments available if the renderer fails.
On both platforms check panning, zoom, Arabic labels and loss of guidance
during refresh. Native rendering still needs device verification.

Only exact finite longitude and latitude pairs reach the native map.
An invalid pair disables the map and leaves the segment list intact.

The route map can show a single layer or all three together. Each layer clears its own stale, paused or denied rows and keeps separate paging controls. INC-09 is
incident-wide. RD-01 closed roads and HZ-01 require a validated route
bounding box. Context uses two cached pages per layer at most and a shared 20,000-point
rendering cap. The list retains hazard origin and review status. No
context layer can approve an observation or alter an assigned route.
