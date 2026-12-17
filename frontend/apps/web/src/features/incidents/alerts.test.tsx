// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { gateway, type Profile } from "@rescuevision/api";
import { language } from "@rescuevision/i18n";
import { afterEach, expect, test } from "vitest";
import { AlertBanner } from "./alerts";
import { RoadPanel } from "./roads";

const locale = language("ar");
const { t } = locale;
const incident = "01939a00-0000-7000-8000-0000000000f1";
const actor = "01939a00-0000-7000-8000-0000000000a1";
const id = "01939a00-0000-7000-8000-0000000000b1";
const other = "01939a00-0000-7000-8000-0000000000b2";
const commander: Profile = { id: actor, email: "viewer@example.org", full_name: "Viewer", phone: null,
  role_code: "COMMANDER", agency: null, mfa_enabled: false, permissions: ["incident.view", "alert.resolve"] };
const alert = { id, title: "مياه قرب محول", rule_code: "POWER", triggered_at: "2026-12-15T09:00:00Z", severity: 5 };
const detail = {
  ...alert, assets: [{ asset_id: actor, power_state: "UNKNOWN", treated_as_energized: true }],
  hazard_ids: [incident], distance_m: 2, danger_zone: { type: "MultiPolygon", coordinates: [] },
  closed_segments: [91], acknowledged_at: null, resolved_at: null, resolution_note: null,
};
const segment = { id: 91, name: "شارع النيل", condition: "HAZARD_CLOSED", coordinates: [[31, 30], [31.01, 30.01]],
  cost: -1, reverse_cost: -1, water_depth_cm: 20, length_m: 91, road_class: "SERVICE", distance_m: null };
const page = (items: unknown[]) => Response.json({ items, next_cursor: null });

function setup(user = commander, roads = false, mismatch = false, copy = locale, zone: { type: string; coordinates: number[][][][] } = detail.danger_zone) {
  const calls: Request[] = [];
  const writes: Request[] = [];
  let status = "ACTIVE";
  let denied = false;
  const client = gateway({ baseUrl: "https://console.example", send: async request => {
    const url = new URL(request.url);
    calls.push(request);
    if (denied) return new Response(null, { status: 403 });
    if (url.pathname.endsWith("/roads")) return page([segment]);
    if (request.method === "POST") {
      writes.push(request);
      const resolve = url.pathname.endsWith("/resolve");
      const body = resolve ? await request.clone().json() as { false_alarm: boolean } : undefined;
      status = body ? body.false_alarm ? "FALSE_ALARM" : "RESOLVED" : "ACKNOWLEDGED";
      return Response.json({ alert_id: mismatch ? other : id, status, reopened: 0 });
    }
    if (url.pathname.endsWith("/" + id)) return Response.json({ ...detail, status, danger_zone: zone });
    return page(url.searchParams.get("status") === status ? [{ ...alert, status }] : []);
  } });
  const props = { client, scope: { channel: "web" as const, actor }, user, incident, locale: copy, writable: true };
  const view = render(<QueryClientProvider client={new QueryClient()}>
    <AlertBanner {...props} />
    {roads && <RoadPanel {...props} />}
  </QueryClientProvider>);
  const actions = userEvent.setup();
  const open = async () => { await actions.click(await view.findByText(alert.title)); await view.findByText(t("powerUnknown")); };
  return { view, calls, writes, open, actions, deny: () => { denied = true; } };
}
afterEach(cleanup);

test("active and acknowledged are distinct persistent lists and acknowledgement never resolves", async () => {
  const { view, actions, calls, writes, open } = setup();
  await view.findByText(alert.title);
  expect(calls).toHaveLength(2);
  expect(calls.every(call => !new URL(call.url).searchParams.has("bbox"))).toBe(true);
  await open();
  expect(view.getByText(t("alertTreatedLive"))).toBeTruthy();
  expect(view.getByText(t("roadId").replace("{id}", "91"))).toBeTruthy();
  await actions.click(view.getByText(t("alertAcknowledge")));
  expect(writes).toHaveLength(0);
  await actions.click(view.getByText(t("continueAction")));
  await within(view.getByRole("region", { name: t("alertSeen") })).findByText(alert.title);
  expect(writes[0]?.url).toContain("/" + id + "/acknowledge");
  expect(writes).toHaveLength(1);
  await open();
  expect(view.queryByText(t("alertAcknowledge"))).toBeNull();
  expect(view.getByText(t("alertResolve"))).toBeTruthy();
});

test.each([true, false])("a terminal decision checks the reason and reloads overlapping road closures (false alarm %s)", async flag => {
  const { view, actions, calls, writes, open } = setup(commander, true);
  await actions.click(view.getByText(t("roadArea")));
  for (const [name, value] of [["west", "31"], ["south", "30"], ["east", "31.01"], ["north", "30.01"]] as const) {
    await actions.type(view.getByLabelText(t(name)), value);
  }
  await actions.click(view.getByText(t("continueAction")));
  await view.findByText(t("HAZARD_CLOSED"));
  await open();
  await actions.click(view.getByText(t(flag ? "alertDismiss" : "alertResolve")));
  await actions.type(view.getByRole("textbox"), "ab");
  await actions.click(view.getByText(t("continueAction")));
  expect(writes).toHaveLength(0);
  await actions.type(view.getByRole("textbox"), "c");
  await actions.click(view.getByText(t("continueAction")));
  await view.findByText(alert.title + " · " + t("alertResolved"));
  expect(await writes[0]?.json()).toEqual({ resolution_note: "abc", false_alarm: flag });
  expect(calls.filter(call => new URL(call.url).pathname.endsWith("/roads"))).toHaveLength(2);
  expect(view.getByText(t("HAZARD_CLOSED"))).toBeTruthy();
  await actions.click(view.getByText(t("alertHistory")));
  await within(view.getByRole("region", { name: t(flag ? "alertFalse" : "alertClosed") })).findByText(alert.title);
});

test("view-only staff cannot decide and denied refresh hides alert details", async () => {
  const { view, open, actions, deny } = setup({ ...commander, permissions: ["incident.view"] });
  await open();
  expect(view.queryByText(t("alertResolve"))).toBeNull();
  deny();
  const active = within(view.getByRole("region", { name: t("alertActive") }));
  const refresh = active.getAllByText(t("refresh")).at(-1);
  if (!refresh) throw new Error("Missing alert refresh");
  await actions.click(refresh);
  await active.findByRole("alert");
  expect(view.queryByText(alert.title)).toBeNull();
  expect(view.queryByText(t("powerUnknown"))).toBeNull();
});

test("a different alert receipt never confirms acknowledgement", async () => {
  const { view, open, actions } = setup(commander, false, true);
  await open();
  await actions.click(view.getByText(t("alertAcknowledge")));
  await actions.click(view.getByText(t("continueAction")));
  await view.findByText(t("errors.unknown"));
  expect(view.queryByText(t("alertAcknowledged"))).toBeNull();
});

test("area results preserve incident warnings and do not duplicate response commands", async () => {
  const { view, actions, calls, writes, deny } = setup();
  const active = within(view.getByRole("region", { name: t("alertActive") }));
  await active.findByText(alert.title);
  await actions.click(view.getByText(t("alertBounds")));
  for (const [key, value] of [["west", "٣١"], ["south", "٣٠"], ["east", "٣١.٠١"], ["north", "٣٠.٠١"]] as const) {
    await actions.type(view.getByLabelText(t(key)), value);
  }
  await actions.click(view.getByText(t("continueAction")));
  const area = within(await view.findByRole("region", { name: t("alertAreaResults") }));
  await area.findByText(t("noRecords"));
  expect(calls.map(call => new URL(call.url).searchParams.getAll("bbox"))).toEqual([[], [], ["31,30,31.01,30.01"], ["31,30,31.01,30.01"]]);
  await actions.click(await area.findByText(alert.title));
  await area.findByText(t("powerUnknown"));
  expect(area.queryByText(t("alertAcknowledge"))).toBeNull();
  deny();
  const refresh = within(area.getByRole("region", { name: t("alertAreaActive") })).getAllByText(t("refresh")).at(-1);
  if (!refresh) throw new Error("Missing area refresh");
  await actions.click(refresh);
  await area.findByRole("alert");
  expect(area.queryByText(alert.title)).toBeNull();
  expect(active.getByText(alert.title)).toBeTruthy();
  await actions.click(area.getByText(t("removeBounds")));
  expect(view.queryByText(t("alertAreaResults"))).toBeNull();
  expect(writes).toHaveLength(0);
});

test.each(["en", "ar"])("incident warning persists through failure and clears on denial or empty results (%s)", async code => {
  const active = language(code);
  let state = "active";
  const client = gateway({ baseUrl: "https://console.example", send: request => {
    if (state === "denied") return Promise.resolve(new Response(null, { status: 403 }));
    if (state === "error") return Promise.resolve(new Response(null, { status: 500 }));
    return Promise.resolve(page(state === "active" && new URL(request.url).searchParams.get("status") === "ACTIVE"
      ? [{ ...alert, status: "ACTIVE" }] : []));
  } });
  const cache = new QueryClient();
  const view = render(<QueryClientProvider client={cache}>
    <AlertBanner client={client} scope={{ channel: "web", actor }} user={commander} incident={incident} locale={active} writable={false} />
  </QueryClientProvider>);
  const name = active.t("reviewActiveAlerts");
  expect(view.getAllByText(active.t("loading")).length).toBeGreaterThan(0);
  expect(view.queryByRole("button", { name })).toBeNull();
  const button = await view.findByRole("button", { name });
  await userEvent.click(button);
  expect(document.activeElement).toBe(view.getByRole("heading", { name: active.t("compoundAlerts") }));
  state = "error";
  await cache.invalidateQueries();
  await within(view.getByRole("button", { name }).parentElement ?? view.container).findByText(active.t("stale"));
  state = "denied";
  await cache.invalidateQueries();
  await waitFor(() => { expect(view.queryByRole("button", { name })).toBeNull(); });
  expect(view.queryByRole("button", { name })).toBeNull();
  state = "empty";
  await cache.invalidateQueries();
  await view.findAllByText(active.t("noRecords"));
  expect(view.queryByRole("button", { name })).toBeNull();
});

test.each(["ar", "en"])("danger zone has readable bounds without WebGL and disappears on denial (%s)", async code => {
  const copy = language(code);
  const zone = { type: "MultiPolygon", coordinates: [[[[31, 30], [32, 30], [31, 31], [31, 30]]]] };
  const { view, actions, deny } = setup(commander, false, false, copy, zone);
  await actions.click(await view.findByText(alert.title));
  await actions.click(await view.findByText(copy.t("alertZone")));
  await view.findByText(copy.t("alertZoneBounds"));
  expect(view.getByText(copy.t("east")).nextElementSibling?.textContent).toBe((32).toLocaleString(copy.locale));
  expect(view.getByText(copy.t("mapUnavailable"))).toBeTruthy();
  deny();
  const active = within(view.getByRole("region", { name: copy.t("alertActive") }));
  const refresh = active.getAllByText(copy.t("refresh"))[0];
  if (!refresh) throw new Error("Missing refresh");
  await actions.click(refresh);
  await active.findByRole("alert");
  expect(view.queryByText(copy.t("alertZoneBounds"))).toBeNull();
});
