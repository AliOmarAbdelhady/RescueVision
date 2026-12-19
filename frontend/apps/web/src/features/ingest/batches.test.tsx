// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { gateway, type Profile } from "@rescuevision/api";
import { language } from "@rescuevision/i18n";
import { afterEach, expect, test, vi } from "vitest";
import BatchesPanel from "./batches";
import { UploadsProvider } from "./tray";

const incidentId = "01939a00-0000-7000-8000-0000000000f1";
const batchId = "01939a00-0000-7000-8000-0000000000b1";
const fileId = "01939a00-0000-7000-8000-0000000000a1";
const file2Id = "01939a00-0000-7000-8000-0000000000a2";
const stepId = "01939a00-0000-7000-8000-0000000000c1";
const stepWaitId = "01939a00-0000-7000-8000-0000000000c2";
const artifactId = "01939a00-0000-7000-8000-0000000000d1";
const proposalId = "01939a00-0000-7000-8000-0000000000e1";
const actor = "01939a00-0000-7000-8000-000000000001";
const sha = "a".repeat(64);
const sha2 = "b".repeat(64);
const etag = "1".repeat(32);
const now = "2026-12-19T00:00:00Z";
const origin = "https://objects.example";

const analyst: Profile = {
  id: actor, email: "analyst@example.org", full_name: "Analyst", phone: null,
  role_code: "ANALYST", agency: null, mfa_enabled: false,
  permissions: ["incident.view", "imagery.upload", "analysis.run", "case.verify"],
};

const batch = {
  groups: [{ group_key: "camera", media_kind: "PHOTO", file_ids: [fileId], needs_review_reasons: [] }],
  id: batchId, incident_id: incidentId, parent_id: null, name: "Flight 1", state: "READY",
  revision: 2, generation: 7, plan_digest: sha, allowed_actions: ["EDIT", "ADD_FILES", "ANALYZE", "CANCEL"],
  part_size: 4, max_concurrent_files: 4, max_files_per_request: 100, max_page_size: 100,
  counts: {
    total_files: 2, uploaded_files: 2, verified_files: 0, skipped_files: 2,
    declared_bytes: 16, uploaded_bytes: 8, by_stage: {}, by_state: { SKIPPED: 2 },
    by_media_kind: { PHOTO: 2 }, by_skip_reason: { missing_gps: 2 },
  },
  created_at: now, updated_at: now, expires_at: null,
};

const proposal = {
  id: proposalId, version: 3, kind: "PERSON_DETECTION", review_state: "PENDING",
  source_file_id: fileId, frame_index: 4, model_name: "Detector", model_version: "v1",
  confidence: 0.92, location: { lat: 30, lon: 31 }, created_at: now,
};

const fileRow = {
  id: fileId, client_id: "c-1", relative_path: "flight/img1.jpg", size_bytes: 8, sha256: sha,
  mime_type: "image/jpeg", media_kind: "PHOTO", state: "SKIPPED", skip_reason: "missing_gps",
  upload_generation: 1, product_target: null, created_at: now,
};
const fileRow2 = {
  ...fileRow, id: file2Id, client_id: "c-2", relative_path: "flight/img2.jpg", sha256: sha2,
};

const steps = [
  { id: stepWaitId, stage: "PERSON_DETECTION", state: "WAITING_MODEL", attempt: 1, units_done: 0, units_total: 10,
    blocker_codes: ["model_unapproved"], reason_code: null, created_at: now, updated_at: now },
  { id: stepId, stage: "ORTHOMOSAIC", state: "FAILED", attempt: 1, units_done: 2, units_total: 10,
    blocker_codes: [], reason_code: "worker_timeout", created_at: now, updated_at: now },
];

const artifact = {
  id: artifactId, kind: "ORTHOMOSAIC", layer_revision: 1, step_id: stepId, sha256: sha,
  size_bytes: 1024, download_url: `${origin}/bucket/ortho.tif?X-Amz-Signature=test`, expires_at: "2099-01-01T00:00:00Z", created_at: now,
};

const page = (items: unknown[], next_cursor: string | null = null) => Response.json({ items, next_cursor });
afterEach(() => { cleanup(); vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

test.each(["ar", "en"] as const)("translates file/step codes, shows artifact download, removes typed-ID proposal form and applies bulk file exclusion in %s", async tag => {
  vi.stubEnv("VITE_STORAGE_ORIGIN", origin);
  const locale = language(tag);
  const { t } = locale;
  const writes: Request[] = [];
  const client = gateway({
    baseUrl: "https://console.example",
    send: request => {
      const url = new URL(request.url);
      if (request.method !== "GET") {
        writes.push(request);
        if (url.pathname.endsWith("/analyze")) return Promise.resolve(Response.json({ batch_id: batchId, revision: 2, status_url: "/s" }, { status: 202 }));
        if (url.pathname.endsWith("/cancel")) return Promise.resolve(Response.json({ batch_id: batchId, state: "CANCELLED", status_url: "/s" }, { status: 202 }));
        if (url.pathname.endsWith("/retry")) return Promise.resolve(Response.json({ step_id: stepId, attempt: 2, status_url: "/s" }, { status: 202 }));
        if (url.pathname.endsWith("/review")) return Promise.resolve(Response.json({ proposal_id: proposalId, review_state: "CONFIRMED", version: 4 }));
        if (url.pathname.includes("/files/")) {
          const id = url.pathname.split("/").at(-1) ?? fileId;
          return Promise.resolve(Response.json({ ...fileRow, id, skip_reason: "excluded_by_user", batch_revision: 3 }));
        }
      }
      if (url.pathname.endsWith("/ingest-batches")) return Promise.resolve(page([batch]));
      if (url.pathname.endsWith(`/ingest-batches/${batchId}`)) return Promise.resolve(Response.json(batch));
      if (url.pathname.endsWith("/files")) return Promise.resolve(page([fileRow, fileRow2]));
      if (url.pathname.endsWith("/steps")) return Promise.resolve(page(steps));
      if (url.pathname.endsWith("/artifacts")) return Promise.resolve(page([artifact]));
      if (url.pathname.endsWith("/proposals")) return Promise.resolve(page([proposal]));
      return Promise.resolve(page([]));
    },
  });

  const view = render(<QueryClientProvider client={new QueryClient()}>
    <UploadsProvider locale={locale}>
      <BatchesPanel client={client} scope={{ channel: "web", actor }} user={analyst} locale={locale}
        incident={{ id: incidentId, name: "Giza Flood", code: "INC-2026-01" }} canUpload canAnalyze
        hashFile={() => Promise.resolve(sha)} />
    </UploadsProvider>
  </QueryClientProvider>);
  const user = userEvent.setup();

  await user.click(await view.findByRole("button", { name: "Flight 1" }));
  await view.findByText(t("ingestWaitingNotice"));
  // Item 4: translated file media_kind, state and step reason_code — never raw codes
  expect(view.getAllByText(new RegExp(t("fileKind_PHOTO"))).length).toBeGreaterThan(0);
  expect(view.getAllByText(new RegExp(t("fileState_SKIPPED"))).length).toBeGreaterThan(0);
  expect(view.getByText(t("stepReason_worker_timeout"))).toBeTruthy();
  expect(view.queryByText(/worker_timeout/)).toBeNull();
  await user.click(view.getByRole("button", { name: t("ingestSelectGroup").replace("{number}", (1).toLocaleString(tag)) }));
  expect(view.getAllByRole("checkbox", { checked: true })).toHaveLength(1);
  await user.click(view.getByRole("button", { name: t("ingestClearSelected") }));
  // Item 6: proposal list renders translated kind, file name (not raw ID), source image open & inline Confirm
  expect(view.queryByLabelText(t("ingestProposalId"))).toBeNull();
  expect(await view.findByText(/Detector · v1/)).toBeTruthy();
  expect(view.getAllByText(new RegExp(t("proposalKind_PERSON_DETECTION"))).length).toBeGreaterThan(0);
  expect(view.queryByText(new RegExp(fileId))).toBeNull();
  expect(view.getByRole("button", { name: t("ingestOpenSource") })).toBeTruthy();
  await user.click(view.getByRole("button", { name: t("gradeConfirm") }));
  await user.click(view.getByRole("button", { name: t("continueAction") }));
  const reviewPost = writes.find(req => req.url.endsWith("/review"));
  expect(await reviewPost?.json()).toEqual({ decision: "CONFIRMED", version: 3 });

  // Item 1 (generation): Cancel reads current generation (7), NOT revision (2)
  await user.click(view.getByRole("button", { name: t("ingestCancelBatch") }));
  await user.click(view.getByRole("button", { name: t("continueAction") }));
  const cancelPost = writes.find(req => req.url.endsWith("/cancel"));
  expect(await cancelPost?.json()).toEqual({ generation: 7 });

  // Item 9: artifact download action available
  expect(view.getByRole("button", { name: t("rasterDownload") })).toBeTruthy();

  // Item 2: bulk select & exclude two files with server enforcing incrementing revision
  await user.click(view.getByRole("button", { name: t("ingestSelectAll") }));
  await user.click(view.getByRole("button", { name: t("ingestExcludeSelected") }));
  await user.type(view.getByLabelText(t("ingestFileReason")), "Blurry frames");
  await user.click(view.getByRole("button", { name: t("continueAction") }));
  await vi.waitFor(() => { expect(writes.filter(req => req.method === "PATCH")).toHaveLength(2); });
  const patches = writes.filter(req => req.method === "PATCH");
  expect(await patches[0]?.json()).toEqual({ exclude: true, reason: "Blurry frames", revision: 2 });
});

test("item 2, 3, 5, 8: skips server-SKIPPED files, checks page 2 on reload, hides reselect during active tray upload, and sends product_target", async () => {
  vi.stubEnv("VITE_STORAGE_ORIGIN", origin);
  let resolvePut: ((res: Response) => void) | undefined;
  const putCalls: URL[] = [];
  vi.stubGlobal("fetch", vi.fn((input: RequestInfo | URL) => {
    putCalls.push(input instanceof URL ? input : new URL(typeof input === "string" ? input : input.url));
    return new Promise<Response>(resolve => { resolvePut = resolve; });
  }));

  const locale = language("en");
  const { t } = locale;
  const uploadingBatch = { ...batch, state: "UPLOADING", plan_digest: null, allowed_actions: ["ADD_FILES", "CANCEL"] };
  const page1File = { ...fileRow, state: "VERIFIED", skip_reason: null };
  const page2File = { ...fileRow2, state: "UPLOADING", skip_reason: null };
  const addPayloads: unknown[] = [];

  const client = gateway({
    baseUrl: "https://console.example",
    send: async request => {
      const url = new URL(request.url);
      if (url.pathname.endsWith("/ingest-batches")) return page([uploadingBatch]);
      if (url.pathname.endsWith(`/ingest-batches/${batchId}`)) return Response.json(uploadingBatch);
      if (url.pathname.endsWith("/files") && request.method === "GET") {
        const cursor = url.searchParams.get("cursor");
        return cursor === "p2" ? page([page2File]) : page([page1File], "p2");
      }
      if (url.pathname.endsWith("/files") && request.method === "POST") {
        const body = await request.json() as { entries: { client_id: string; relative_path: string; product_target: string | null }[] };
        addPayloads.push(body);
        const entry = body.entries[0];
        // Server marks this new file SKIPPED (duplicate) -> item 2 must NOT queue it!
        return Response.json({
          batch_id: batchId, revision: 3,
          items: [{
            id: "01939a00-0000-7000-8000-0000000000a9", client_id: entry?.client_id ?? "c",
            relative_path: entry?.relative_path ?? "dup.tif", size_bytes: 8, sha256: "c".repeat(64),
            mime_type: "image/tiff", media_kind: "GEOTIFF", state: "SKIPPED", skip_reason: "duplicate_file",
            upload_generation: 1, product_target: entry?.product_target ?? null, created_at: now,
          }],
        }, { status: 201 });
      }
      if (url.pathname.endsWith("/parts")) {
        return Response.json({
          file_id: file2Id, upload_generation: 1, part_size: 8, total_parts: 1, confirmed: [],
        });
      }
      if (url.pathname.endsWith("/sign")) {
        return Response.json({
          file_id: file2Id, upload_generation: 1, expires_at: "2099-01-01T00:00:00Z",
          parts: [{ part_number: 1, put_url: `${origin}/bucket/part-1?X-Amz-Signature=test` }],
        });
      }
      if (url.pathname.endsWith("/complete")) {
        return Response.json({ file_id: file2Id, state: "UPLOADED", status_url: "/s" }, { status: 202 });
      }
      return page([]);
    },
  });

  const view = render(<QueryClientProvider client={new QueryClient()}>
    <UploadsProvider locale={locale}>
      <BatchesPanel client={client} scope={{ channel: "web", actor }} user={analyst} locale={locale}
        incident={{ id: incidentId, name: "Giza Flood", code: "INC-2026-01" }} canUpload canAnalyze
        hashFile={file => Promise.resolve(file.name === "img2.jpg" ? sha2 : "c".repeat(64))} />
    </UploadsProvider>
  </QueryClientProvider>);
  const user = userEvent.setup();

  await user.click(await view.findByRole("button", { name: "Flight 1" }));
  // Item 7: Analyze is disabled with uploading reason
  expect(view.getByRole("button", { name: t("ingestAnalyze") })).toHaveProperty("disabled", true);
  expect(view.getByText(t("ingestAnalyzeDisabledUploading"))).toBeTruthy();

  const resumeFile = new File([new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8])], "img2.jpg", { type: "image/jpeg" });
  const orthoFile = new File([new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8])], "ortho.tif", { type: "image/tiff" });
  await user.upload(view.getByLabelText(t("ingestFiles")), [resumeFile, orthoFile]);
  // Item 8: mark ortho.tif as prepared ORTHOMOSAIC
  await user.selectOptions(view.getByLabelText(`${t("ingestProductTarget")} ortho.tif`), "ORTHOMOSAIC");
  await user.click(await view.findByRole("button", { name: t("ingestStartUpload") }));

  // Item 3: img2.jpg was found on page 2 so only ortho.tif was posted to POST /files!
  await vi.waitFor(() => { expect(putCalls).toHaveLength(1); });
  expect(addPayloads).toHaveLength(1);
  expect((addPayloads[0] as { entries: { relative_path: string; product_target: string | null }[] }).entries).toEqual([
    expect.objectContaining({ relative_path: "ortho.tif", product_target: "ORTHOMOSAIC" }),
  ]);
  // Item 5: while transfer is running in the tray, reselect help is NOT shown
  expect(view.queryByText(t("ingestReselectHelp"))).toBeNull();
  // Item 2: only 1 file (img2.jpg) was queued for PUT; the server-SKIPPED ortho.tif was NOT uploaded
  resolvePut?.(new Response(null, { status: 200, headers: { ETag: `"${etag}"` } }));
  await view.findByText(t("trayDone"));
  expect(putCalls).toHaveLength(1);
});

test("review defect 1: Analyze is enabled once upload finishes even while the finished row remains in the tray", async () => {
  vi.stubEnv("VITE_STORAGE_ORIGIN", origin);
  vi.stubGlobal("fetch", vi.fn(() => Promise.resolve(new Response(null, { status: 200, headers: { ETag: `"${etag}"` } }))));
  const locale = language("en");
  const { t } = locale;
  let uploaded = false;
  const uploading = { ...batch, state: "UPLOADING", plan_digest: null, allowed_actions: ["ADD_FILES", "CANCEL"] };
  const ready = { ...batch, state: "READY", plan_digest: sha, allowed_actions: ["ANALYZE", "CANCEL"] };

  const client = gateway({
    baseUrl: "https://console.example",
    send: request => {
      const url = new URL(request.url);
      if (url.pathname.endsWith("/ingest-batches")) return Promise.resolve(page([uploaded ? ready : uploading]));
      if (url.pathname.endsWith(`/ingest-batches/${batchId}`)) return Promise.resolve(Response.json(uploaded ? ready : uploading));
      if (url.pathname.endsWith("/files")) return Promise.resolve(page([{ ...fileRow, state: "UPLOADING", skip_reason: null }]));
      if (url.pathname.endsWith("/parts")) return Promise.resolve(Response.json({ file_id: fileId, upload_generation: 1, part_size: 8, total_parts: 1, confirmed: [] }));
      if (url.pathname.endsWith("/sign")) return Promise.resolve(Response.json({ file_id: fileId, upload_generation: 1, expires_at: "2099-01-01T00:00:00Z", parts: [{ part_number: 1, put_url: `${origin}/bucket/p1?X-Amz-Signature=test` }] }));
      if (url.pathname.endsWith("/complete")) {
        uploaded = true;
        return Promise.resolve(Response.json({ file_id: fileId, state: "UPLOADED", status_url: "/s" }, { status: 202 }));
      }
      return Promise.resolve(page([]));
    },
  });

  const view = render(<QueryClientProvider client={new QueryClient()}>
    <UploadsProvider locale={locale}>
      <BatchesPanel client={client} scope={{ channel: "web", actor }} user={analyst} locale={locale}
        incident={{ id: incidentId, name: "Giza Flood", code: "INC-2026-01" }} canUpload canAnalyze
        hashFile={() => Promise.resolve(sha)} />
    </UploadsProvider>
  </QueryClientProvider>);
  const user = userEvent.setup();

  await user.click(await view.findByRole("button", { name: "Flight 1" }));
  const file = new File([new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8])], "img1.jpg", { type: "image/jpeg" });
  await user.upload(view.getByLabelText(t("ingestFiles")), file);
  await user.click(await view.findByRole("button", { name: t("ingestReselect") }));
  await view.findByText(t("trayDone"));
  // Nobody dismisses the tray row; refresh batch so READY plan arrives
  for (const btn of view.getAllByRole("button", { name: t("refresh") })) {
    await user.click(btn);
  }
  await vi.waitFor(() => {
    expect(view.getByRole("button", { name: t("ingestAnalyze") })).toHaveProperty("disabled", false);
  });
});

test("review defect 2: group correction reads bumped revision between files and reports partial count on mid-loop failure", async () => {
  const locale = language("en");
  const { t } = locale;
  let serverRev = 2;
  const seenRevs: number[] = [];
  let failSecond = false;
  const client = gateway({
    baseUrl: "https://console.example",
    send: async request => {
      const url = new URL(request.url);
      if (request.method === "PATCH" && url.pathname.includes("/files/")) {
        const body = await request.json() as { revision: number };
        seenRevs.push(body.revision);
        if (body.revision !== serverRev) {
          return Response.json({ status: 409, code: "batch_revision_conflict", message_key: "errors.batch_revision_conflict" },
            { status: 409, headers: { "content-type": "application/problem+json" } });
        }
        if (failSecond && seenRevs.length === 2) {
          return Response.json({ status: 500, code: "internal_error", message_key: "errors.internal_error" },
            { status: 500, headers: { "content-type": "application/problem+json" } });
        }
        serverRev += 1;
        const id = url.pathname.split("/").at(-1) ?? fileId;
        return Response.json({ ...fileRow, id, skip_reason: "excluded_by_user", batch_revision: serverRev });
      }
      if (url.pathname.endsWith("/ingest-batches")) return page([{ ...batch, revision: serverRev }]);
      if (url.pathname.endsWith(`/ingest-batches/${batchId}`)) return Response.json({ ...batch, revision: serverRev });
      if (url.pathname.endsWith("/files")) return page([fileRow, fileRow2]);
      return page([]);
    },
  });

  const view = render(<QueryClientProvider client={new QueryClient()}>
    <UploadsProvider locale={locale}>
      <BatchesPanel client={client} scope={{ channel: "web", actor }} user={analyst} locale={locale}
        incident={{ id: incidentId, name: "Giza Flood", code: "INC-2026-01" }} canUpload canAnalyze
        hashFile={() => Promise.resolve(sha)} />
    </UploadsProvider>
  </QueryClientProvider>);
  const user = userEvent.setup();

  await user.click(await view.findByRole("button", { name: "Flight 1" }));
  await user.click(await view.findByRole("button", { name: t("ingestSelectAll") }));
  await user.click(view.getByRole("button", { name: t("ingestExcludeSelected") }));
  await user.type(view.getByLabelText(t("ingestFileReason")), "Blurry");
  await user.click(view.getByRole("button", { name: t("continueAction") }));
  await vi.waitFor(() => { expect(seenRevs).toEqual([2, 3]); });

  // Now fail on second file and verify partial count notice appears
  failSecond = true;
  seenRevs.length = 0;
  await user.click(await view.findByRole("button", { name: t("ingestSelectAll") }));
  await user.click(view.getByRole("button", { name: t("ingestExcludeSelected") }));
  await user.type(view.getByLabelText(t("ingestFileReason")), "Retry blurry");
  await user.click(view.getByRole("button", { name: t("continueAction") }));
  await view.findByText(/1 of 2/);
});

test("review defect 3: failed preflight step shows an alert and explicit retry without silent auto-preflight", async () => {
  const locale = language("en");
  const { t } = locale;
  const preflightCalls: Request[] = [];
  const failedBatch = {
    ...batch,
    groups: [{ group_key: "photo", media_kind: "PHOTO", file_ids: [fileId], needs_review_reasons: ["conflicting_thermal_tags"] }],
    state: "FAILED", plan_digest: null, allowed_actions: ["PREFLIGHT", "CANCEL"],
    counts: { ...batch.counts, total_files: 2, uploaded_files: 2, verified_files: 2, skipped_files: 0 },
  };
  const failedStep = {
    id: stepId, stage: "PREFLIGHT", state: "FAILED", attempt: 1, units_done: 0, units_total: 2,
    blocker_codes: [], reason_code: "worker_timeout", created_at: now, updated_at: now,
  };
  const client = gateway({
    baseUrl: "https://console.example",
    send: request => {
      const url = new URL(request.url);
      if (url.pathname.endsWith("/preflight")) {
        preflightCalls.push(request);
        return Promise.resolve(Response.json({ batch_id: batchId, revision: 2, status_url: "/s" }, { status: 202 }));
      }
      if (url.pathname.endsWith("/ingest-batches")) return Promise.resolve(page([failedBatch]));
      if (url.pathname.endsWith(`/ingest-batches/${batchId}`)) return Promise.resolve(Response.json(failedBatch));
      if (url.pathname.endsWith("/steps")) return Promise.resolve(page([failedStep]));
      return Promise.resolve(page([]));
    },
  });

  const view = render(<QueryClientProvider client={new QueryClient()}>
    <UploadsProvider locale={locale}>
      <BatchesPanel client={client} scope={{ channel: "web", actor }} user={analyst} locale={locale}
        incident={{ id: incidentId, name: "Giza Flood", code: "INC-2026-01" }} canUpload canAnalyze
        hashFile={() => Promise.resolve(sha)} />
    </UploadsProvider>
  </QueryClientProvider>);
  const user = userEvent.setup();

  await user.click(await view.findByRole("button", { name: "Flight 1" }));
  await view.findByText(t("ingestPreflightFailed"));
  expect(view.queryByRole("button", { name: t("ingestStepRetry") })).toBeNull();
  expect(view.getByText(t("ingestThermalConflict"))).toBeTruthy();
  expect(preflightCalls).toHaveLength(0);
  await user.click(view.getByRole("button", { name: t("ingestPreflightRetry") }));
  await user.click(view.getByRole("button", { name: t("continueAction") }));
  await vi.waitFor(() => { expect(preflightCalls).toHaveLength(1); });
});

test("review defect 5: filter finds and marks a prepared map beyond the first 25 chosen files without rendering all of them", async () => {
  vi.stubEnv("VITE_STORAGE_ORIGIN", origin);
  const locale = language("en");
  const { t } = locale;
  const client = gateway({
    baseUrl: "https://console.example",
    send: request => {
      const url = new URL(request.url);
      if (url.pathname.endsWith("/ingest-batches")) return Promise.resolve(page([batch]));
      if (url.pathname.endsWith(`/ingest-batches/${batchId}`)) return Promise.resolve(Response.json(batch));
      return Promise.resolve(page([]));
    },
  });

  const view = render(<QueryClientProvider client={new QueryClient()}>
    <UploadsProvider locale={locale}>
      <BatchesPanel client={client} scope={{ channel: "web", actor }} user={analyst} locale={locale}
        incident={{ id: incidentId, name: "Giza Flood", code: "INC-2026-01" }} canUpload canAnalyze={false}
        hashFile={() => Promise.resolve(sha)} />
    </UploadsProvider>
  </QueryClientProvider>);
  const user = userEvent.setup();

  await user.click(await view.findByRole("button", { name: "Flight 1" }));
  const files = Array.from({ length: 30 }, (_, i) =>
    new File([new Uint8Array([1, 2, 3, 4])], i === 29 ? "ortho_target.tif" : `img_${String(i).padStart(2, "0")}.jpg`, { type: "image/jpeg" }));
  await user.upload(view.getByLabelText(t("ingestFiles")), files);
  // Bounded DOM: ortho_target.tif at index 29 is not rendered initially
  expect(view.queryByText("ortho_target.tif")).toBeNull();
  // Filter reveals it and allows marking as ORTHOMOSAIC
  await user.type(view.getByLabelText(t("ingestFilterFiles")), "ortho_target");
  await view.findByText("ortho_target.tif");
  await user.selectOptions(view.getByLabelText(`${t("ingestProductTarget")} ortho_target.tif`), "ORTHOMOSAIC");
  expect((view.getByLabelText(`${t("ingestProductTarget")} ortho_target.tif`) as HTMLSelectElement).value).toBe("ORTHOMOSAIC");
});
