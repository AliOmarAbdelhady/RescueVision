import { cleanup, fireEvent, render } from "@testing-library/react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { gateway, type Profile } from "@rescuevision/api";
import { language } from "@rescuevision/i18n";
import { IngestStatus } from "../src/features/ingest/batches";

const actor = "01939a00-0000-7000-8000-000000000004";
const incident = "01939a00-0000-7000-8000-0000000000f1";
const batchId = "01939a00-0000-7000-8000-0000000000b1";
const fileId = "01939a00-0000-7000-8000-0000000000a1";
const stepId = "01939a00-0000-7000-8000-0000000000c1";
const origin = "https://objects.example";
const etag = "1".repeat(32);
const now = "2026-12-19T00:00:00Z";

const mockPick = jest.fn();
const mockPut = jest.fn<Promise<Response>, [URL, RequestInit]>();
jest.mock("expo-crypto", () => ({
  randomUUID: () => jest.requireActual<typeof import("node:crypto")>("node:crypto").randomUUID(),
}));
jest.mock("../src/features/services", () => ({
  ingestPhotoService: () => ({ origin, pick: mockPick, send: mockPut }),
}));

const batch = {
  id: batchId, incident_id: incident, parent_id: null, name: "Drone set A", state: "WAITING",
  revision: 1, generation: 1, plan_digest: null, allowed_actions: ["ADD_FILES"],
  part_size: 8 * 1024 * 1024, max_concurrent_files: 4, max_files_per_request: 100, max_page_size: 100,
  counts: {
    total_files: 5, uploaded_files: 5, verified_files: 5, skipped_files: 0,
    declared_bytes: 500, uploaded_bytes: 500, by_stage: {}, by_state: { VERIFIED: 5 },
    by_media_kind: { PHOTO: 5 }, by_skip_reason: {},
  },
  created_at: now, updated_at: now, expires_at: null,
};

const step = {
  id: stepId, stage: "BUILDING_DAMAGE", state: "WAITING_MODEL", attempt: 1,
  units_done: 0, units_total: 5, blocker_codes: ["model_unapproved"], reason_code: null, created_at: now, updated_at: now,
};

const cache = new QueryClient();
afterEach(async () => { await cleanup(); cache.clear(); mockPick.mockReset(); mockPut.mockReset(); });

test.each(["en", "ar"] as const)("mobile ingest shows honest waiting status, allows batch creation and bounded photo upload with unsent state (%s)", async code => {
  const locale = language(code);
  const { t } = locale;
  const posts: Request[] = [];
  const sampleBytes = new Uint8Array([1, 2, 3, 4]).buffer;
  mockPick.mockResolvedValue({ name: "field-1.jpg", type: "image/jpeg", bytes: sampleBytes });
  mockPut.mockResolvedValue(new Response(null, { status: 200, headers: { ETag: `"${etag}"` } }));

  const client = gateway({
    baseUrl: "https://api.example",
    send: async request => {
      const url = new URL(request.url);
      if (request.method === "POST") {
        posts.push(request);
        if (url.pathname.endsWith("/files")) {
          const body = await request.json() as { entries: { client_id: string; sha256: string }[] };
          const entry = body.entries[0];
          return Response.json({
            batch_id: batchId, revision: 2,
            items: [{
              id: fileId, client_id: entry?.client_id ?? "c", relative_path: "field-1.jpg", size_bytes: 4,
              sha256: entry?.sha256 ?? "a".repeat(64), mime_type: "image/jpeg", media_kind: "PHOTO",
              state: "DECLARED", skip_reason: null, upload_generation: 1, product_target: null, created_at: now,
            }],
          }, { status: 201 });
        }
        if (url.pathname.endsWith("/sign")) {
          return Response.json({
            file_id: fileId, upload_generation: 1, expires_at: "2099-01-01T00:00:00Z",
            parts: [{ part_number: 1, put_url: `${origin}/bucket/part-1?X-Amz-Signature=test` }],
          });
        }
        if (url.pathname.endsWith("/complete")) {
          return Response.json({ file_id: fileId, state: "UPLOADED", status_url: "/s" }, { status: 202 });
        }
        return Response.json(batch, { status: 201 });
      }
      if (url.pathname.endsWith(`/ingest-batches/${batchId}`)) return Response.json(batch);
      if (url.pathname.endsWith("/files")) return Response.json({ items: [], next_cursor: null });
      if (url.pathname.endsWith("/parts")) {
        return Response.json({ file_id: fileId, upload_generation: 1, part_size: 8, total_parts: 1, confirmed: [] });
      }
      if (url.pathname.endsWith("/steps")) return Response.json({ items: [step], next_cursor: null });
      return Response.json({ items: [batch], next_cursor: null });
    },
  });

  const view = await render(<QueryClientProvider client={cache}>
    <IngestStatus client={client} scope={{ channel: "mobile", actor }} incident={incident} locale={locale} canUpload saving={jest.fn()} />
  </QueryClientProvider>);

  await fireEvent.press(view.getByText(t("ingestBatches")));
  await fireEvent.press(await view.findByText("Drone set A"));
  await view.findByText(t("step_WAITING_MODEL"));
  expect(view.getByText(t("ingestWaitingNotice"))).toBeTruthy();
  expect(view.getByText(t("blocker_model_unapproved"))).toBeTruthy();

  // Pick a photo -> visible unsent state before upload
  await fireEvent.press(view.getByText(t("ingestMobilePick")));
  await view.findByText(t("ingestMobileUnsent").replace("{count}", (1).toLocaleString(locale.locale)));
  expect(view.getByText("field-1.jpg")).toBeTruthy();
  expect(mockPut).not.toHaveBeenCalled();

  // Upload selected photo -> registers, signs, PUTs, completes
  await fireEvent.press(view.getByText(t("ingestMobileSend")));
  await view.findByText(t("ingestMobileSent"));
  expect(mockPut).toHaveBeenCalledTimes(1);

  await fireEvent.press(view.getByText(t("ingestNewBatch")));
  await fireEvent.changeText(view.getByLabelText(t("ingestBatchName")), "Field batch 2");
  await fireEvent.press(view.getByText(t("continueAction")));
  const createPost = posts.find(p => new URL(p.url).pathname.endsWith("/ingest-batches"));
  expect(createPost?.headers.get("Idempotency-Key")).toBeTruthy();
  expect(await createPost?.json()).toEqual({ name: "Field batch 2" });
});

test("read-only responder sees batch status without upload creation controls", async () => {
  const locale = language("en");
  const { t } = locale;
  const client = gateway({
    baseUrl: "https://api.example",
    send: () => Promise.resolve(Response.json({ items: [batch], next_cursor: null })),
  });
  const _profile: Pick<Profile, "id"> = { id: actor };
  const view = await render(<QueryClientProvider client={cache}>
    <IngestStatus client={client} scope={{ channel: "mobile", actor: _profile.id }} incident={incident} locale={locale} canUpload={false} saving={jest.fn()} />
  </QueryClientProvider>);
  await fireEvent.press(view.getByText(t("ingestBatches")));
  await view.findByText("Drone set A");
  expect(view.queryByText(t("ingestNewBatch"))).toBeNull();
});

test("review defect 4: mobile retry after PUT failure matches existing server file and uploads it instead of falsely reporting sent", async () => {
  const locale = language("en");
  const { t } = locale;
  const sampleBytes = new Uint8Array([1, 2, 3, 4]).buffer;
  mockPick.mockResolvedValue({ name: "retry.jpg", type: "image/jpeg", bytes: sampleBytes });
  mockPut
    .mockRejectedValueOnce(new Error("network lost"))
    .mockResolvedValueOnce(new Response(null, { status: 200, headers: { ETag: `"${etag}"` } }));

  let registeredFile: Record<string, unknown> | undefined;
  let addCalls = 0;
  let revision = 1;
  const client = gateway({
    baseUrl: "https://api.example",
    send: async request => {
      const url = new URL(request.url);
      if (request.method === "POST" && url.pathname.endsWith("/files")) {
        addCalls += 1;
        const body = await request.json() as { entries: { client_id: string; sha256: string }[] };
        const entry = body.entries[0];
        revision += 1;
        registeredFile = {
          id: fileId, client_id: entry?.client_id ?? "c", relative_path: "retry.jpg", size_bytes: 4,
          sha256: entry?.sha256 ?? "a".repeat(64), mime_type: "image/jpeg", media_kind: "PHOTO",
          state: "DECLARED", skip_reason: null, upload_generation: 1, product_target: null, created_at: now,
        };
        return Response.json({ batch_id: batchId, revision, items: [registeredFile] }, { status: 201 });
      }
      if (request.method === "POST" && url.pathname.endsWith("/sign")) {
        return Response.json({
          file_id: fileId, upload_generation: 1, expires_at: "2099-01-01T00:00:00Z",
          parts: [{ part_number: 1, put_url: `${origin}/bucket/part-1?X-Amz-Signature=test` }],
        });
      }
      if (request.method === "POST" && url.pathname.endsWith("/complete")) {
        return Response.json({ file_id: fileId, state: "UPLOADED", status_url: "/s" }, { status: 202 });
      }
      if (url.pathname.endsWith(`/ingest-batches/${batchId}`)) return Response.json({ ...batch, revision });
      if (url.pathname.endsWith("/files")) return Response.json({ items: registeredFile ? [registeredFile] : [], next_cursor: null });
      if (url.pathname.endsWith("/parts")) return Response.json({ file_id: fileId, upload_generation: 1, part_size: 8, total_parts: 1, confirmed: [] });
      if (url.pathname.endsWith("/steps")) return Response.json({ items: [], next_cursor: null });
      return Response.json({ items: [{ ...batch, revision }], next_cursor: null });
    },
  });

  const view = await render(<QueryClientProvider client={cache}>
    <IngestStatus client={client} scope={{ channel: "mobile", actor }} incident={incident} locale={locale} canUpload saving={jest.fn()} />
  </QueryClientProvider>);

  await fireEvent.press(view.getByText(t("ingestBatches")));
  await fireEvent.press(await view.findByText("Drone set A"));
  await fireEvent.press(view.getByText(t("ingestMobilePick")));
  await view.findByText("retry.jpg");

  await fireEvent.press(view.getByRole("button", { name: t("ingestBatches") }));
  await fireEvent.press(view.getByText(t("ingestBatches")));
  expect(view.getByText("retry.jpg")).toBeTruthy();

  // First send: POST /files succeeds, PUT fails -> stays unsent, does NOT show sent
  await fireEvent.press(view.getByText(t("ingestMobileSend")));
  await view.findByText(t("errors.unknown"));
  expect(view.queryByText(t("ingestMobileSent"))).toBeNull();
  expect(view.getByText("retry.jpg")).toBeTruthy();
  expect(addCalls).toBe(1);

  // Second send (retry): matches existing server file, does NOT re-register, PUTs and succeeds!
  await fireEvent.press(view.getByText(t("ingestMobileSend")));
  await view.findByText(t("ingestMobileSent"));
  expect(addCalls).toBe(1);
  expect(mockPut).toHaveBeenCalledTimes(2);
  expect(mockPut.mock.calls[1]?.[1].body).toBeInstanceOf(ArrayBuffer);
});

test.each([true, false])("Arabic preflight failure and group respect retry authority (%s)", async allowed => {
  const locale = language("ar");
  const { t } = locale;
  const failed = { ...batch, state: "FAILED", allowed_actions: allowed ? ["PREFLIGHT"] : [],
    groups: [{ group_key: "photo", media_kind: "PHOTO", file_ids: [fileId], needs_review_reasons: ["missing_gps"] }] };
  const posts: Request[] = [];
  const client = gateway({ baseUrl: "https://api.example", send: request => {
    if (request.method === "POST") {
      posts.push(request);
      return Promise.resolve(Response.json({ batch_id: batchId, revision: 2, status_url: "/s" }, { status: 202 }));
    }
    const items = new URL(request.url).pathname.endsWith("/steps")
      ? [{ ...step, stage: "PREFLIGHT", state: "FAILED", reason_code: "preflight_failed", blocker_codes: [] }] : [failed];
    return Promise.resolve(Response.json({ items, next_cursor: null }));
  } });
  const view = await render(<QueryClientProvider client={cache}>
    <IngestStatus client={client} scope={{ channel: "mobile", actor }} incident={incident} locale={locale} canUpload saving={jest.fn()} />
  </QueryClientProvider>);
  await fireEvent.press(view.getByText(t("ingestBatches")));
  await fireEvent.press(await view.findByText(batch.name));
  await view.findByText(t("stepReason_preflight_failed"));
  expect(view.getByText(t("skip_missing_gps"))).toBeTruthy();
  if (allowed) {
    await fireEvent.press(view.getByText(t("ingestPreflightRetry")));
    expect(posts).toHaveLength(1);
    expect(posts[0]?.url).toContain("/preflight");
  } else {
    expect(view.queryByText(t("ingestPreflightRetry"))).toBeNull();
  }
});
