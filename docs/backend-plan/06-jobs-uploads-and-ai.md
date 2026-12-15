# Jobs, uploads and AI

Heavy work never runs inside a request. The API records what must be done and answers at once (202); the worker does it and reports through events. The AI services only run models: they never see the database or the internet (ARCHITECTURE, DEC-07, DEC-09).

Built in roadmap phase 4 (worker, outbox, uploads) and phase 8 (AI).

## Job queue

### Lifecycle

```
API transaction (one commit, B11):
  business rows  +  processing_jobs (QUEUED, payload)  +  outbox (kind JOB)  +  event job.progress 0%
                                   │
worker relay:  outbox row ──> Procrastinate job (queueing_lock = processing_jobs.id)  ──> outbox.dispatched_at
                                   │
worker task:   claim ──> RUNNING (lease, heartbeat every 10 s) ──> progress events (at least every 30 s)
                     ──> SUCCEEDED + results + job.finished
                     └─> retry (transient errors only, at most max_attempts) ──> FAILED + error_code + job.finished
```

- **Two drivers.** The API uses SQLAlchemy with asyncpg. The worker process also uses Procrastinate's psycopg 3 connector (`PsycopgConnector`) for the queue, with `search_path = procrastinate, public` (MIG-06). Both log in as `rv_worker`.
- **Why the relay (OD-15):** Procrastinate cannot join our asyncpg transaction. The outbox row commits with the business change; the relay defers the Procrastinate job and sets `outbox.dispatched_at` in the same psycopg transaction, so a crash either does both or neither. `queueing_lock` (the job ID) only guards while the job waits in `todo`, so each task also starts by moving its `processing_jobs` row from `QUEUED` to `RUNNING` with a conditional update; a duplicate that slips through finds nothing to do and exits. The app role never touches the `procrastinate` schema.
- **Leases:** Procrastinate heartbeats; a periodic task finds stalled jobs and either retries or fails them. Every task is safe to repeat (B11): it writes results keyed by job and tile, so a second run overwrites instead of duplicating.
- **One heavy job at a time (A5, B6):** all AI tasks share `lock="ai-heavy"` with mutex mode. The API refuses a new heavy job with 503 and `Retry-After` when the queue depth is above its limit.
- **Visible failure:** `processing_jobs.status = FAILED` with `error_code` and a translated message key. Retry (`POST .../jobs/{id}/retry`) creates a **new** `processing_jobs` row with `retried_from_job_id` pointing to the failed one; the failed row stays as history (MIG-06).

### Job types

| Type | Started by | Does | Status |
|---|---|---|---|
| `ANALYZE` | `POST /incidents/{id}/jobs` with type `ANALYZE` (analyst) | tiles the post-event imagery, calls `ai-damage` per tile, stores runs, masks and proposed assessments, then cost estimates | 8.4 |
| `ANALYZE` (vision tasks) | the same, with task `PERSON_DETECTION` | calls `ai-vision`, stores `PENDING` detections and tracks; refused with `task_disabled` until a model is promoted | 8.5, behind a flag |
| `REPORT` | report generation | freezes the statistics snapshot and renders the PDF | 9.1 |
| `EMBED` | after an image is accepted (when similar-incident search is on) | calls `ai-embed`, stores the vector | 9.3, behind a flag |
| `IMPORT_BUILDINGS`, `IMPORT_ROADS` | an admin or analyst imports open map data through an upload of purpose `BASE_MAP_IMPORT` | parses, validates geometry and SRID, upserts footprints or the road graph | 8.6, 5.2 |
| `REGISTER_RASTER` | an upload of purpose `RASTER_PRODUCT` (orthomosaic, 3D tiles prepared before the demo) | checks the hash and metadata, registers `raster_products`, raises `layer.available` | 8.7 |
| `STITCH` | none in the demo | refused with `job_type_disabled`; products are imported (OD-24) | not built |
| `ROUTE` | none | route planning is synchronous (NFR-PF-03, 5 s) | not used |

Upload validation is a worker task (`validate_upload`), not a `processing_jobs` type: it is internal plumbing and has its own status on the upload intent.

Periodic tasks: outbox relay sweep, stalled-job recovery, the push, SMS and e-mail senders, deletion of objects listed in `platform.deleted_objects`, and the **retention task** (OD-35): it deletes expired events (moving `min_retained_seq`), position history, idempotency keys, one-time codes, expired sessions, abandoned upload intents, and personal data past its period, in small batches through owner-approved functions. It is tested with a clock-advance test (step 10.4).

## Uploads (B7, NFR-RL-03)

```
1. client  POST to the domain's upload route (declared type, size, metadata; Idempotency-Key):
             /api/v1/incidents/{id}/capture-sessions/{sid}/upload-intents  (CAPTURE_IMAGE)
             /api/v1/media/upload-intents                                   (staff photos: HAZARD, CASE, SOS)
             /api/v1/citizen/media/upload-intents                           (citizen, REQUEST_PHOTO)
             /api/v1/incidents/{id}/import-upload-intents                   (RASTER_PRODUCT, BASE_MAP_IMPORT)
2. api     checks the domain permission and limits, creates the upload_intents row (PENDING),
           generates key quarantine/{incident}/{uuid7}, returns a pre-signed PUT URL (10 min).
           Files above the multipart threshold (for example 100 MB) get CreateMultipartUpload
           (s3_upload_id stored) and one pre-signed URL per part.
3. client  PUT the file (or its parts) straight to SeaweedFS
4. client  POST .../upload-intents/{id}/complete (Idempotency-Key; for multipart, the part ETags,
           and the API calls CompleteMultipartUpload)
5. api     HEAD the object (exists, size within the declared size), status UPLOADED, queues VALIDATE_UPLOAD
   client  GET .../upload-intents/{id} for the status (PENDING ... ACCEPTED or REJECTED with a code)
6. worker  reads the first bytes for the real type (libmagic), opens images with Pillow under a pixel limit,
           GeoTIFFs with rasterio (driver, CRS, size) before reading pixels; computes SHA-256;
           rejects duplicates; copies to the private bucket under the final key from Table 3-44;
           deletes the quarantine object; creates the images or media_files row; status ACCEPTED (or REJECTED with a code)
```

- Object keys are always generated by the server; client file names are never used.
- Four upload routes (capture images, staff photos, citizen photos, imports), each checking its own permission: `imagery.upload` for captures; for staff photos the `purpose` maps to the domain permission (`HAZARD_PHOTO` -> `hazard.report`, `CASE_PHOTO` -> `case.update` or `case.verify`, `SOS_PHOTO` -> `sos.raise`) plus incident membership; the citizen's own session for citizen photos; `analysis.run` for imports. They share one service in `core/storage.py` and one worker task.
- Rejected, expired and retained-out objects are added to `platform.deleted_objects` in the same transaction and deleted by the worker, so a crash never leaves an orphan (MIG-07).
- Final keys follow the report's layout (`incidents/{incident}/captures/{session}/raw/{image}`, `incidents/{incident}/media/{media}`, and so on), so one incident's files can be listed and deleted together.
- Downloads use short-lived pre-signed GET URLs issued after an authorization check, with `Content-Disposition: attachment` for anything that is not an image shown in the app.
- Allowed types: JPEG, PNG and WebP photos; JPEG and GeoTIFF imagery. Limits are settings (for example 15 MB photos, 500 MB GeoTIFF).
- A capture session can be resumed: images already accepted stay; the client asks for new URLs for the rest (NFR-RL-03).
- SeaweedFS needs botocore configured with `signature_version="s3v4"`, path-style addressing and `request_checksum_calculation="when_required"` and `response_checksum_validation="when_required"` (botocore 1.36 and later add checksums by default that S3-compatible stores may not support). Pre-signed URLs must be signed with the public endpoint the client uses (through Caddy), not the internal one.
- Virus scanning (ClamAV) is optional and off for the demo because of memory; strict type checks, re-decoding, private buckets and `nosniff` are the controls.

**Bad-file fixtures** (tests): wrong real type, decompression bomb, truncated JPEG, GeoTIFF without CRS, file larger than declared, upload to another user's intent, expired intent, double completion.

## Calling the AI services

### Contract (C3)

Request from the worker to `ai-damage`, `ai-vision` or `ai-embed`:

| Field | Meaning |
|---|---|
| `job_id`, `tile_id` | for logs and idempotency |
| `input_key`, `input_sha256` | object key in SeaweedFS and its hash; never a URL |
| `crs`, `units`, `gsd_m` | coordinate system, units, ground sample distance |
| `model`, `model_version`, `model_digest` | which model must answer |
| `deadline` | absolute UTC time after which the service stops |

Response: results per item with `confidence`, provenance (`model`, `version`, `digest`, `latency_ms`), and either `results` or a typed `failure` (`unknown_model`, `digest_mismatch`, `bad_input`, `unit_mismatch`, `timeout`, `overloaded`). A missing or uncertain model gives "unknown", never a guess (A6). The service rejects external URLs, unknown models and unit mismatches before any work. The same golden requests run in the service's tests and the worker's tests.

### Client behaviour (B10)

- `httpx.AsyncClient` with connect, read, write and pool timeouts, plus a total deadline with `asyncio.timeout`.
- At most two retries, with jitter, only for connection errors, timeouts and 502, 503, 504, at one layer only (no transport retries, no Procrastinate retry for the same failure).
- A circuit breaker per service with an injectable clock: after repeated failures it opens, jobs wait (`QUEUED` with reason "AI unavailable"), and the rest of the API keeps answering (NFR-RL-04, DEPLOY "When the AI services are down").
- Model results are always stored as proposals: assessments with `review_status = PENDING`, detections with `review_status = PENDING`, hazards from AI with `status = SUSPECTED`. Nothing an AI service returns changes a case, closes a road or dispatches a team until a person confirms it (A6, NFR-SF-01, OD-18).

### Model registry

`ai_models` holds name, version, task, digest, weights key and evaluation metrics. Only a model with weights, digest and metrics can be active, one per task (MIG-10). The worker asks the registry which model to use and sends its digest; the service checks the digest of the file it loaded at startup and refuses a mismatch.

### Who builds what

- **Backend (this plan):** the worker, the AI client, the job types, the storage of results, and a **fake AI service** that implements the contract with fixed answers, used by every backend test and by flow 1 until a real model is promoted.
- **AI area ([AI.md](../AI.md)):** the service template in `ai/serving/template/`, one service per model family, ONNX export with parity tests, model cards and promotion (A1 to A5). The contract lives in `contracts/ai/` and changes in its own PR before code uses it (C1, C3).

## Failure behaviour

| Failure | What users see | Recovery |
|---|---|---|
| AI service down or breaker open | job waits; the map shows "AI unavailable" on the affected layer | breaker half-opens after its cool-down; the job continues |
| Worker killed mid-job | job stays `RUNNING` until its lease ends | stalled-job task re-queues it; the task repeats safely |
| Job keeps failing | `FAILED` with a reason | analyst retries after the cause is fixed |
| Upload abandoned | intent expires | cleanup aborts any multipart upload and deletes the quarantine object |
| Outbox relay down | job stays `QUEUED` | relay sweep picks it up on restart |

### Staff upload implementation (4.3)

The upload bucket covers creation and completion. The read bucket covers
status. The idempotency store retains the intent UUID only. A retry of a
pending creation signs new URLs for the remaining lifetime. PUT signatures
bind the expected length. Clients send the declared content type on a
single PUT. Multipart uses 8 MiB parts and ascending ETags. Completion checks
the object length and returns a polling path. The worker needs the system
file utility backed by libmagic, Pillow and rasterio. It promotes exactly
the local bytes that passed checks. Quarantine cleanup waits until the
signature expires to cover a second PUT using a still-valid URL.

The staff endpoints cover capture images, incident photos and imports.
Citizen routes depend on the citizen session in step 6.2. Base maps currently
accept GeoJSON FeatureCollections up to 32 MiB after download. The importing
domain must still validate individual geometries and attributes.

### IMPORT_ROADS

Provide a FeatureCollection of LineString roads split at junctions. Endpoints
with the same WGS 84 coordinates become a shared node. Each feature requires
speed_kmh (1 through 160), with optional name, road_class and oneway. Supply
one-way roads in the permitted direction. The worker verifies the promoted
object digest and current requester access. It rolls back the graph if any
edge falls outside the incident, loops, has no travel time, or exceeds storage
limits. It leaves an existing network intact. A successful import publishes
one layer.available event naming the job and the roads layer.

MIG-17 limits duplicate image checks to a single capture session. Media uploads use the
uploader's own media for duplicate detection. Upload decisions cannot disclose that a
different incident or citizen holds a copy.

The C3 worker contract is generated from jobs.ai.Inference and Reply. The golden fixture
in contracts/ai/damage.json exercises the test-only service adapter. Each request uses a
private service hostname, port 8000 and /infer. Redirects and compressed replies are
refused. Responses are limited to 2 MiB and 1,024 predictions. Bounding boxes use
normalized left, top, right, bottom coordinates. Damage probabilities are ordered
NO_DAMAGE, MINOR, MAJOR, DESTROYED. No score is inferred from the chosen grade.

A call has a 60-second maximum and the shorter supplied absolute deadline. Three
failed calls open that service's circuit for 30 seconds before one probe is admitted.
The worker must separately handle a typed failure. A model mismatch or invalid response
does not produce a proposal.

The damage worker reads an accepted raster object, checks the stored hash and creates
bounded north-up GeoTIFF windows. It submits each window under a deterministic identifier.
A response supplies normalized bounding boxes and all four damage probabilities.
The worker matches building representative points against these boxes and records one
pending proposal per matched building. A proposal never supersedes the human verdict.
A returned box is not a segmentation mask. Mask products need a model that supplies
pixel labels. Cost estimation follows human confirmation. Storage and AI unavailability
defer the durable job by 30 seconds. Jobs with invalid provenance fail explicitly.

RV_VISION_ENABLED defaults to false in both processes. The backend maintainers own this
temporary flag through 2027-06-30. Enabling it requires A3 review. PERSON_DETECTION
uses at most 512 images with known capture time, footprint and GSD at most 5 cm.
The worker verifies each detection falls inside its image footprint, records visibility,
posture and error radius, and groups matching tracker IDs within a run. Review remains
PENDING. No detection creates a case. Stationary classification and crop products are
unavailable until the service supplies motion and crop evidence.
