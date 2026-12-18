# Incident browser

The account gate mounts the browser only for an authenticated profile.
Only status and the selected UUID enter validated router search. Changing
status removes the selection and starts a separate cursor chain. Lists use
summaries and details load only for one selection. The detail cursor pages
participating agencies. Profile, list and detail retain independent query
keys. A denied refresh replaces the previous detail with recovery controls.

Evidence review switches between detections and tracks within the same area.
Confidence and processing progress retain numeric labels alongside their bars.
Capture summaries and report grade counts adapt to the result width. Route
segments retain their travel order, with explicit text for unverified roads.

Run `pnpm --filter web test` from frontend for filter and scope-loss tests.

A preset with the routes layer can draw the inspected active route from RT-04.
The map and ordered road list share one authority check and disappear together
on disconnection, invalidation or mission route replacement. The line has no
per-segment geometry mapping. A warning identifies routes with unverified roads,
and the ordered list identifies each such segment. Lines over 10,000 points
and devices without WebGL use the list alone.

INC-16 follows the server assignment cursor on request in both clients.
A partial page cannot establish absence. Reject foreign assignments, duplicate
IDs or changes in mission authority between pages and request a refresh.

Capture inventory loads on demand (IMG-01–03,06–07). Use the session
summary for duplicate and GPS counts. Read a single image only after
selection, without requesting a signed URL. IMG-08 and IMG-09 remain
blocked by OD-25. An active participant with imagery.upload can create
sessions. Dates require an explicit time zone.

IMG-04,05,20 accept a JPEG, PNG or TIFF up to 500 MiB in an UPLOADING
or READY session. A frame index is required only for VIDEO_FRAME. Keep
the selected session open for local retry and check the server status
before choosing another file. VERIFYING is not acceptance. Storage needs
a configured HTTPS origin and CORS access to multipart ETags.

IMG-24 supplies counts, update times and the AI availability warning.
RP-13 exports a selected nonempty vector layer for the whole incident
or a validated CSV viewport. Exports can contain exact locations. Validate
the category-only properties and GeoJSON before saving. Never cache a file.

Raster catalog (IMG-10) discards signed URLs before caching. Each explicit
download re-reads the selected bounded page and checks its product, signed
lifetime, incident path, HTTPS origin and object size. The browser must be
able to access the object store. The console downloads packaged products
without rendering their contents.

IMG-21–23 and IMG-11 use analysis.run in an active incident. Supply
the expected SHA-256 for the GeoTIFF or mesh ZIP. After acceptance, enter
the rectangular bounds and explicitly register the product for this session.
The job status is separate from upload acceptance and model review.

IMG-12–15 list incident jobs and poll a selected job. Active participants
with analysis.run can request one supported task per capture session.
Stitching is disabled. Vision and embedding availability is server-controlled.
Retry follows the replacement job only after a matching parent check.
Successful processing never confirms evidence or creates a case in the UI.

CS-01–05 show proposed observations, model provenance, image box, posture,
confidence and uncertainty. OD-07 blocks review. Select a track to see up
to 200 path observations and ten nearby requests. Stop showing a movement
classification once a track is five minutes old. Scope all data to the
current incident. Load the case, road and hazard modules on incident entry.

Open the IMG-07 original on demand from the selected detection. Match
the incident, session, image and box before downloading. Show the pixel
box on JPEG, PNG and 8-bit RGB TIFF originals. TIFF up to 64 MiB and 16
million pixels is drawn as a reduced copy. Other TIFF files keep the file
download and the numeric box. Release the preview on close, denial or selection change.

CS-06 requires a current, eligible track and an active verifier. Compare all pages of existing cases, enter the observed count and confirm creation of a verified case. A conflict refreshes the comparison before a separate override decision. Existing links remain blocked. Both decisions recheck the selected evidence. The server enforces eligibility and duplicates at write time. No automated retry, detection review or mission assignment is implied.

BLD-01/04/12 load the paged inventory and incident-wide damage totals independently. Area filters affect footprints only. The damage preset draws validated footprints with list selection and no grade inferred from colour. Only a freshly authorized selected detail reveals the address. Pending grades stay distinct from confirmed counts.

BLD-06/07 compare the latest matching pre-event and post-event images independently of the paged assessment history. Missing imagery stays explicit. IMG-07 resolves only on request, checks the selected capture session and image, and disposes previews when the selection closes. An inference run ID identifies provenance when supplied. BLD-07 provides no model version or confidence.

BLD-02/05 require analysis.run and active participation outside historical or closed incidents. Create rectangular footprints in longitude/latitude order. The service checks containment and area. Only specified attributes are patched. Blank fields never clear stored values. No automatic retries.

BLD-03 shares the verified base-map upload flow with roads. Submit unique polygon features from OSM or Overture. Only the selected accepted intent can enqueue an IMPORT_BUILDINGS job. Track it separately from upload acceptance and retry a failed job explicitly.

BLD-08 requires an active assessment reviewer, a fresh pending assessment and a human decision. Corrections require a grade and reason. Rejections require a reason. Review never automatically requests pricing. BLD-09 stays unavailable under OD-26 with the translated refusal in both languages.

BLD-10/11 keep estimate history independent of grade review. For current classified confirmed or corrected grades, choose a price profile and inspect its rates. Missing floors require an explicit assumption. Show the returned interval, currency, rates, area, ratio, source, effective date and default flag. Missing inputs never undo a grade or imply zero cost.

RP-01/03 show the frozen snapshot, grade gaps, pending count, model versions and separate currency ranges. No live building or case totals are substituted. A known shared reference outside the incident workspace uses only the supplied incident and report IDs, entered locally. No shared-report discovery route exists.

RP-02 creates a draft only. RP-04–07 require separate decisions and a matching fresh read. A return requires a review note. A participating commander still needs server authorization from the authoring agency. The analyst draft refusal remains visible under OD-03. Any conflict requires refresh before another decision.

RP-08 publishes only after approval. RP-09 is a separate decision for published reports. Choose up to twenty distinct active ID-16 recipients. Already shared agencies stay excluded. Changing the recipient list resets confirmation. The server rechecks authoring agency, report state and recipient eligibility.

RP-10 requires report.generate plus analysis.run. OD-06 stays visible to blocked generators. Follow the keyed REPORT job without auto-publication. RP-11 resolves a fresh PDF only from a ready report. Recheck the snapshot on both sides of a credential-free signed transfer, restrict the origin and report path, and discard the object URL after saving. The browser reader caps PDFs at 32 MiB. Live storage CORS still needs deployment verification.

RP-12 is opt-in on one selected, non-excluded analyst scene. Request up to five matches and fetch one historical reference only when selected. Similarity never applies assessments, changes assignments or starts embedding jobs. Disabled tasks and missing embeddings use catalogued errors. The worker also accepts an explicit building_id with an eligible post-event orthomosaic. Building searches need a corresponding historical vector corpus.

Dispatch waits for a fresh incident read on reopen and a successful INC-27 read before showing SOS locations. A failed alert refresh hides the rows and response controls until retry succeeds. Acknowledgement and resolution also require active participation, a nonhistorical open incident and `sos.respond`. INC-28 and INC-29 recheck authority on submission.

An open assigned case can enter the existing route planner while the
incident is live and writable. The console reads the assigned mission on
demand, checks agency and status and preselects the case as destination.
Origin, vehicle, planning, alternative selection and saving remain explicit.
A changed assignment, stale read or loss of access removes the planner.

The damage layer switches between flat footprints and DEC-06 browser
extrusion on the same map. BLD-01 height_m supplies metres. Unknown heights
remain flat and the list retains the selected building and numeric height.
Prepared OpenDroneMap 3D Tiles are a separate product.

HZ-11 danger-zone inspection draws the returned multipolygon on demand.
The four outer bounds are a text alternative for orientation. They do not
determine closure or safety. Check the affected road list. Stale or denied
detail cannot keep a previous zone on screen.

MapLibre loads the optional public /maps/basemap.pmtiles archive on demand.
Use PMTiles v3 with 256-pixel PNG or JPEG tiles and plain-text attribution
in the archive metadata. Missing, incompatible or uncredited archives show
a localized notice. Incident features and their list alternatives remain
independent. No external map provider is contacted.

The shared-report panel offers RP-14 discovery or a direct reference.
Discovery reads one authorized page at a time and accepts only published
summaries. Opening a title fetches RP-03 with its incident and report IDs.
A failed or denied list refresh removes its details. Discovery never
requests the recipient's incident directory or enables author actions.

EV-01 track.stationary version 1 supplies one latest review target per
incident through either SSE or catch-up. While live, staff can explicitly
open that track. CS-05 supplies the displayed state and age. A stale
sighting suppresses stationarity and conversion. The event never creates
an assistance case or retrieves an original image.

For building similarity an authorized analyst opens a post-event capture
with registered rasters, enters one building ID and submits IMG-12 EMBED.
The server verifies coverage and task availability. A successful job offers
a separate RP-12 building lookup. The user chooses whether to inspect a
historical reference. Scene and building queries use separate cache keys.

IMG-10 masks display the returned run, source raster, task, model version
and digest. Missing provenance is explicit. The inventory does not infer
pixel masks from classification scores or treat them as reviewed grades.

CS-02 offers a map of one selected detection using its reported coordinates
and error in metres. A 64-sided spherical approximation represents positive
radii up to 100 km. Zero gives a point only. Polar, wrapped and larger
extents retain text evidence. No detection review or conversion is implied.

DEC-06 prepared tile inspection opens from a selected IMG-10 mesh on the
console HTTPS origin. Each selection renews authorization and reads the
stored ZIP directory, root manifest and one GLB with checked byte ranges.
The lazy Three.js view is local to one tile. It does not assemble adjacent
tiles, apply geographic transforms or assert a field position. Rotate and
zoom via buttons or orbit controls. Unsupported encodings, external files,
expired grants or unavailable WebGL leave the original download available.
Reopen for a fresh grant. Check a real prepared archive on the target GPU
before deployment. The CI fixtures exercise archive reads and UI lifecycle.

RT-03 and RT-04 guidance requires idle incident, mission, route list and
route detail reads. Pausing a refresh withdraws directions while the stream
can still appear live. A resumed invalidated route shows its stop warning.

IMG-10 orthomosaic preview accepts registered 8-bit RGB GeoTIFFs up to
64 MiB and 16 megapixels. The longest preview side is at most 2048 pixels.
Small north-up WGS84 rasters can be placed on MapLibre over the optional
basemap. Projected or rotated products stay in image space. Use the
original for measurements. Changing selection, refresh and access loss
unmount the view and abort pending reads. No raster pixels are persisted.

RT-01 offers a comparison map after planning. Highlighting a rank does
not select it for dispatch. For small route extents, request paginated
BLD-01 context on demand. Only recorded heights extrude. Larger extents
retain 2D comparison and ordered segments. No road elevation is inferred.

The dispatch board opens the paginated CS-07 queue on demand and shows
only matches for the selected mission. The API has no mission filter.
An empty page with a cursor is explicitly partial. Opening a case keeps
the mission selected and focuses the case panel for its own CS-08 read.

After setting a viewport in Map layers and exports, compare up to three
RP-13 layers. Each read is authorized independently. The combined snapshot
is limited to 5,000 records and the renderer to 100,000 points. Select by
layer and identifier on the map or in the 25-row list. Refresh, failure or
loss of access withdraws the combined data. No exported file is retained.

The incident list stays in the dispatch shell. Opening an incident or a
validated deep link loads the detail module with its own status fallback.
The cross-incident warning feed remains independent of detail loading.

The cross-incident review button exposes its expanded state to assistive
technology. Enter and Space toggle the same focused button. Expanded rows
wrap long names and isolate incident and warning text in either direction.

Access follows the capabilities the server returns with each incident. Without
`operations` the workspace shows the header, the participants and, for a roster
manager, the agency's own roster, and it sends no operational reads. A responder
also sees their own missions and SOS. Revoking keeps the number of unfinished
missions on screen. Offers come from the account inbox and never name an
incident before the person accepts. Assigning a mission gives missing access
only when the assigner chooses it and holds `incident.assign`.
