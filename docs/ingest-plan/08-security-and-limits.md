# 08 · Admission and containment

B2, B6–B7, B10, B13–B14, D5–D6, X1–X4. These are proposed trial ceilings for I5, not measured server capacity. Lower them when the host cannot reserve space. Refuse admission when any required budget is unset.

| Resource | Proposed starting policy |
|---|---|
| Manifest and signing | 100 entries per request, 10,000 leaves per batch, four transfers per user, 8 MiB parts and short renewable signatures |
| Storage | 2 GiB per source or leaf initially, 50 GiB incoming and 100 GiB expanded per batch, capped again by agency quota and available scratch. Split larger deliveries or submit folders. |
| ZIP | One archive level, 100:1 expansion ceiling per member and aggregate, 16 path components, 512 UTF-8 bytes per path |
| Decode | 64 megapixels per still, bounded raster windows up to 1024 × 1024 with total pixels and bands pre-budgeted, one hour per video, sample at most once per second and 3,600 frames per clip |
| Admission | One inspecting or running batch per user, two per incident, one heavy CPU slot across incidents. Limit sign calls by account and trusted IP, back off on 429. Preserve reserved SOS capacity. |
| Retry | Connect, read and total timeouts per dependency, two transient retries maximum at one layer, jitter and circuit breaker. Dead-letter exhausted attempts with visible reason. |

## Untrusted bytes

1. Reserve declared bytes and entry count transactionally before signing. Charge actual expanded, temporary, derived and retained bytes separately. Cap across concurrent batches and include retries. Stop before disk reserve, CPU time, memory, process count, file descriptors or queue limits are exceeded. Return 503 with Retry-After for saturation.
2. Use private generated keys such as `quarantine/{uuid}`, `incidents/{incident}/media/{asset}` and private staging `derived/{incident}/{run}/{step}/{artifact}`. Keep hashes in records and promote registered outputs to the media prefix required by `backend/src/rescuevision_api/jobs/products.py:78` and `backend/src/rescuevision_api/jobs/damage.py:116`. Resolve keys through authorized records. Never store by client path. Verify object generation, owner, byte length, part sequence and server-computed digest. Bind promotion to the exact checked bytes.
3. Parse ZIP directories under limits, then enforce them again while streaming. Reject absolute, drive, UNC, traversal, NUL, mixed separator tricks, normalized Unicode or case collisions, links, devices, encrypted, split, nested and unsupported entries. Reject inconsistent headers, overlapping entries, checksum errors and truncated streams. Never extract to user paths. Abort and discard the entire archive on structural or budget violation. Isolate ordinary invalid media as skipped leaves.
4. Allowlist formats by magic and full bounded decode, including JPEG, PNG, supported GeoTIFF and supported MP4 codecs. Reject executable, ambiguous or disguised content. Scan in quarantine with current signatures. Hold if scanning is unavailable. Use patched unprivileged sandboxed decoders without network, host mounts, external raster references, XML entity loading or shell interpolation. Limit metadata and generated previews. Never serve unchecked originals inline.
5. Apply identical controls to remote and precomputed products. Do not log filenames, raw GPS, metadata, signed URLs or media. Audit actor, opaque IDs, reason, bytes and disposition. Monitor storage headroom, oldest queue entry, lease loss, rejected bytes and cleanup backlog.
6. Use a proposed ten-minute PUT and sixty-second GET maximum. Revocation stops renewal and promotion immediately. Issued links can remain usable to expiry and downloaded bytes cannot be recalled. For stricter requirements require owner review of a revocable delivery path. No offline raw imagery. Expire cached field data under an approved offline window and wipe on sign-out or confirmed removal.
7. Proposed draft expiry is 24 hours of inactivity. Abort multipart uploads, release reservations and sweep orphan objects idempotently. Require owner schedules for originals, derivatives, embeddings, reviews, event history, audit, backups and remote copies. Respect legal holds and verify deletion across restores.

**Acceptance** — Test every ceiling at limit and one over, forged sizes, unavailable scanner, decoder timeout, concurrent reservations, abandoned uploads and a full disk. Prove no unchecked promotion and bounded cleanup. Measure B13 read and SOS targets under one heavy job against `docs/BACKEND.md:41` before increasing limits.
