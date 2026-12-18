// @vitest-environment jsdom
import { jobs } from "@rescuevision/api";
import { ImportJob } from "./import-job";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { gateway } from "@rescuevision/api";
import { language } from "@rescuevision/i18n";
import { afterEach, expect, test, vi } from "vitest";
import { MapImport } from "./road-import";

const locale = language("ar");
const { t } = locale;
const incident = "01939a00-0000-7000-8000-0000000000f1";
const id = "01939a00-0000-7000-8000-0000000000b1";
const origin = "https://objects.example";
const state = { intent_id: id, expires_at: "2099-01-01T00:00:00Z", status: "ACCEPTED", reject_code: null, result_id: incident };
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

function setup(status: () => Response, storage = origin, buildings = false) {
  const writes: Request[] = [];
  vi.stubGlobal("fetch", () => Promise.resolve(new Response(null)));
  const client = gateway({ baseUrl: "https://api.example", send: request => {
    if (request.method === "GET") return Promise.resolve(status());
    writes.push(request);
    if (request.url.endsWith("/roads/import") || request.url.endsWith("/buildings/import")) return Promise.resolve(Response.json({ job_id: incident, status_url: "/job" }));
    if (request.url.endsWith("/complete")) return Promise.resolve(Response.json({ intent_id: id, status_url: "/status" }));
    return Promise.resolve(Response.json({ intent_id: id, expires_at: state.expires_at, part_size: null,
      put_urls: [origin + "/bucket/quarantine/" + id + "?X-Amz-Signature=test"] }));
  } });
  const view = render(<QueryClientProvider client={new QueryClient()}>
    <MapImport buildings={buildings} scope={{ channel: "web", actor: id }} client={client} locale={locale} incident={incident} origin={storage} />
  </QueryClientProvider>);
  const actions = userEvent.setup();
  async function upload() {
    await actions.upload(view.getByLabelText(t(buildings ? "buildingFile" : "roadFile")), new File(["{}"], "network.geojson"));
    await actions.click(view.getByText(t("roadUpload")));
  }
  return { view, actions, writes, upload };
}

test("only accepted status enables a separate import with an explicit source and the exact upload ID", async () => {
  let accepted = false;
  const { view, actions, writes, upload } = setup(() => Response.json(accepted ? state : { ...state, status: "VERIFYING", result_id: null }));
  await upload();
  await view.findByText(t("uploadChecking"));
  expect(view.queryByRole("button", { name: t("roadImport") })).toBeNull();
  accepted = true;
  await actions.click(view.getByText(t("refresh")));
  await actions.click(await view.findByRole("button", { name: t("roadImport") }));
  await actions.selectOptions(view.getByRole("combobox"), "OSM");
  await actions.click(view.getByText(t("continueAction")));
  await view.findByText(t("roadQueued").replace("{id}", incident));
  expect(await writes[2]?.json()).toEqual({ intent_id: id, source: "OSM" });
  expect(writes).toHaveLength(3);
});

test("denied refresh removes the import action and rejected files surface their reason", async () => {
  let response = Response.json(state);
  const { view, actions, upload } = setup(() => response);
  await upload();
  await view.findByText(t("uploadAccepted"));
  response = new Response(null, { status: 403 });
  await actions.click(view.getByText(t("refresh")));
  await view.findByText(t("retry"));
  expect(view.queryByRole("button", { name: t("roadImport") })).toBeNull();
  response = Response.json({ ...state, status: "REJECTED", result_id: null, reject_code: "invalid_geojson" });
  await actions.click(view.getByText(t("retry")));
  expect(await view.findByText(t("rejectGeojson"))).toBeTruthy();
  expect(view.queryByRole("button", { name: t("roadImport") })).toBeNull();
});

test("without an HTTPS storage origin file selection is unavailable", () => {
  const { view, writes } = setup(() => Response.json(state), "http://objects.example");
  expect(view.getByText(t("uploadOrigin"))).toBeTruthy();
  expect(view.queryByLabelText(t("roadFile"))).toBeNull();
  expect(writes).toHaveLength(0);
});

const job = { incident_id: incident, id, status: "FAILED", progress_pct: 20, error_code: "invalid_road_network",
  job_type: "IMPORT_ROADS", session_id: null, inference_run_ids: [], skipped_low_resolution: 0,
  queued_at: "2026-12-15T09:00:00Z", started_at: null, finished_at: null, retried_from_job_id: null };

function watch(reply: (request: Request) => Response) {
  const requests: Request[] = [];
  const client = gateway({ baseUrl: "https://api.example", send: request => {
    requests.push(request);
    return Promise.resolve(reply(request));
  } });
  const api = jobs(client, { actor: id, channel: "web" }, incident);
  const view = render(<QueryClientProvider client={new QueryClient()}>
    <ImportJob api={api} locale={locale} initial={id} lock={vi.fn()} />
  </QueryClientProvider>);
  return { requests, view };
}

test("only a confirmed retry of a failed road job can follow the linked replacement", async () => {
  const actions = userEvent.setup();
  const { requests, view } = watch(request => {
    if (request.method === "POST") return Response.json({ job_id: incident, status_url: "/unused" }, { status: 202 });
    return Response.json(request.url.endsWith(id) ? job : { ...job, id: incident, status: "SUCCEEDED", progress_pct: 100,
      error_code: null, retried_from_job_id: id });
  });
  await view.findByText(t("failureRoads"));
  await actions.click(view.getByText(t("jobRetry")));
  expect(requests).toHaveLength(1);
  await actions.click(view.getByText(t("continueAction")));
  await view.findByText(t("jobReplaces").replace("{id}", id));
  expect(view.getByText(new RegExp(t("jobSucceeded")))).toBeTruthy();
  expect(requests).toHaveLength(3);
  expect(requests[1]?.headers.get("Idempotency-Key")).toBeTruthy();
  expect(requests[1]?.url.endsWith("/jobs/" + id + "/retry")).toBe(true);
  expect(view.queryByText(t("jobRetry"))).toBeNull();
});

test.each([403, 404, 200])("denied, missing and cross-incident jobs cannot enable retry (%s)", async status => {
  const { view } = watch(() => Response.json({ ...job, incident_id: id }, { status }));
  await view.findByRole("alert");
  expect(view.queryByText(t("jobRetry"))).toBeNull();
  expect(view.queryByText(t("failureRoads"))).toBeNull();
});

test("building imports bind a separate keyed command to an accepted upload", async () => {
  const { view, actions, upload, writes } = setup(() => Response.json(state), origin, true);
  await upload();
  await actions.click(await view.findByRole("button", { name: t("buildingImport") }));
  await actions.selectOptions(view.getByRole("combobox"), "OVERTURE");
  await actions.click(view.getByText(t("continueAction")));
  await view.findByText(t("processingJob").replace("{id}", incident));
  expect(writes[2]?.url).toBe("https://api.example/api/v1/incidents/" + incident + "/buildings/import");
  expect(await writes[2]?.json()).toEqual({ intent_id: id, source: "OVERTURE" });
  expect(new Set(writes.map(request => request.headers.get("Idempotency-Key"))).size).toBe(3);
  expect(writes.every(request => request.headers.has("Idempotency-Key"))).toBe(true);
});

test("denied building upload status offers no import", async () => {
  const { view, upload, writes } = setup(() => new Response(null, { status: 403 }), origin, true);
  await upload();
  await view.findByText(t("retry"));
  expect(view.queryByRole("button", { name: t("buildingImport") })).toBeNull();
  expect(writes).toHaveLength(2);
});
