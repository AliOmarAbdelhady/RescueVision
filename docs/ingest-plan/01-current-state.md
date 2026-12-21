# 01 · Evidence and gaps

Snapshot at `00c37d3`. Paths below are relative to the repository. For brevity, **API** means `backend/src/rescuevision_api/`, **Web** means `frontend/apps/web/src/features/incidents/` and **SQL** means `database/schema/`.

| Evidence | Consequence |
|---|---|
| `docs/VISION.md:11–17`, `docs/documentation/sources/section_3_1.md:24–29` | Platform sees all. Commander and analyst see actively joined incidents. Agency admin manages resources. Responder sees own operations and nearby alerts. Citizen sees own requests. I1 changes analyst scope and clarifies admin access. |
| `docs/documentation/chapter5/section_3_3.md:127–131,271–277,303–313,381–396` | Figures 3-7 and 3-23 connect agencies, missions and assignments. Figures 3-24 and 3-30 connect capture, job and run. UC-05 consumes UC-02. Keep provenance and at least one progress update every 30 seconds during execution. |
| SQL `02_identity_access.sql:33–57,84–106`, `03_incidents_operations.sql:5–38,54–95` | Users have agency and role. Incidents have a name, unique code, creator, polygon and agency participation. Mission assignments target a team or person. None of these rows records an individual incident grant. |
| `database/seed/01_reference_data.sql:42–62`, `docs/backend-plan/00-owner-decisions.md:73` | Platform receives every seeded permission but OD-27 separates operational authority. Agency admin has incident view and report generation. Commander creates and invites. Analyst uploads and analyzes. Responder has field actions. |
| SQL `15_security.sql:60–130,157–168,403–426`, `13_views.sql:41–48` | Active agency participation or historical status grants visibility, platform sees all. Lead and invited agency branches also expose incident rows. The view uses agency membership. Invitation response accepts management permission too. |
| SQL `15_security.sql:327,434–485,674–704` | Worker has broad service policies. Child objects follow parents or visible IDs. Own notifications and report shares have separate read paths. Changing the ID helper alone leaves gaps. |
| API `core/access.py:75–78,106–152`, `events/stream.py:176–189`, `database/migrations/20261214000200_event_log.sql:250–266` | Membership checks distinguish read from participation and mission ownership. Streams read fresh pages. Event policies use visible IDs and audience. Extend all three. |
| `docs/backend-plan/03-api-catalogue.md:104–110`, `docs/frontend-plan/07-roadmap.md:23,73` | Preserve declaration, editing, invitations and history lookup. Revisit invited list entries and eligible similarity targets. |
| Web `captures.tsx:95–124`, `capture-upload.tsx:40–46,68–93`, `register.tsx:7–32`, `analysis.tsx:21–24` | Capture upload selects media and band, supports parts, registers products separately and submits a selected task. |
| `contracts/openapi.json:19051–19215,22645`, API `imagery/service/__init__.py:77–128,315–400`, `imagery/schemas.py:104–114` | Session upload intents and incident jobs exist. The task vocabulary exceeds admission support. Stitch is disabled, embedding and detection have gates and damage requires a selected raster. |
| SQL `04_imagery_ai.sql:6–34,66–105`, `database/migrations/20261214001801_session_checksums.sql:1–22` | Sessions carry source and phase. Products link to sessions, runs to jobs. Migration replaces global image uniqueness with session checksums. Preserve that scope. |
| API `jobs/validation.py:33–90`, `jobs/worker.py:59–156,328–354`, `jobs/vision.py:58–59`, `docs/BACKEND.md:153–171` | Reuse quarantine, hashing, raster validation, outbox, lease and retry. Detection joins session images. Route explicit subsets to avoid analyzing unrelated files. |
| `docs/DECISIONS.md:12`, `docs/ARCHITECTURE.md:37–45,54–65`, `docs/AI.md:40–43` | Direct signed storage, transactional events, precomputed heavy products, one heavy slot and human confirmation constrain this design. |

## Report cross-check

The compiled report source is `docs/documentation/main/Project 1 Docs.source/package/word/document.xml:2` (XML document body, Tables 3-20 and 3-21, zero-based paragraphs 1755–1807). UC-01 requires overlap warning, commander acceptance and no incident data while invited. UC-02 asks for duplicate counts, missing-location correction or exclusion, high-altitude detection skips and retry. Preserve those alternatives when automating source and phase selection. See also the actor workflow at `docs/documentation/sources/section_3_1.md:8` and review screens at `docs/documentation/chapter5/section_3_3.md:240–243`.
