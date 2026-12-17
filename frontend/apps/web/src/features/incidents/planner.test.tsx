// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { gateway, type Profile } from "@rescuevision/api";
import { language } from "@rescuevision/i18n";
import { afterEach, expect, test } from "vitest";
import { Planner } from "./planner";

const locale = language("ar");
const { t } = locale;
const incident = "01939a00-0000-7000-8000-0000000000f1";
const mission = "01939a00-0000-7000-8000-0000000000a1";
const id = "01939a00-0000-7000-8000-0000000000b1";
const user: Profile = { id, email: "planner@example.org", full_name: "Planner", phone: null,
  role_code: "ANALYST", agency: { id, name: "Agency" }, mfa_enabled: false, permissions: ["incident.view", "route.plan"] };
const option = { rank: 1, length_m: 19, est_travel_s: 3, segment_ids: [91, 92], unverified: [91],
  reversed_edges: [false, true], coordinates: [[31, 30], [31.1, 30.1]] };
const second = { ...option, rank: 2, segment_ids: [91, 93] };
const plan = { options: [option, second], blocking_segments: [] };
const saved = { ...second, id, mission_id: mission, status: "ACTIVE", algorithm: "ASTAR",
  vehicle_type: "FIRE_TRUCK", computed_at: "2026-12-15T09:00:00Z", invalidated_by_alert_id: null, alert_title: null };
const label = t("planSelect").replace("{rank}", (2).toLocaleString(locale.locale));
const conflict = () => Response.json({ status: 409, code: "route_changed", message_key: "errors.route_changed" },
  { status: 409, headers: { "content-type": "application/problem+json" } });

function setup(result: unknown = plan, receipt = () => Response.json(saved, { status: 201 })) {
  const writes: Request[] = [];
  const client = gateway({ baseUrl: "https://console.example", send: request => {
    if (request.method === "GET") return Promise.resolve(Response.json({ items: [], next_cursor: null }));
    writes.push(request);
    return Promise.resolve(request.url.endsWith("/plan") ? Response.json(result) : receipt());
  } });
  const view = render(<QueryClientProvider client={new QueryClient()}>
    <Planner scope={{ channel: "web", actor: id }} client={client} incident={incident} mission={mission} locale={locale} user={user} />
  </QueryClientProvider>);
  const actions = userEvent.setup();
  async function fill() {
    await actions.click(await view.findByText(t("planRoute")));
    await actions.selectOptions(view.getByLabelText(t("vehicle")), "assigned");
    for (const [key, value] of [["latitude", "٣٠"], ["longitude", "٣١"], ["planLat", "30.1"], ["planLon", "31.1"]] as const) {
      await actions.type(view.getByLabelText(t(key)), value);
    }
  }
  async function select() {
    await fill();
    await actions.click(view.getByText(t("continueAction")));
    await actions.click(await view.findByText(label));
  }
  return { view, writes, actions, fill, select };
}
afterEach(cleanup);

test("dispatch follows human selection and includes the exact ordered segments and original request", async () => {
  const { actions, view, writes, select } = setup();
  await select();
  expect(writes).toHaveLength(1);
  expect(view.getAllByText(t("planReverse"))).toHaveLength(2);
  await actions.click(view.getByText(t("planSave")));
  await view.findByText(t("planSaved"));
  const request = { algorithm: "ASTAR", origin: { lat: 30, lon: 31 }, destination: { lat: 30.1, lon: 31.1 }, mission_id: mission };
  expect(await writes[0]?.json()).toEqual(request);
  expect(await writes[1]?.json()).toEqual({ ...request, rank: 2, segment_ids: [91, 93] });
});

test.each([conflict, () => Response.json({ ...saved, rank: 1 })])("a changed route drops every option and requires replanning", async receipt => {
  const { actions, view, select } = setup(plan, receipt);
  await select();
  await actions.click(view.getByText(t("planSave")));
  await view.findByText(t("errors.route_changed"));
  expect(view.queryByText(label)).toBeNull();
  expect(view.getByText(t("planRoute"))).toBeTruthy();
});

test("mixed destinations are rejected and blockers appear without a confirm action", async () => {
  const { actions, view, writes, fill } = setup({ options: [], blocking_segments: [91] });
  await fill();
  const input = view.getByLabelText(t("planId"));
  await actions.type(input, id);
  await actions.click(view.getByText(t("continueAction")));
  expect(writes).toHaveLength(0);
  await actions.clear(input);
  await actions.click(view.getByText(t("continueAction")));
  await view.findByText(t("planNone"));
  expect(view.getByText(t("roadId").replace("{id}", "91"))).toBeTruthy();
  expect(view.queryByText(t("planSave"))).toBeNull();
});
