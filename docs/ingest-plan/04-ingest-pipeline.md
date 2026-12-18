# 04 · From bytes to review

B5, B7, B9–B12, C2–C3, A5–A6. Use one durable parent per batch from receipt through completion. Inspection is automatic so the summary can precede Analyze. Only Analyze releases processing.

```mermaid
flowchart TD
  Q[Quarantine] --> V[Inspect and expand safely]
  V --> H[Hash, extract metadata and group]
  H --> P[Preflight revision]
  P --> A[Analyze once]
  A --> F[Mapping flight]
  F --> O[Verified external or supplied products]
  O --> R[Raster tasks]
  A --> I[Close, oblique and thermal]
  A --> S[Satellite pair]
  A --> D[Decode video samples]
  D --> I
  I -->|video only| T[Track ordered video detections]
  A --> E[Embed eligible images]
  D --> E
  O --> E
  R --> U[Proposal review]
  I --> U
  T --> U
  S --> U
```

## Deterministic routing

1. Apply [08](08-security-and-limits.md) to every input. Hash verified bytes. Collapse identical leaves in one batch and intended session, preserving provenance for each occurrence. Reuse a session match only after authorization. Flag conflicting phases for review. No global duplicate signal. Similar-looking consecutive photos remain distinct.
2. Keep original and normalized EXIF/XMP GPS, altitude and reference datum, gimbal pitch and convention, focal length, camera model, pseudonymous sensor ID, thermal evidence, capture time and zone. Record video duration, stream and time base. Inspect raster CRS, transform, coverage, resolution, bands, acquisition time and provider. Mark missing or inconsistent values explicitly. Never infer location from a filename.
3. Partition by incident, source, phase and camera. Sort by normalized time then hash. Split by configured time gaps, discontinuous flight paths and incompatible optics. Estimate ground footprints from calibrated pose and height above ground. Require connected along-track and cross-track overlap and a minimum usable set under a versioned camera profile. Missing datum, uncertain clocks or contradictory metadata go to review. Create a capture session per compatible group after freeze.
4. Apply the following rules in order. Each row records its predicate, evidence, reason, rule version and exact input IDs. Embedding is additive. An optional later classifier may suggest a group for ambiguous files, subject to review.

| Match | Required steps and exceptions |
|---|---|
| Verified product manifest | Register by hash and flight association. Skip stitching. Only a validated orthomosaic releases its raster tasks. |
| Video container | Decode the supported stream at a configured time interval within frame and pixel budgets. Preserve source hash, timestamp and frame index. Route sampled frames by band for person detection, then track only ordered detections within that clip. Split at gaps. Thermal frames also get fire analysis. |
| Satellite GeoTIFF with trusted source | Match pre/post by incident, phase, time order, footprint, band compatibility and registration quality. Align to a recorded grid. Run change detection on the pair and damage on compatible post imagery. Missing pair waits for input. A generic TIFF alone proves no source. |
| Thermal still | Require sensor or band evidence. Run thermal-compatible person and fire tasks only. No RGB fallback. |
| Nadir RGB with validated overlap | One stitch request per flight for orthomosaic, DSM, DTM, point cloud and 3D Tiles. On verified mosaic fan out building segmentation, flood/hazard segmentation and road condition. Run damage with required footprints or masks when ready. |
| Oblique or close RGB | Person, fire/smoke and compatible damage tasks. Skip people above the approved altitude or ground sampling limit with a reason. Require usable scale for any scale-sensitive task. |
| Uncertain or incomplete | Ask for correction or exclusion. Never silently send a failed mapping group to close-up detection. |
| Every accepted image | Schedule IMAGE_EMBEDDING once per image, including frames and supported raster representations. Tile large rasters within budget and record aggregation. No recursive embedding of generated masks or previews. |

## Execution and recovery

- Persist a finite acyclic plan with explicit fan-in and per-artifact dependencies. Pin manifest hash, rule version, parameters and model digest at dispatch. Select input subsets explicitly. Never run an entire mixed session for one branch.
- Match task, band, quality envelope, approval, active digest, feature flag, adapter and service readiness. Missing approval becomes `WAITING_MODEL`, absent adapter `WAITING_CAPABILITY`, unavailable product `WAITING_INPUT`. Record all blockers. No placeholder predictions. No model calls with all capabilities disabled.
- On approval or a bounded reconciliation pass, recheck I6, scope, digest, inputs, expiry and cancellation before releasing only eligible nodes. Without I6 require authorized resume. Revoked models stop new work. A disabled adapter needs a separate implementation and contract review.
- Materialize ready work in bounded pages through the existing job and outbox transaction. Rotate incidents fairly. One CPU-heavy lease globally, including decoding. The parent and external polling never hold it. Use stable logical step keys and new linked attempts. Fence commits by current lease, run generation and authorization. Reconcile expired leases and orphan objects.
- Persist units done and total, last heartbeat and typed errors. Emit transitions immediately and progress at least every 30 seconds while running. Show separate completed, skipped, waiting and failed counts against the frozen plan. Unknown totals remain indeterminate. Successful work stays visible during waits.
- Retry transient failures at most twice at one layer with bounded backoff and jitter. Permanent invalid input requires correction in a new revision. Retry exhausted branches explicitly, reusing verified ancestors. Block descendants only. Cancel atomically stops admissions, invalidates leases and requests remote abort. Preserve already committed evidence. Ignore and clean late writes.
- Parent precedence is canceling then canceled, running or queued, waiting with reasons, then partial if any branch failed with useful results, failed if none succeeded, otherwise completed with skip counts. Human review has its own status. Store run provenance and review separately.

**Acceptance** — Shuffle identical inputs and compare normalized plans. Include mixed flights, ambiguous TIFF, high-altitude still and a broken video. Kill a worker after object write, retry one branch and cancel during promotion. Require one committed artifact per logical output and no duplicate reviews.
