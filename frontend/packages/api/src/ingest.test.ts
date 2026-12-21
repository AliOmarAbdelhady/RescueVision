import { expect, test, vi } from "vitest";
import { gateway } from "./client";
import { ingest } from "./ingest";

const incident = "01939a00-0000-7000-8000-0000000000f1";
const batchId = "01939a00-0000-7000-8000-0000000000b1";
const fileId = "01939a00-0000-7000-8000-0000000000a1";
const stepId = "01939a00-0000-7000-8000-0000000000c1";
const proposalId = "01939a00-0000-7000-8000-0000000000d1";
const key = "01939a00-0000-7000-8000-0000000000e1";
const sha = "a".repeat(64);
const origin = "https://objects.example";
const now = "2026-12-19T00:00:00Z";

const summary = {
  id: batchId, incident_id: incident, parent_id: null, name: "Drone flight 1", state: "READY",
  revision: 5, generation: 2, plan_digest: sha, allowed_actions: ["ANALYZE", "CANCEL"],
  part_size: 8 * 1024 * 1024, max_concurrent_files: 4, max_files_per_request: 100, max_page_size: 100,
  counts: {
    total_files: 2, uploaded_files: 2, verified_files: 2, skipped_files: 0,
    declared_bytes: 16, uploaded_bytes: 16, by_stage: {}, by_state: { VERIFIED: 2 },
    by_media_kind: { PHOTO: 2 }, by_skip_reason: {},
  },
  created_at: now, updated_at: now, expires_at: null,
};

const etag1 = "1".repeat(32);
const etag2 = "2".repeat(32);

test("uploadFile skips already-confirmed parts, signs missing ones and completes with sorted etags", async () => {
  const calls: Request[] = [];
  const client = gateway({
    baseUrl: "https://api.example",
    send: request => {
      calls.push(request);
      const path = new URL(request.url).pathname;
      if (path.endsWith("/parts")) {
        return Promise.resolve(Response.json({
          file_id: fileId, upload_generation: 1, part_size: 4, total_parts: 2,
          confirmed: [{ part_number: 1, size_bytes: 4, etag: etag1 }],
        }));
      }
      if (path.endsWith("/sign")) {
        return Promise.resolve(Response.json({
          file_id: fileId, upload_generation: 1, expires_at: "2099-01-01T00:00:00Z",
          parts: [{ part_number: 2, put_url: `${origin}/bucket/part-2?X-Amz-Signature=test` }],
        }));
      }
      if (path.endsWith("/complete")) {
        return Promise.resolve(Response.json({ file_id: fileId, state: "UPLOADED", status_url: "/status" }, { status: 202 }));
      }
      return Promise.resolve(new Response(null, { status: 404 }));
    },
  });

  const puts: URL[] = [];
  const send = vi.fn((url: URL) => {
    puts.push(url);
    return Promise.resolve(new Response(null, { status: 200, headers: { ETag: `"${etag2}"` } }));
  });
  const progress: number[] = [];
  const api = ingest(client, { channel: "web", actor: key }, incident);
  const blob = new Blob([new Uint8Array([1, 2, 3, 4, 5, 6])]);
  const res = await api.uploadFile(batchId, fileId, blob, sha, origin, new AbortController().signal, n => { progress.push(n); }, send);
  expect(res.state).toBe("UPLOADED");
  expect(progress).toEqual([4, 6]);
  expect(puts).toHaveLength(1);
  expect(await calls[1]?.json()).toEqual({ part_numbers: [2], upload_generation: 1 });
  expect(await calls[2]?.json()).toEqual({
    manifest_sha256: sha, upload_generation: 1,
    multipart_etags: [{ part_number: 1, etag: etag1 }, { part_number: 2, etag: etag2 }],
  });
});

test("batch lifecycle commands send Idempotency-Key and validate responses", async () => {
  const calls: Request[] = [];
  const client = gateway({
    baseUrl: "https://api.example",
    send: request => {
      calls.push(request);
      const path = new URL(request.url).pathname;
      if (path.endsWith("/ingest-batches")) return Promise.resolve(Response.json(summary, { status: 201 }));
      if (path.endsWith("/preflight")) return Promise.resolve(Response.json({ batch_id: batchId, revision: 2, status_url: "/s" }, { status: 202 }));
      if (path.endsWith("/analyze")) return Promise.resolve(Response.json({ batch_id: batchId, revision: 2, status_url: "/s" }, { status: 202 }));
      if (path.endsWith("/retry")) return Promise.resolve(Response.json({ step_id: stepId, attempt: 2, status_url: "/s" }, { status: 202 }));
      if (path.endsWith("/review")) return Promise.resolve(Response.json({ proposal_id: proposalId, review_state: "CONFIRMED", version: 2 }));
      return Promise.resolve(new Response(null, { status: 404 }));
    },
  });
  const api = ingest(client, { channel: "web", actor: key }, incident);
  expect((await api.create("Drone flight 1", key)).id).toBe(batchId);
  expect((await api.preflight(batchId, 2, key)).revision).toBe(2);
  expect((await api.analyze(batchId, { plan_digest: sha, revision: 2 }, key)).batch_id).toBe(batchId);
  expect((await api.retryStep(batchId, stepId, 1, key)).attempt).toBe(2);
  expect((await api.reviewProposal(batchId, proposalId, { decision: "CONFIRMED", version: 1 }, key)).review_state).toBe("CONFIRMED");
  expect(calls.every(req => req.headers.get("Idempotency-Key") === key)).toBe(true);
});

test("listAllFiles pages through next_cursor until complete", async () => {
  const file1 = {
    id: fileId, client_id: "c1", relative_path: "a.jpg", size_bytes: 10, sha256: sha,
    mime_type: "image/jpeg", media_kind: "PHOTO", state: "VERIFIED", skip_reason: null,
    upload_generation: 1, product_target: null, created_at: now,
  };
  const file2 = { ...file1, id: proposalId, client_id: "c2", relative_path: "b.jpg", sha256: "b".repeat(64) };
  const client = gateway({
    baseUrl: "https://api.example",
    send: request => {
      const cursor = new URL(request.url).searchParams.get("cursor");
      return Promise.resolve(Response.json(cursor === "p2"
        ? { items: [file2], next_cursor: null }
        : { items: [file1], next_cursor: "p2" }));
    },
  });
  const api = ingest(client, { channel: "web", actor: key }, incident);
  const all = await api.listAllFiles(batchId);
  expect(all.map(f => f.relative_path)).toEqual(["a.jpg", "b.jpg"]);
});

test("proposal preview uses the batch file grant and omits credentials", async () => {
  const stamp = new Date().toISOString().replace(/[-:]|\.\d+/g, "");
  const client = gateway({ baseUrl: "https://api.example", send: request => {
    expect(new URL(request.url).pathname).toBe(`/api/v1/incidents/${incident}/ingest-batches/${batchId}/files/${fileId}/download`);
    return Promise.resolve(Response.json({
      file_id: fileId, relative_path: "photo.jpg", mime_type: "image/jpeg",
      expires_at: "2099-01-01T00:00:00Z",
      download_url: `${origin}/photo?X-Amz-Signature=test&X-Amz-Date=${stamp}&X-Amz-Expires=60`,
    }));
  } });
  const api = ingest(client, { channel: "web", actor: key }, incident);
  const blob = await api.sourceImage(origin, batchId, fileId, new AbortController().signal, (_, init) => {
    expect(init.credentials).toBe("omit");
    return Promise.resolve(new Response("img", { headers: { "content-length": "3" } }));
  });
  expect(blob.size).toBe(3);
});
