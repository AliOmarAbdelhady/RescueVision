# Agency administration

ID-18 accepts a jurisdiction as a GeoJSON MultiPolygon. Choose a geometry
file up to 1 MiB with longitude before latitude, up to 100 polygons, up to 50
closed rings per polygon and at most 10,000 positions in total. The app reads
it locally and shows the rings and coordinate list before a separate confirmation.
No file leaves the browser. The PATCH carries just the geometry or an explicit
null when clearing. PostGIS checks topology and a refusal preserves the preview.

The admin map uses the shared local MapLibre worker and token palette. Without
WebGL the paginated coordinate list remains available. Own-agency administrators
and platform managers can edit. Other visible agencies are read-only.

The boundary map and its enclosing administration section have separate
landmark names in English and Arabic.

Facilities (CS-18–20) use team.manage. Creation uses the server's agency
default. Only platform administrators and the owning agency may edit.
Blank capacity fields preserve stored values. Submit changed fields only.

Hazard rules (HZ-14–16) require platform administration and rule.manage.
Use the translated code legend. A road accepts ANY alone. Asset and hazard
codes must match the operand and cannot repeat. Only {street} may appear
as a substitution. Changes affect server evaluation. The console never
executes rules or changes road state itself.

Valid presets expose facilities and hazard rules below the configured
widgets. These actions have no preset widget keys. Only the selected
panel reads its directory. Missing layouts retain the full fallback menu.

W9 keeps administration widgets and fallback controls outside the initial
dispatch bundle. A permitted preset widget or menu loads its module inside
an independent recovery boundary.

IMG-16–19 require platform administrators with model.manage in this menu.
Register an inactive version first. Supply evaluation metrics and the paired
ONNX path and digest separately. Check the version and digest and explicitly
confirm the metrics before activation. A fresh read must match the reviewed
record. See the concurrency limitation in docs/frontend-plan/05-gaps.md.

BLD-13–16 expose cost profiles under cost.edit_profile. Create metadata first, then set one occupancy and construction price or one grade repair ratio at a time. These keyed updates replace only the chosen entry. Currency is immutable. Decimal strings preserve the submitted precision. A profile has at most 40 unit prices and five ratios.

Directory rows use the shared disclosure action. The selected record opens
inline with a gold edge on the reading side. Narrow widgets stack status and
detail fields. On wider widgets, price ranges and repair ratios appear side
by side. Digests and price ranges retain left-to-right order in Arabic.

The audit table keeps its column headings visible while scrolling. It shows the action, record and timestamp from each loaded audit page.
