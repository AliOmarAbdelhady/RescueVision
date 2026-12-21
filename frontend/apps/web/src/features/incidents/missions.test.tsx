// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { gateway, type Profile } from "@rescuevision/api";
import { language } from "@rescuevision/i18n";
import { afterEach, expect, test } from "vitest";
import { MissionsPanel } from "./missions";

const own = "01939a00-0000-7000-8000-00000000000a";
const other = "01939a00-0000-7000-8000-00000000000b";
const id = "01939a00-0000-7000-8000-0000000000f1";
const missionId = "01939a00-0000-7000-8000-0000000000f3";
const zoneId = "01939a00-0000-7000-8000-0000000000f2";
const locale = language("ar");
const { t } = locale;
const commander: Profile = {
  id: "01939a00-0000-7000-8000-000000000001", email: "c@example.org", full_name: "Commander", phone: null,
  role_code: "COMMANDER", agency: { id: own, name: "Own" },
  mfa_enabled: false, permissions: ["incident.view", "mission.create", "mission.assign", "mission.update_status"],
};
const item = { id, name: "فيضان", severity: 3, status: "ACTIVE" as const, lead_agency_id: own, is_historical: false, capabilities: { operations: true, manage_roster: false, upload: false, analyze: false }, access_expires_at: null,
  participation_status: "ACTIVE" as const };
const mission = (status: string, agency_id = own) => ({ id: missionId, incident_id: id, agency_id, code: "MSN-1",
  title: "بحث", mission_type: "SEARCH_RESCUE", priority: 2, status, target_zone_id: null, target_geom: null,
  started_at: null, completed_at: null });
const detail = (status: string, agency_id = own) => ({ ...mission(status, agency_id), active_route_id: null, linked_cases: 0,
  next_cursor: null, assignments: [{ id: "01939a00-0000-7000-8000-0000000000f4", mission_id: missionId, team_id: null,
    user_id: commander.id, vehicle_id: null, assigned_at: "2026-12-15T09:00:00Z", released_at: null, response: "ACCEPTED",
    responded_at: null }] });
const page = (items: unknown[]) => Response.json({ items, next_cursor: null });
const zone = { id: zoneId, incident_id: id, name: "قطاع أ", zone_type: "SECTOR", geom: { type: "Point", coordinates: [31, 30] } };
const historyRow = { id: 1, from_status: "PLANNED", to_status: "ASSIGNED", changed_at: "2026-12-15T09:00:00Z", changed_by: null, note: null };

function setup(user: Profile, status: string, write: (request: Request, count: number) => Response, agency = own) {
  const writes: Request[] = [];
  const client = gateway({ baseUrl: "https://console.example", send: request => {
    const path = new URL(request.url).pathname;
    if (request.method !== "GET") {
      writes.push(request);
      return Promise.resolve(write(request, writes.length));
    }
    if (path.endsWith("/zones")) return Promise.resolve(page([zone]));
    if (path.endsWith("/missions")) return Promise.resolve(page([mission(status, agency)]));
    if (path.endsWith("/history")) return Promise.resolve(page([historyRow]));
    return Promise.resolve(Response.json(detail(status, agency)));
  } });
  const view = render(<QueryClientProvider client={new QueryClient()}>
    <MissionsPanel client={client} scope={{ channel: "web", actor: user.id, agency: own }} user={user} locale={locale} item={item} />
  </QueryClientProvider>);
  return { view, writes };
}
const confirm = (user: ReturnType<typeof userEvent.setup>, view: ReturnType<typeof render>) =>
  user.click(view.getByRole("button", { name: t("continueAction") }));
afterEach(cleanup);

test("a commander creates a mission aimed at a listed zone", async () => {
  const user = userEvent.setup();
  const { view, writes } = setup(commander, "PLANNED", () => Response.json(mission("PLANNED"), { status: 201 }));
  await user.click(await view.findByRole("button", { name: t("addMission") }));
  await user.type(view.getByRole("textbox", { name: t("missionTitle") }), "إخلاء");
  await user.selectOptions(view.getByRole("combobox", { name: t("missionType") }), "EVACUATION");
  await within(view.getByRole("combobox", { name: t("targetZone") })).findByRole("option", { name: zone.name });
  await user.selectOptions(view.getByRole("combobox", { name: t("targetZone") }), zoneId);
  await confirm(user, view);
  expect(await view.findByText(t("done"))).toBeTruthy();
  expect(await writes[0]?.json()).toEqual({ title: "إخلاء", mission_type: "EVACUATION", priority: 3, target_zone_id: zoneId });
});

test("cancelling active work needs a reason, and a retry reuses its idempotency key", async () => {
  const user = userEvent.setup();
  const { view, writes } = setup(commander, "IN_PROGRESS", (_, count) => count === 1
    ? new Response(null, { status: 502 }) : Response.json({ mission_id: missionId, status: "CANCELLED" }));
  await user.click(await view.findByRole("button", { name: "بحث" }));
  expect(await view.findByText(t("historyEntry").replace("{from}", t("PLANNED")).replace("{to}", t("ASSIGNED")), { exact: false })).toBeTruthy();
  await user.click(await view.findByRole("button", { name: t("changeStatus") }));
  const choices = within(view.getByRole("combobox", { name: t("status") })).getAllByRole("option").map(option => option.getAttribute("value"));
  expect(choices).toEqual(["", "COMPLETED", "CANCELLED"]);
  await user.selectOptions(view.getByRole("combobox", { name: t("status") }), "CANCELLED");
  await confirm(user, view);
  expect(view.getByText(t("errors.cancellation_note_required"))).toBeTruthy();
  expect(writes).toHaveLength(0);
  await user.type(view.getByRole("textbox", { name: t("note") }), "الطريق مغلق");
  await confirm(user, view);
  expect(await view.findByText(t("errors.unknown"))).toBeTruthy();
  await confirm(user, view);
  expect(await view.findByText(t("done"))).toBeTruthy();
  const keys = writes.map(request => request.headers.get("Idempotency-Key"));
  expect(keys[0]).toBeTruthy();
  expect(keys[1]).toBe(keys[0]);
  expect(await writes[1]?.json()).toEqual({ status: "CANCELLED", note: "الطريق مغلق" });
});

test("an edit refused because the mission moved on keeps the draft and never claims success", async () => {
  const user = userEvent.setup();
  const { view, writes } = setup(commander, "ASSIGNED", () => Response.json({ status: 409, code: "mission_transition",
    message_key: "errors.mission_transition" }, { status: 409, headers: { "content-type": "application/problem+json" } }));
  await user.click(await view.findByRole("button", { name: "بحث" }));
  await user.click(await view.findByRole("button", { name: t("editMission") }));
  const title = view.getByRole("textbox", { name: t("missionTitle") });
  await user.clear(title);
  await user.type(title, "بحث ليلي");
  await confirm(user, view);
  expect(await view.findByText(t("errors.mission_transition"))).toBeTruthy();
  expect((title as HTMLInputElement).value).toBe("بحث ليلي");
  expect(view.queryByText(t("done"))).toBeNull();
  expect(writes).toHaveLength(1);
});

test("another agency's mission offers progress only, never edit or cancel", async () => {
  const user = userEvent.setup();
  const { view } = setup(commander, "ASSIGNED", () => Response.json({}), other);
  await user.click(await view.findByRole("button", { name: "بحث" }));
  await user.click(await view.findByRole("button", { name: t("changeStatus") }));
  const choices = within(view.getByRole("combobox", { name: t("status") })).getAllByRole("option").map(option => option.getAttribute("value"));
  expect(choices).toEqual(["", "IN_PROGRESS"]);
  expect(view.queryByRole("button", { name: t("editMission") })).toBeNull();
});

test("a reader sees missions but no commands", async () => {
  const user = userEvent.setup();
  const { view } = setup({ ...commander, permissions: ["incident.view"] }, "ASSIGNED", () => Response.json({}));
  await user.click(await view.findByRole("button", { name: "بحث" }));
  expect(await view.findByText(t("ACCEPTED"), { exact: false })).toBeTruthy();
  expect(view.queryByRole("button", { name: t("addMission") })).toBeNull();
  expect(view.queryByRole("button", { name: t("changeStatus") })).toBeNull();
});

test("changing the intended status or note after a failure sends with a new key", async () => {
  const user = userEvent.setup();
  const { view, writes } = setup(commander, "IN_PROGRESS", (_, count) => count === 1
    ? new Response(null, { status: 502 }) : Response.json({ mission_id: missionId, status: "CANCELLED" }));
  await user.click(await view.findByRole("button", { name: "بحث" }));
  await user.click(await view.findByRole("button", { name: t("changeStatus") }));
  await user.selectOptions(view.getByRole("combobox", { name: t("status") }), "CANCELLED");
  await user.type(view.getByRole("textbox", { name: t("note") }), "الطريق مغلق");
  await confirm(user, view);
  expect(await view.findByText(t("errors.unknown"))).toBeTruthy();
  await user.type(view.getByRole("textbox", { name: t("note") }), " تمامًا");
  await confirm(user, view);
  expect(await view.findByText(t("done"))).toBeTruthy();
  const [first, second] = writes.map(request => request.headers.get("Idempotency-Key"));
  expect(first).toBeTruthy();
  expect(second).toBeTruthy();
  expect(second).not.toBe(first);
});

test.each(["ASSIGNED", "IN_PROGRESS"])("assignment pages require consistent mission status (%s)", async status => {
  const client = gateway({ baseUrl: "https://console.example", send: request => {
    const url = new URL(request.url);
    const first = detail("ASSIGNED");
    if (url.pathname.endsWith("/missions")) return Promise.resolve(page([first]));
    if (!url.pathname.endsWith(missionId)) return Promise.resolve(page([]));
    return Promise.resolve(Response.json(url.searchParams.get("cursor") === "next.page" ?
      detail(status) : { ...first, assignments: [], next_cursor: "next.page" }));
  } });
  const view = render(<QueryClientProvider client={new QueryClient()}>
    <MissionsPanel client={client} scope={{ channel: "web", actor: commander.id, agency: own }} user={commander} locale={locale} item={item} />
  </QueryClientProvider>);
  const user = userEvent.setup();
  await user.click(await view.findByText("بحث"));
  await user.click(await view.findByRole("button", { name: t("more") }));
  if (status === "ASSIGNED") expect(await view.findByText(t("ACCEPTED"))).toBeTruthy();
  else {
    await view.findByText(t("errors.unknown"));
    expect(view.queryByText(t("releaseAssignment"))).toBeNull();
  }
});

test("a mission link outside the loaded page is resolved only inside the incident and stops on denial", async () => {
  const paths: string[] = [];
  const client = gateway({ baseUrl: "https://console.example", send: request => {
    const path = new URL(request.url).pathname;
    paths.push(path);
    return Promise.resolve(path.endsWith(missionId) ? Response.json({
      status: 404, code: "mission_not_found", message_key: "errors.mission_not_found",
    }, { status: 404, headers: { "content-type": "application/problem+json" } }) : page([]));
  } });
  const view = render(<QueryClientProvider client={new QueryClient()}>
    <MissionsPanel user={commander} client={client} scope={{ channel: "web", actor: commander.id }} locale={locale}
      item={item} navigation={{ selection: { incident: id, mission: missionId }, select: () => undefined }} />
  </QueryClientProvider>);
  await view.findByText(t("errors.mission_not_found"));
  expect(paths).toContain("/api/v1/incidents/" + id + "/missions/" + missionId);
  expect(paths.some(path => path.endsWith("/history"))).toBe(false);
  expect(view.queryByText(t("editMission"))).toBeNull();
});
