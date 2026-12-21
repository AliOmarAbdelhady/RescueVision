// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { gateway, type Profile } from "@rescuevision/api";
import { language } from "@rescuevision/i18n";
import { afterEach, expect, test } from "vitest";
import { Administration } from "./administration";

const own = "01939a00-0000-7000-8000-00000000000a";
const me = "01939a00-0000-7000-8000-000000000001";
const responder = "01939a00-0000-7000-8000-000000000004";
const teamId = "01939a00-0000-7000-8000-0000000000c1";
const locale = language("ar");
const { t } = locale;
const admin: Profile = {
  id: me, email: "admin@example.org", full_name: "Admin", phone: null, role_code: "AGENCY_ADMIN",
  agency: { id: own, name: "Own" }, mfa_enabled: false, permissions: ["user.manage", "team.manage"],
};
const team = { id: teamId, agency_id: own, name: "فرقة ١", team_type: "RESCUE_SQUAD", status: "AVAILABLE",
  home_base: null, created_at: "2026-12-15T09:00:00Z" };
const member = { full_name: null, role_code: null, id: "01939a00-0000-7000-8000-0000000000d1", team_id: teamId, user_id: responder, is_leader: false,
  joined_at: "2026-12-15T09:00:00Z", left_at: null };
const vehicle = { id: "01939a00-0000-7000-8000-0000000000e1", agency_id: own, team_id: null, vehicle_type: "BOAT",
  call_sign: "B-1", plate_number: null, max_water_depth_cm: null, status: "AVAILABLE" };
const problem = (code: string, status: number) => Response.json({ status, code, message_key: "errors." + code },
  { status, headers: { "content-type": "application/problem+json" } });
const page = (items: unknown[]) => Response.json({ items, next_cursor: null });

const candidate = { ...admin, id: "01939a00-0000-7000-8000-0000000000b7", agency_id: own, role_code: "FIELD_RESPONDER",
  full_name: "سارة", job_title: null, badge_number: null, status: "ACTIVE", created_at: member.joined_at, contact_hidden: false,
  last_login_at: null };

const agencyRow = { id: own, name: "Own", agency_type: "EMS", phone: null, is_active: true, created_at: "2026-12-15T09:00:00Z", parent_agency_id: null };

function setup(user: Profile, write: (request: Request) => Response = () => problem("forbidden", 403), agency = own) {
  const seen: Request[] = [];
  const send = (request: Request) => {
    seen.push(request);
    const path = new URL(request.url).pathname.replace("/api/v1", "");
    if (request.method !== "GET") return Promise.resolve(write(request));
    if (path === "/agencies") return Promise.resolve(page([agencyRow]));
    if (path === "/users") return Promise.resolve(new URL(request.url).searchParams.has("cursor")
      ? page([{ ...candidate, agency_id: agency }]) : Response.json({ items: [], next_cursor: "next.page" }));
    if (path === "/teams") return Promise.resolve(page([team]));
    if (path === "/teams/" + teamId + "/members") return Promise.resolve(page([user.agency ? { ...member, full_name: "ليلى", role_code: "FIELD_RESPONDER" } : member]));
    if (path === "/vehicles") return Promise.resolve(page([vehicle]));
    return Promise.resolve(problem("not_found", 404));
  };
  const view = render(<QueryClientProvider client={new QueryClient()}>
    <Administration client={gateway({ baseUrl: "https://console.example", send })} user={user} locale={locale} />
  </QueryClientProvider>);
  return { view, seen, writes: () => seen.filter(request => request.method !== "GET") };
}
async function confirm(user: ReturnType<typeof userEvent.setup>, view: ReturnType<typeof render>) {
  await user.click(view.getByRole("button", { name: t("continueAction") }));
}
afterEach(cleanup);

test("a platform admin can filter by agency and create teams and vehicles with a required agency_id", async () => {
  const user = userEvent.setup();
  const { view, seen, writes } = setup({ ...admin, role_code: "PLATFORM_ADMIN", agency: null,
    permissions: ["user.manage", "agency.manage", "team.manage"] }, request =>
    Response.json(request.url.includes("/vehicles") ? vehicle : team, { status: 201 }));
  await user.click(view.getByRole("button", { name: t("teams") }));
  expect(await view.findByText(t("RESCUE_SQUAD") + " · " + t("AVAILABLE"))).toBeTruthy();
  const filter = await view.findByRole("combobox", { name: t("agencyChoice") });
  await user.selectOptions(filter, own);
  expect(seen.some(req => new URL(req.url).pathname === "/api/v1/teams" && new URL(req.url).searchParams.get("agency_id") === own)).toBe(true);
  await user.click(view.getByRole("button", { name: t("addTeam") }));
  await user.type(view.getByRole("textbox", { name: t("name") }), "فرقة ٢");
  await user.selectOptions(view.getByRole("combobox", { name: t("teamType") }), "RESCUE_SQUAD");
  await confirm(user, view);
  expect(await view.findByText(t("done"))).toBeTruthy();
  expect(await writes()[0]?.json()).toEqual({ agency_id: own, name: "فرقة ٢", team_type: "RESCUE_SQUAD" });
  await user.click(view.getByRole("button", { name: t("vehicles") }));
  await user.click(await view.findByRole("button", { name: t("addVehicle") }));
  const vehicleAgency = view.getAllByRole("combobox", { name: t("agencyChoice") }).at(-1);
  if (!vehicleAgency) throw new Error("Missing agency selector");
  await user.selectOptions(vehicleAgency, own);
  await user.type(view.getByRole("textbox", { name: t("callSign") }), "B-9");
  await user.selectOptions(view.getByRole("combobox", { name: t("vehicleType") }), "BOAT");
  await confirm(user, view);
  expect(await writes()[1]?.json()).toEqual({
    agency_id: own, call_sign: "B-9", vehicle_type: "BOAT", plate_number: null, max_water_depth_cm: null, team_id: null,
  });
});

test("an agency lists its own crews and vehicles, not partner crews a shared incident exposes", async () => {
  const user = userEvent.setup();
  const { view, seen } = setup(admin);
  await user.click(view.getByRole("button", { name: t("teams") }));
  await view.findByRole("button", { name: team.name });
  await user.click(view.getByRole("button", { name: t("vehicles") }));
  await view.findByRole("button", { name: t("addVehicle") });
  for (const list of ["/api/v1/teams", "/api/v1/vehicles"]) {
    const asked = seen.map(request => new URL(request.url)).filter(url => url.pathname === list);
    expect(asked.length).toBeGreaterThan(0);
    for (const url of asked) expect(url.searchParams.get("agency_id")).toBe(admin.agency?.id);
  }
});

test("people without team.manage get no team panels", () => {
  const { view } = setup({ ...admin, permissions: ["user.manage"] });
  expect(view.queryByRole("button", { name: t("teams") })).toBeNull();
});

test("adding a responder checks the ID locally and shows a catalogued conflict", async () => {
  const user = userEvent.setup();
  const { view, writes } = setup(admin, () => problem("already_on_team", 409));
  await user.click(view.getByRole("button", { name: t("teams") }));
  await user.click(await view.findByRole("button", { name: team.name }));
  await user.click(await view.findByRole("button", { name: t("addMember") }));
  const field = view.getByRole("textbox", { name: t("responderId") });
  await user.type(field, "not-a-uuid");
  await confirm(user, view);
  expect(writes()).toHaveLength(0);
  await user.clear(field);
  await user.type(field, responder);
  const optIn = view.getByRole("switch", { name: t("leader"), checked: false });
  await user.click(optIn);
  expect(optIn).toHaveProperty("checked", true);
  await confirm(user, view);
  expect(await view.findByText(t("errors.already_on_team"))).toBeTruthy();
  expect(await writes()[0]?.json()).toEqual({ user_id: responder, is_leader: true });
  expect(view.getByRole("textbox", { name: t("responderId") })).toHaveProperty("value", responder);
});

test("removal asks for confirmation and targets the member path", async () => {
  const user = userEvent.setup();
  const { view, writes } = setup(admin, () => Response.json({ ...member, left_at: "2026-12-15T10:00:00Z" }));
  await user.click(view.getByRole("button", { name: t("teams") }));
  await user.click(await view.findByRole("button", { name: team.name }));
  await user.click(await view.findByRole("button", { name: t("removeMember") }));
  expect(writes()).toHaveLength(0);
  await confirm(user, view);
  expect(await view.findByText(t("done"))).toBeTruthy();
  expect(new URL(writes()[0]?.url ?? "").pathname).toBe("/api/v1/teams/" + teamId + "/members/" + responder + "/remove");
});

test("a vehicle accepts Arabic digits, bounds the depth and sends blanks as null", async () => {
  const user = userEvent.setup();
  const { view, writes } = setup(admin, () => Response.json(vehicle, { status: 201 }));
  await user.click(view.getByRole("button", { name: t("vehicles") }));
  await user.click(await view.findByRole("button", { name: t("addVehicle") }));
  await user.type(view.getByRole("textbox", { name: t("callSign") }), "B-2");
  await user.selectOptions(view.getByRole("combobox", { name: t("vehicleType") }), "BOAT");
  const depth = view.getByRole("textbox", { name: t("waterDepth") });
  await user.type(depth, "501");
  await confirm(user, view);
  expect(writes()).toHaveLength(0);
  await user.clear(depth);
  await user.type(depth, "١٢٠");
  await user.selectOptions(view.getByRole("combobox", { name: t("team") }), teamId);
  await confirm(user, view);
  expect(await view.findByText(t("done"))).toBeTruthy();
  expect(await writes()[0]?.json()).toEqual({
    call_sign: "B-2", vehicle_type: "BOAT", plate_number: null, max_water_depth_cm: 120, team_id: teamId,
  });
});

test.each([own, me])("roster names require no detail lookups and the picker checks agency %s", async agency => {
  const user = userEvent.setup();
  const { view, seen, writes } = setup(admin, () => problem("already_on_team", 409), agency);
  await user.click(view.getByText(t("teams")));
  await user.click(await view.findByText(team.name));
  await view.findByText("ليلى");
  expect(view.getByText(t("FIELD_RESPONDER"))).toBeTruthy();
  expect(seen.some(request => request.url.includes("/users"))).toBe(false);
  await user.click(view.getByText(t("availableResponders")));
  await user.click(await view.findByText(t("more")));
  const reads = seen.filter(request => request.url.includes("/users"));
  expect(reads).toHaveLength(2);
  for (const request of reads) expect(Object.fromEntries(new URL(request.url).searchParams)).toMatchObject({
    agency_id: own, status: "ACTIVE", role_code: "FIELD_RESPONDER", on_team: "false", limit: "25",
  });
  if (agency !== own) {
    await view.findByRole("alert");
    expect(view.queryByText(/سارة/)).toBeNull();
    expect(writes()).toHaveLength(0);
    return;
  }
  await user.click(await view.findByText(/سارة/));
  await confirm(user, view);
  await view.findByText(t("errors.already_on_team"));
  expect(await writes()[0]?.json()).toEqual({ user_id: candidate.id, is_leader: false });
});
