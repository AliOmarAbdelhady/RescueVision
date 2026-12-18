// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { gateway, type Profile } from "@rescuevision/api";
import { language } from "@rescuevision/i18n";
import { afterEach, expect, test, vi } from "vitest";
import IncidentDetail from "./incident-detail";

const failure = vi.hoisted(() => ({ panel: "" }));
function panel(name: string) {
  if (failure.panel === name) throw new Error(name);
  return <p>{name}</p>;
}
vi.mock("./manage", async importOriginal => ({
  ...await importOriginal<typeof import("./manage")>(),
  Manage: () => panel("management"), Declare: () => null,
}));
vi.mock("./missions", () => ({ MissionsPanel: () => panel("missions") }));
vi.mock("./zones", () => ({ Zones: () => panel("zones") }));
vi.mock("./sos", async importOriginal => {
  const { SosPanel } = await importOriginal<typeof import("./sos")>();
  return { SosPanel: (props: Parameters<typeof SosPanel>[0]) =>
    failure.panel === "sos" ? panel("sos") : <SosPanel {...props} /> };
});
afterEach(() => { failure.panel = ""; cleanup(); });

const id = "01939a00-0000-7000-8000-000000000002";
const item = {
  id, name: "Visible", code: "INC", disaster_type: "FLOOD", status: "ACTIVE", severity: 2,
  lead_agency_id: id, started_at: "2026-12-14T09:21:07Z", closed_at: null,
  is_historical: false, capabilities: { operations: true, manage_roster: false, upload: false, analyze: false }, access_expires_at: null, participation_status: "ACTIVE", agencies: [], next_cursor: null,
};
const raised = { id, user_id: id, location: { lat: 30, lon: 31 }, location_error_m: 12, media_id: null,
  message: "SOS", status: "TRIGGERED", triggered_at: item.started_at, acknowledged_at: null,
  acknowledged_by: null, resolved_at: null, resolution_note: null };

function setup(name: string, allowed: boolean, cache = new QueryClient(), detail?: Promise<Response>) {
  failure.panel = name;
  const locale = language(allowed ? "ar" : "en");
  const user: Profile = { id, email: "viewer@example.org", full_name: "Viewer", phone: null,
    role_code: "COMMANDER", agency: { id, name: "Lead" }, mfa_enabled: true, permissions: allowed ? ["sos.respond"] : [] };
  const writes: string[] = [];
  const client = gateway({ baseUrl: "https://console.example", send: request => {
    const path = new URL(request.url).pathname;
    if (detail && path.endsWith("/" + id)) return detail;
    if (path.endsWith("/events")) return Promise.resolve(new Response("", { headers: { "Content-Type": "text/event-stream" } }));
    if (request.method !== "GET") {
      writes.push(path);
      return Promise.resolve(Response.json({ sos_id: id, status: "ACKNOWLEDGED" }));
    }
    return Promise.resolve(Response.json(path.endsWith("/" + id) ? item :
      { items: path.endsWith("/sos") ? [raised] : [], next_cursor: null }));
  } });
  const view = render(<QueryClientProvider client={cache}>
    <IncidentDetail id={id} client={client} user={user} locale={locale} scope={{ actor: id, channel: "web", agency: id }}
      selection={{ incident: id }} select={vi.fn()} />
  </QueryClientProvider>, { onCaughtError: error => { expect(error).toMatchObject({ message: name }); } });
  return { view, writes, t: locale.t };
}

test.each(["management", "zones", "missions"])("%s failure leaves keyboard SOS available through retry", async name => {
  const keyboard = userEvent.setup();
  const { view, writes, t } = setup(name, true);
  await view.findByText(t("failure"));
  const ack = await view.findByRole("button", { name: t("acknowledgeSos") });
  ack.focus();
  await keyboard.keyboard("{Enter}");
  const confirm = view.getByRole("button", { name: t("continueAction") });
  failure.panel = "";
  await keyboard.click(view.getByRole("button", { name: t("retry") }));
  await view.findByText(name);
  expect(view.getByRole("button", { name: t("continueAction") })).toBe(confirm);
  confirm.focus();
  await keyboard.keyboard("{Enter}");
  await view.findByText(t("done"));
  expect(writes).toEqual(["/api/v1/incidents/" + id + "/sos/" + id + "/acknowledge"]);
});

test("a failed SOS panel recovers independently and grants no action to a reader", async () => {
  const { view, writes, t } = setup("sos", false);
  await view.findByText(t("failure"));
  const sibling = view.getByText("missions");
  failure.panel = "";
  await userEvent.setup().click(view.getByRole("button", { name: t("retry") }));
  await view.findByText(t("TRIGGERED"));
  expect(view.getByText("missions")).toBe(sibling);
  expect(view.queryByRole("button", { name: t("acknowledgeSos") })).toBeNull();
  expect(writes).toHaveLength(0);
});

test("reopening waits for current participation before mounting the dispatch panels", async () => {
  const cache = new QueryClient();
  const initial = setup("", true, cache);
  await initial.view.findByRole("button", { name: initial.t("acknowledgeSos") });
  initial.view.unmount();
  let finish!: (response: Response) => void;
  const detail = new Promise<Response>(resolve => { finish = resolve; });
  const { view, t } = setup("", true, cache, detail);
  expect(view.queryByText(item.name)).toBeNull();
  expect(view.queryByText("missions")).toBeNull();
  finish(Response.json({ ...item, participation_status: null }));
  await view.findByText(t("TRIGGERED"));
  expect(view.queryByRole("button", { name: t("acknowledgeSos") })).toBeNull();
  view.unmount();
  cache.clear();
});
