# Web console

Run `pnpm dev:web` from frontend. For authenticated use, serve the Vite
distribution through Caddy on the console origin. Browser login and writes
depend on the browser sending the correct origin and same-site headers.
No development proxy or browser storage credentials are used.

The header blur fades out below the wordmark. Light mode keeps the photograph
visible with local shading behind the identity and incident caption. Increased
contrast and reduced transparency use solid surfaces without the photograph.

The account screen restores the session through GET /api/v1/me. Paste
invitation and reset codes into the form. They stay out of URLs and
query keys. A password change clears the profile. If remote logout fails,
the screen clears local data and warns that the server session may persist.

Account requests use the generated client in packages/api. Tests cover both
interface languages, account denial, validation and cookie transport options.
Run `make check-ui` at the repository root.

The map slot follows the dashboard preset. Switch between zones and roads
when both are available. Choose an area in Road segments before drawing its
loaded pages. Dashed lines match the server closed-only filter. Solid lines
do not assert safe travel. The road list remains usable without WebGL or when
geometry exceeds the map budget. Selection works from either representation.

### Road network uploads

Production builds require VITE_STORAGE_ORIGIN to match the public HTTPS
console origin, without credentials or a trailing slash. Caddy proxies
signed uploads on that origin. See [Signed objects](../../../docs/DEPLOY.md#signed-objects).
Development and test builds still show the unavailable state when unset.
For the public site use `pnpm --filter web build`. Its final step installs the
[verified street map and fonts](../../../docs/DEPLOY.md#public-basemap).
Running Vite alone omits that step.

Use a GeoJSON FeatureCollection of 1–100000 pre-split LineStrings, each with
2–4096 coordinate pairs and properties.speed_kmh from 1 to 160. The worker
limits JSON to 32 MiB, below the multipart threshold. The browser sends one
signed PUT, then completes and checks verification status with backoff.
Pending uploads can replay creation with the original command key while the
screen is open. Switching accounts or leaving the incident discards local
file references and aborts active transfers. No signed URL is saved.
After verification select the source and confirm import separately. The job
receipt identifies the queued job. Follow its verified progress and, on failure,
confirm retry to follow the linked replacement. The original ID remains visible.

### Incident hazards

Participating analysts can report a point or a rectangle. Enter measured
uncertainty in metres and optional flood depth in centimetres. OD-01 blocks
responder evaluation and OD-12 blocks photo binding. There is no automatic
photo fallback. A human reviewer must open a report, select a transition and
confirm it. Confirmation of an expired suspicion is blocked. A hazard status
change never represents an alert resolution or a road reopening.

### Infrastructure and manual power

In an active participating incident, analysis.run or alert.resolve allows
point, straight-line or rectangular asset creation. Power starts as unknown.
Edit operator and voltage independently of geometry and power. Replacing the
geometry replaces the entire shape. A separate confirmed manual update records
the reported power state and optional note. The server evaluates hazard rules.
No client action declares a road reopened or an electrical asset safe.

### Compound alerts

The selected incident shows active and acknowledged alert pages separately.
Open one alert for source hazards, infrastructure power, distance and affected
road IDs. Acknowledgement records receipt only. Resolution and false alarms
each require a reason. After a decision reload authorized data, including any
visible road page. Another active alert may still close the same segment.
Closed alert pages are available on demand. Unavailable viewport filters
remain documented in the frontend gap list.

### Mission route inspection

Open a mission to read its route history on demand. Each selected detail must
match both mission and route, including the current mission active_route_id. Show ordered, unverified segments only after
a fresh detail read for an active route in a live participating incident.
Invalidation, supersession, loss of access or a stale connection suppresses
the segment list. The incident stream refreshes the scoped route queries.
A route estimate is descriptive and gives no guarantee of safe travel.

## Staff second factor

When prompted, enter the six-digit authenticator code or switch to a
single-use recovery code. A rejected challenge requires a new sign-in.
Administrators and commanders without MFA can only view their identity,
enroll or sign out. A server enrollment requirement also closes the console.
Use the displayed manual key locally within five minutes. Save the ten
recovery codes before dismissing them. The console stays closed until a
fresh profile confirms enrollment for the same account. No provisioning
link, proof or recovery set is stored in the URL, browser storage or Query.

### Dispatch recovery

Incident management, zones, missions and SOS each recover independently.
Retry a failed panel in place. A pending SOS confirmation stays open when
a neighboring panel retries. The same permission checks apply after retry.

### Console links

Incident links can carry a mission UUID, a positive safe segment ID and
the closed-only filter. The console resolves detail in the current incident
before offering actions. Switching incident clears its child selections.
A new viewport or road filter clears the selected segment. Browser history
restores these choices. Enter the viewport again after reload. Coordinates,
form drafts and notes stay out of the link.

The incident hazards panel applies optional west, south, east and north bounds
to both paginated lists. With the hazards layer enabled in the map preset,
switch between loaded reports and infrastructure. Selecting a shape focuses
the corresponding row. The list retains provenance and human review status
and remains available without WebGL or when geometry exceeds the map budget.

The alert banner always shows incident-wide active and acknowledged warnings.
Area search adds two separately paginated read-only lists. Clear the bounds
to close the search. Respond from the incident-wide detail after refreshing.

Team rosters use the name and role on the membership when visible and keep
the responder ID for disambiguation. Agency team managers can browse active
field responders without a team in their agency, or enter a known ID. The
server rechecks eligibility when the manager confirms the assignment.

Assistance cases start with open records. Switch to all cases or enter
area bounds. The caseId search parameter requires an incident and loads the
authorized detail directly. Open the paginated timeline on demand. AI origin,
human verification, danger and outdated sightings are independent fields.
Reopening a queue, case or timeline waits for a successful read on that
mount before displaying cached locations, case fields or notes.

On a participating live incident, a case verifier can manually verify a
detected case. A verifier with mission assignment permission can assign a
verified case to a nonterminal mission in the same incident. Both operations
require confirmation. Check a fresh case detail after a failure before retrying.

Case verifiers can correct counts, location and accuracy, building or
destination on open cases. Enter changed fields only. A new location requires
both coordinates and accuracy. Identical retries reuse the idempotency key.
The server checks building and facility references.

The cases preset layer draws loaded assistance locations only while the queue
is open. Select a point to focus its matching list entry. The list retains
coordinates and warnings without WebGL. Opening a case replaces the queue
with freshly authorized details and removes the layer.

The home language test waits for a signed-out profile response before
switching languages and unmounts the console before jsdom teardown.

Staff with case.verify can open Citizen reports in a visible incident.
The queue uses cursor pages and reads one selected report via intakeId.
A fresh read on each mount precedes rendering cached reports, including
their coordinates, description, attachment count and duplicate count.

Within the selected report, inspect one suggested earlier report or
compare open assistance cases. Case detail refreshes before showing its
existing link. A suggestion never submits a decision or loads its own
suggestions recursively. A denied comparison leaves the original visible.

Report photos require VITE_STORAGE_ORIGIN and an explicit selection.
CIT-13 authorizes each view. The reader validates the citizen object path
and selected media ID, then renders only a local object URL. Closing,
leaving or refreshing the report cancels the transfer and revokes the URL.

Only active participants with case.verify can decide a received or
verifying report in an open incident. Confirm a new case with headcount
and triage, link an inspected open unlinked case, mark a suggested
earlier report as the original, or give a reason for rejection. An
uncertain response requires a fresh read. Hazard and road conversion
remain unavailable under OD-31.
The platform admin queue explains OD-04 and OD-05 without calling the blocked CIT-19 through CIT-23 operations.

### Workspace navigation

The signed-in console places the incident register, incident map and inbox together.
The overview follows the first active incident or the first result of a status filter.
Active incidents counts the whole accessible active list. The other four counts
refer to the named incident. A plus marks a loaded page with more results and a
dash means a count is unavailable. Opening the incident keeps its detail controls
and the agency map preset. The map combines the incident boundary, building damage
grades, hazards and zones with roads when the boundary fits the viewport limit.
Layer switches filter the loaded features. The reference grid has no distance scale.
The sidebar contains the account details and sign-out action.
The rail links to each region. Incident shortcuts jump to the relevant section
without replacing the current selection. The preset controls agency art and widget
order. The wallpaper is rendered once behind the shell. Compass marks and a continuous
gold sweep decorate controls without indicating live data or progress. Increased
contrast and reduced transparency remove the artwork, and reduced motion keeps the
instruments still.

### Citizen services

Open Citizen services from staff sign-in. The web and mobile forms share phone
and SMS validation. The citizen API issues a bearer session. The browser keeps
it in memory for the current page only, omits staff cookies and uses a separate
query cache. Reloading requires verification again.

The browser sends requests online. Retry an uncertain delivery from the same
form to reuse its idempotency key. Check My help requests before resubmitting
after a reload. The field app retains its separate device queue.

### Incident map inspection

Choose **Inspect map features** to browse visible records in groups of ten with
the keyboard. Map clicks and list selections share a highlight. Select a zone
in incident detail to update the zone selection. Only recorded building heights
can be raised, and changing between 2D and 3D keeps the selected record.
If the combined view exceeds 5,000 features or 100,000 points, the list remains
available. Hide layers to reduce the amount of geometry drawn.
