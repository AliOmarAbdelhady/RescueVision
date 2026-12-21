# 05 · Stitching without blocking dispatch

DEC-06, B7, B10–B11, A5, D6. Plan for a thousand-photo reconstruction to occupy a large-memory machine for hours. This is a capacity risk to measure, not a benchmark.

## Default path

Keep stitching and 3D generation outside the demo server. Export a flight manifest of authorized input IDs, hashes, camera profile and expected products for approved offline preparation. The analyst attaches precomputed files through the batch uploader. Match the flight manifest digest, acquisition window, phase and coverage before releasing dependents. A standalone precomputed survey can declare its own source manifest. Mark its provenance separately.

A missing mosaic leaves that branch at **Needs product**. Photos, video and embeddings can proceed independently. Accept individual verified products even when optional elevation or 3D outputs fail. Show exactly which products are absent.

## I4 · Proposed owner amendment to DEC-06 and architecture

> Keep browser 3D rendering and precomputed demo products. Outside demo mode, permit the private worker to dispatch authorized mapping flights to an explicitly configured external NodeODM processor on an approved machine or cloud environment. The application server never performs reconstruction. Clients continue to use the API and signed storage. The processor has no database access. Disable dispatch by default.

1. Approve operator, region, retention, deletion attestations, network isolation, encryption and allowed incidents before enabling. No arbitrary host input. Require authenticated private transport, pinned destination, scoped credentials and an outbound allowlist.
2. Admit only after checking flight size, estimated scratch, memory profile, remote capacity and transfer quota. Send only required images and calibration via a worker-managed transfer. No bucket listing, user names, unrelated metadata or reusable storage credentials. Keep georeferencing only when required.
3. Persist a submission key from flight digest, recipe and run generation. Record remote task ID, software revision and options. Reconcile ambiguous submissions by key through an adapter ledger. If remote acceptance cannot be established, stop for reconciliation. Never submit a second expensive job blindly.
4. Poll on a bounded schedule with connect, read, idle and overall deadlines. Release local slots between polls. Distinguish remote progress from locally verified products. On outage offer offline attachment. Fence competing outcomes by generation.
5. Import to quarantine. Verify hashes, file types, manifest membership, projected bounds, resolution, CRS, finite elevations, units and nodata. Validate point cloud coordinates and tile hierarchy, reject external references and require a separate verified converter if a requested format is unavailable. Record per-product quality and lineage.
6. Cancel or revoke by fencing local promotion first. Request remote termination and deletion, reconcile until acknowledged or escalate to operations. Disable the adapter on repeated failures. Preserve verified local products and restore the default path.

**Acceptance** — With egress disabled, import a matching mosaic and reject a mismatched flight. Simulate timeout after remote acceptance, restart, malformed tiles, missing DTM and a late result after cancellation. Verify one submission, no leaked credentials and no duplicate product.
