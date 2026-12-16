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
