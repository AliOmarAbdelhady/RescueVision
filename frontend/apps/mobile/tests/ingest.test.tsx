import { cleanup, fireEvent, render } from "@testing-library/react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { gateway, type Profile } from "@rescuevision/api";
import { language } from "@rescuevision/i18n";
import { IngestStatus } from "../src/features/ingest/batches";

const actor = "01939a00-0000-7000-8000-000000000004";
const incident = "01939a00-0000-7000-8000-0000000000f1";
const batchId = "01939a00-0000-7000-8000-0000000000b1";
const stepId = "01939a00-0000-7000-8000-0000000000c1";
const now = "2026-12-19T00:00:00Z";

const batch = {
  id: batchId, incident_id: incident, parent_id: null, name: "Drone set A", state: "WAITING",
  revision: 1, plan_digest: null, allowed_actions: ["ADD_FILES"],
  part_size: 8 * 1024 * 1024, max_concurrent_files: 4, max_files_per_request: 100, max_page_size: 100,
  counts: {
    total_files: 5, uploaded_files: 5, verified_files: 5, skipped_files: 0,
    declared_bytes: 500, uploaded_bytes: 500, by_stage: {}, by_state: { VERIFIED: 5 },
  },
  created_at: now, updated_at: now, expires_at: null,
};

const step = {
  id: stepId, stage: "BUILDING_DAMAGE", state: "WAITING_MODEL", attempt: 1,
  units_done: 0, units_total: 5, blocker_codes: ["model_unapproved"], reason_code: null, updated_at: now,
};

const cache = new QueryClient();
afterEach(async () => { await cleanup(); cache.clear(); });

test.each(["en", "ar"] as const)("mobile ingest shows honest waiting status and allows authorized batch creation (%s)", async code => {
  const locale = language(code);
  const { t } = locale;
  const posts: Request[] = [];
  const client = gateway({
    baseUrl: "https://api.example",
    send: request => {
      const url = new URL(request.url);
      if (request.method === "POST") {
        posts.push(request);
        return Promise.resolve(Response.json(batch, { status: 201 }));
      }
      if (url.pathname.endsWith("/steps")) return Promise.resolve(Response.json({ items: [step], next_cursor: null }));
      return Promise.resolve(Response.json({ items: [batch], next_cursor: null }));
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

  await fireEvent.press(view.getByText(t("ingestNewBatch")));
  await fireEvent.changeText(view.getByLabelText(t("ingestBatchName")), "Field batch 2");
  await fireEvent.press(view.getByText(t("continueAction")));
  expect(posts).toHaveLength(1);
  expect(posts[0]?.headers.get("Idempotency-Key")).toBeTruthy();
  expect(await posts[0]?.json()).toEqual({ name: "Field batch 2" });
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
