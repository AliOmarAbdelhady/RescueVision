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
const stepId = "01939a00-0000-7000-8000-0000000000c1";
const stepWaitId = "01939a00-0000-7000-8000-0000000000c2";
const artifactId = "01939a00-0000-7000-8000-0000000000d1";
const proposalId = "01939a00-0000-7000-8000-0000000000e1";
const actor = "01939a00-0000-7000-8000-000000000001";
const sha = "a".repeat(64);
const etag = "1".repeat(32);
const now = "2026-12-19T00:00:00Z";
const origin = "https://objects.example";

const analyst: Profile = {
  id: actor, email: "analyst@example.org", full_name: "Analyst", phone: null,
  role_code: "ANALYST", agency: null, mfa_enabled: false,
  permissions: ["incident.view", "imagery.upload", "analysis.run", "case.verify"],
};

const batch = {
  id: batchId, incident_id: incidentId, parent_id: null, name: "Flight 1", state: "READY",
  revision: 2, plan_digest: sha, allowed_actions: ["EDIT", "ADD_FILES", "PREFLIGHT", "ANALYZE", "CANCEL"],
  part_size: 4, max_concurrent_files: 4, max_files_per_request: 100, max_page_size: 100,
  counts: {
    total_files: 1, uploaded_files: 1, verified_files: 0, skipped_files: 1,
    declared_bytes: 8, uploaded_bytes: 4, by_stage: {}, by_state: { SKIPPED: 1 },
  },
  created_at: now, updated_at: now, expires_at: null,
};

const fileRow = {
  id: fileId, client_id: "c-1", relative_path: "flight/img1.jpg", size_bytes: 8, sha256: sha,
  mime_type: "image/jpeg", media_kind: "PHOTO", state: "SKIPPED", skip_reason: "missing_gps",
  upload_generation: 1, product_target: null, created_at: now,
};

const steps = [
  { id: stepWaitId, stage: "PERSON_DETECTION", state: "WAITING_MODEL", attempt: 1, units_done: 0, units_total: 10,
    blocker_codes: ["model_unapproved"], reason_code: null, updated_at: now },
  { id: stepId, stage: "ORTHOMOSAIC", state: "FAILED", attempt: 1, units_done: 2, units_total: 10,
    blocker_codes: [], reason_code: "worker_timeout", updated_at: now },
];

const artifact = {
  id: artifactId, kind: "ORTHOMOSAIC", layer_revision: 1, step_id: stepId, sha256: sha,
  size_bytes: 1024, download_url: null, expires_at: null, created_at: now,
};

const page = (items: unknown[]) => Response.json({ items, next_cursor: null });
afterEach(() => { cleanup(); vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

test.each(["ar", "en"] as const)("create batch, filter exceptions, analyze, show waiting-model honesty, retry step and review proposal in %s", async tag => {
  const locale = language(tag);
  const { t } = locale;
  const writes: Request[] = [];
  const client = gateway({
    baseUrl: "https://console.example",
    send: request => {
      const url = new URL(request.url);
      if (request.method !== "GET") {
        writes.push(request);
        if (url.pathname.endsWith("/ingest-batches")) return Promise.resolve(Response.json(batch, { status: 201 }));
        if (url.pathname.endsWith("/analyze")) return Promise.resolve(Response.json({ batch_id: batchId, revision: 2, status_url: "/s" }, { status: 202 }));
        if (url.pathname.endsWith("/retry")) return Promise.resolve(Response.json({ step_id: stepId, attempt: 2, status_url: "/s" }, { status: 202 }));
        if (url.pathname.endsWith("/review")) return Promise.resolve(Response.json({ proposal_id: proposalId, review_state: "CONFIRMED", version: 2 }));
      }
      if (url.pathname.endsWith("/ingest-batches")) return Promise.resolve(page([batch]));
      if (url.pathname.endsWith(`/ingest-batches/${batchId}`)) return Promise.resolve(Response.json(batch));
      if (url.pathname.endsWith("/files")) return Promise.resolve(page([fileRow]));
      if (url.pathname.endsWith("/steps")) return Promise.resolve(page(steps));
      if (url.pathname.endsWith("/artifacts")) return Promise.resolve(page([artifact]));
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

  expect(view.getByText("Giza Flood")).toBeTruthy();
  expect(view.getByText("INC-2026-01")).toBeTruthy();

  await user.click(await view.findByRole("button", { name: "Flight 1" }));
  await view.findByText(t("ingestWaitingNotice"));
  expect(view.getByText(t("step_WAITING_MODEL"))).toBeTruthy();
  expect(view.getByText(t("blocker_model_unapproved"))).toBeTruthy();
  expect(view.getByText(new RegExp(t("skip_missing_gps")))).toBeTruthy();
  expect(view.getAllByText(t("artifact_ORTHOMOSAIC")).length).toBeGreaterThanOrEqual(2);

  await user.click(view.getByRole("button", { name: t("ingestAnalyze") }));
  await user.click(view.getByRole("button", { name: t("continueAction") }));
  expect(await writes[0]?.json()).toEqual({ plan_digest: sha, revision: 2 });

  await user.click(view.getByRole("button", { name: t("ingestStepRetry") }));
  await user.click(view.getByRole("button", { name: t("continueAction") }));
  expect(await writes[1]?.json()).toEqual({ attempt: 1 });

  await user.click(view.getByRole("button", { name: t("ingestProposalReview") }));
  await user.type(view.getByLabelText(t("ingestProposalId")), proposalId);
  await user.type(view.getByLabelText(t("ingestProposalVersion")), "1");
  await user.selectOptions(view.getByRole("combobox", { name: t("detectionDecision") }), "CONFIRMED");
  await user.click(view.getByRole("button", { name: t("continueAction") }));
  expect(await writes[2]?.json()).toEqual({ decision: "CONFIRMED", version: 1 });
});

test("reload recovery reselects files by SHA-256 and uploads only missing parts into the persistent tray", async () => {
  vi.stubEnv("VITE_STORAGE_ORIGIN", origin);
  const putCalls: URL[] = [];
  vi.stubGlobal("fetch", vi.fn((input: RequestInfo | URL) => {
    putCalls.push(input instanceof URL ? input : new URL(typeof input === "string" ? input : input.url));
    return Promise.resolve(new Response(null, { status: 200, headers: { ETag: `"${etag}"` } }));
  }));

  const locale = language("en");
  const { t } = locale;
  const uploadingBatch = { ...batch, state: "UPLOADING", allowed_actions: ["ADD_FILES", "CANCEL"] };
  const uploadingFile = { ...fileRow, state: "UPLOADING", skip_reason: null };
  const apiPaths: string[] = [];

  const client = gateway({
    baseUrl: "https://console.example",
    send: request => {
      const url = new URL(request.url);
      apiPaths.push(`${request.method} ${url.pathname}`);
      if (url.pathname.endsWith("/ingest-batches")) return Promise.resolve(page([uploadingBatch]));
      if (url.pathname.endsWith(`/ingest-batches/${batchId}`)) return Promise.resolve(Response.json(uploadingBatch));
      if (url.pathname.endsWith("/files")) return Promise.resolve(page([uploadingFile]));
      if (url.pathname.endsWith("/parts")) {
        return Promise.resolve(Response.json({
          file_id: fileId, upload_generation: 1, part_size: 4, total_parts: 2,
          confirmed: [{ part_number: 1, size_bytes: 4, etag }],
        }));
      }
      if (url.pathname.endsWith("/sign")) {
        return Promise.resolve(Response.json({
          file_id: fileId, upload_generation: 1, expires_at: "2099-01-01T00:00:00Z",
          parts: [{ part_number: 2, put_url: `${origin}/bucket/part-2?X-Amz-Signature=test` }],
        }));
      }
      if (url.pathname.endsWith("/complete")) {
        return Promise.resolve(Response.json({ file_id: fileId, state: "UPLOADED", status_url: "/s" }, { status: 202 }));
      }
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
  await view.findByText(t("ingestReselectHelp"));
  const file = new File([new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8])], "img1.jpg", { type: "image/jpeg" });
  await user.upload(view.getByLabelText(t("ingestFiles")), file);
  await user.click(await view.findByRole("button", { name: t("ingestReselect") }));
  await view.findByText(t("trayDone"));
  expect(putCalls).toHaveLength(1);
  expect(apiPaths.some(p => p.startsWith("POST ") && p.endsWith("/files"))).toBe(false);
});
