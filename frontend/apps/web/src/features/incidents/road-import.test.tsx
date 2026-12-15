// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { gateway } from "@rescuevision/api";
import { language } from "@rescuevision/i18n";
import { afterEach, expect, test, vi } from "vitest";
import { RoadImport } from "./road-import";

const locale = language("ar");
const { t } = locale;
const incident = "01939a00-0000-7000-8000-0000000000f1";
const id = "01939a00-0000-7000-8000-0000000000b1";
const origin = "https://objects.example";
const state = { intent_id: id, expires_at: "2099-01-01T00:00:00Z", status: "ACCEPTED", reject_code: null, result_id: incident };
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

function setup(status: () => Response, storage = origin) {
  const writes: Request[] = [];
  vi.stubGlobal("fetch", () => Promise.resolve(new Response(null)));
  const client = gateway({ baseUrl: "https://api.example", send: request => {
    if (request.method === "GET") return Promise.resolve(status());
    writes.push(request);
    if (request.url.endsWith("/roads/import")) return Promise.resolve(Response.json({ job_id: incident, status_url: "/job" }));
    if (request.url.endsWith("/complete")) return Promise.resolve(Response.json({ intent_id: id, status_url: "/status" }));
    return Promise.resolve(Response.json({ intent_id: id, expires_at: state.expires_at, part_size: null,
      put_urls: [origin + "/bucket/quarantine/" + id + "?X-Amz-Signature=test"] }));
  } });
  const view = render(<QueryClientProvider client={new QueryClient()}>
    <RoadImport scope={{ channel: "web", actor: id }} client={client} locale={locale} incident={incident} origin={storage} />
  </QueryClientProvider>);
  const actions = userEvent.setup();
  async function upload() {
    await actions.upload(view.getByLabelText(t("roadFile")), new File(["{}"], "network.geojson"));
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
  expect(await view.findByText("invalid_geojson")).toBeTruthy();
  expect(view.queryByRole("button", { name: t("roadImport") })).toBeNull();
});

test("without an HTTPS storage origin file selection is unavailable", () => {
  const { view, writes } = setup(() => Response.json(state), "http://objects.example");
  expect(view.getByText(t("uploadOrigin"))).toBeTruthy();
  expect(view.queryByLabelText(t("roadFile"))).toBeNull();
  expect(writes).toHaveLength(0);
});
