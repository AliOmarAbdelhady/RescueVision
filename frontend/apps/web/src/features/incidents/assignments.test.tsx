// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { gateway, missions, type Profile } from "@rescuevision/api";
import { language } from "@rescuevision/i18n";
import { afterEach, expect, test } from "vitest";
import { Assignments } from "./assignments";

const own = "01939a00-0000-7000-8000-00000000000a";
const incident = "01939a00-0000-7000-8000-0000000000f1";
const missionId = "01939a00-0000-7000-8000-0000000000f3";
const teamId = "01939a00-0000-7000-8000-0000000000c1";
const vehicleId = "01939a00-0000-7000-8000-0000000000e1";
const responder = "01939a00-0000-7000-8000-000000000004";
const locale = language("ar");
const { t } = locale;
const commander: Profile = {
  id: "01939a00-0000-7000-8000-000000000001", email: "c@example.org", full_name: "Commander", phone: null,
  role_code: "COMMANDER", agency: { id: own, name: "Own" }, mfa_enabled: false, permissions: ["mission.create", "mission.assign"],
};
const mission = { id: missionId, incident_id: incident, agency_id: own, code: "MSN-1", title: "بحث", mission_type: "SEARCH_RESCUE" as const,
  priority: 2, status: "ASSIGNED" as const, target_zone_id: null, target_geom: null, started_at: null, completed_at: null };
const row = (id: string, response: "PENDING" | "ACCEPTED" | "DECLINED", released_at: string | null = null) =>
  ({ id, team_id: teamId, user_id: null, vehicle_id: null, response, released_at });
const rows = [row("01939a00-0000-7000-8000-0000000000a1", "PENDING"), row("01939a00-0000-7000-8000-0000000000a2", "DECLINED"),
  row("01939a00-0000-7000-8000-0000000000a3", "ACCEPTED", "2026-12-15T10:00:00Z")];
const scope = { channel: "web" as const, actor: commander.id, agency: own };

function setup(manage: boolean, write: () => Response, actor = commander) {
  const writes: Request[] = [];
  const client = gateway({ baseUrl: "https://console.example", send: request => {
    const path = new URL(request.url).pathname;
    if (request.method !== "GET") {
      writes.push(request);
      return Promise.resolve(write());
    }
    if (path.endsWith("/assignment-candidates")) return Promise.resolve(Response.json({ next_cursor: null, items: [
      { user_id: responder, full_name: "مستجيب بلا وصول", role_code: "FIELD_RESPONDER", access: "NONE", assignment_id: null }] }));
    return Promise.resolve(Response.json({ next_cursor: null, items: path.endsWith("/teams")
      ? [{ id: teamId, agency_id: own, name: "فرقة ١", team_type: "RESCUE_SQUAD", status: "AVAILABLE", home_base: null, created_at: "2026-12-15T09:00:00Z" }]
      : [{ id: vehicleId, agency_id: own, team_id: null, vehicle_type: "BOAT", call_sign: "B-1", plate_number: null, max_water_depth_cm: null, status: "AVAILABLE" }] }));
  } });
  const view = render(<QueryClientProvider client={new QueryClient()}>
    <Assignments client={client} scope={scope} user={actor} locale={locale} api={missions(client, scope, incident)}
      mission={mission} rows={rows} manage={manage} />
  </QueryClientProvider>);
  return { view, writes };
}
const confirm = (user: ReturnType<typeof userEvent.setup>, view: ReturnType<typeof render>) =>
  user.click(view.getByRole("button", { name: t("continueAction") }));
afterEach(cleanup);

test("assigning needs exactly one team or responder and names the team", async () => {
  const user = userEvent.setup();
  const { view, writes } = setup(true, () => Response.json({ ...row("01939a00-0000-7000-8000-0000000000a4", "PENDING"),
    mission_id: missionId, vehicle_id: vehicleId, assigned_at: "2026-12-15T10:00:00Z", responded_at: null }, { status: 201 }));
  expect((await view.findAllByText("فرقة ١"))
    .length).toBe(3);
  await user.click(view.getByRole("button", { name: t("assign") }));
  await user.selectOptions(view.getByRole("combobox", { name: t("team") }), teamId);
  await user.type(view.getByRole("textbox", { name: t("responderId") }), responder);
  await confirm(user, view);
  expect(view.getAllByText(t("teamOrResponder")).length).toBe(2);
  expect(writes).toHaveLength(0);
  await user.clear(view.getByRole("textbox", { name: t("responderId") }));
  await user.selectOptions(view.getByRole("combobox", { name: t("vehicle") }), vehicleId);
  await confirm(user, view);
  expect(await view.findByText(t("done"))).toBeTruthy();
  expect(await writes[0]?.json()).toEqual({ team_id: teamId, user_id: null, vehicle_id: vehicleId, grant_access: false });
});

test("only open assignments can be released, after confirmation", async () => {
  const user = userEvent.setup();
  const { view, writes } = setup(true, () => Response.json({ mission_id: missionId, status: "PLANNED", assignment_id: rows[0]?.id }));
  expect(await view.findAllByRole("button", { name: t("releaseAssignment") })).toHaveLength(1);
  await user.click(view.getByRole("button", { name: t("releaseAssignment") }));
  expect(writes).toHaveLength(0);
  await confirm(user, view);
  expect(await view.findByText(t("done"))).toBeTruthy();
  expect(new URL(writes[0]?.url ?? "").pathname)
    .toBe("/api/v1/incidents/" + incident + "/missions/" + missionId + "/assignments/" + (rows[0]?.id ?? "") + "/release");
});

test("people who do not own the mission only read its assignments", async () => {
  const { view } = setup(false, () => Response.json({}));
  expect(await view.findByText(t("DECLINED"), { exact: false })).toBeTruthy();
  expect(view.queryByRole("button", { name: t("assign") })).toBeNull();
  expect(view.queryByRole("button", { name: t("releaseAssignment") })).toBeNull();
});

test("a refused assignment names who lacks access, and giving access is a deliberate choice", async () => {
  const user = userEvent.setup();
  let refuse = true;
  const { view, writes } = setup(true, () => refuse ? Response.json({ code: "assignee_access_missing",
    message_key: "errors.assignee_access_missing", status: 409 }, { status: 409, headers: { "content-type": "application/problem+json" } })
    : Response.json({ ...row("01939a00-0000-7000-8000-0000000000a4", "PENDING"), mission_id: missionId,
      assigned_at: "2026-12-15T10:00:00Z", responded_at: null }, { status: 201 }),
  { ...commander, permissions: [...commander.permissions, "incident.assign"] });
  await view.findAllByText("فرقة ١", { exact: false });
  await user.click(view.getByRole("button", { name: t("assign") }));
  await user.selectOptions(view.getByRole("combobox", { name: t("team") }), teamId);
  await confirm(user, view);
  expect(await view.findByText(t("errors.assignee_access_missing"))).toBeTruthy();
  expect(await view.findByText("مستجيب بلا وصول")).toBeTruthy();
  expect(await writes[0]?.json()).toMatchObject({ grant_access: false });
  refuse = false;
  const optIn = view.getByRole("switch", { name: t("grantMissing"), checked: false });
  await user.click(optIn);
  expect(optIn).toHaveProperty("checked", true);
  await confirm(user, view);
  expect(await view.findByText(t("done"))).toBeTruthy();
  expect(await writes[1]?.json()).toMatchObject({ team_id: teamId, grant_access: true });
  expect(view.queryByText("مستجيب بلا وصول")).toBeNull();
});

test("without the assign permission nobody is offered to give access", async () => {
  const user = userEvent.setup();
  const { view } = setup(true, () => Response.json({}));
  await user.click(view.getByRole("button", { name: t("assign") }));
  expect(view.queryByRole("combobox", { name: t("grantMissing") })).toBeNull();
  expect(view.queryByRole("switch", { name: t("grantMissing") })).toBeNull();
});
