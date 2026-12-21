// @vitest-environment jsdom
import type { ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { gateway, type Profile } from "@rescuevision/api";
import { language } from "@rescuevision/i18n";
import { afterEach, expect, test } from "vitest";
import { Declare, Manage } from "./manage";

const lead = "01939a00-0000-7000-8000-00000000000a";
const support = "01939a00-0000-7000-8000-00000000000b";
const spare = "01939a00-0000-7000-8000-00000000000c";
const id = "01939a00-0000-7000-8000-0000000000f1";
const locale = language("ar");
const { t } = locale;
const commander: Profile = {
  id: "01939a00-0000-7000-8000-000000000001", email: "c@example.org", full_name: "Commander", phone: null,
  role_code: "COMMANDER", agency: { id: lead, name: "Lead" }, mfa_enabled: false, permissions: ["incident.create", "incident.invite", "incident.view"],
};
const item = { id, name: "فيضان", severity: 3, status: "ACTIVE" as const, lead_agency_id: lead, is_historical: false, capabilities: { operations: true, manage_roster: false, upload: false, analyze: false }, access_expires_at: null,
  participation_status: "ACTIVE" as const };
const summary = { ...item, code: "INC-1", disaster_type: "FLOOD", started_at: "2026-12-15T09:00:00Z", closed_at: null };
const participant = (agency_id: string, participation: "LEAD" | "SUPPORT", status: "ACTIVE" | "INVITED" | "WITHDRAWN") =>
  ({ agency_id, agency_name: "Agency " + agency_id.slice(-2), participation, status, invited_at: "2026-12-15T09:00:00Z", joined_at: null });
const agencies = [participant(lead, "LEAD", "ACTIVE"), participant(support, "SUPPORT", "ACTIVE")];
const agency = (row: string, name: string, is_active = true) => ({ id: row, name, agency_type: "EMS", parent_agency_id: null,
  phone: null, is_active, created_at: "2026-12-15T09:00:00Z" });
const problem = (code: string, status: number) => Response.json({ status, code, message_key: "errors." + code },
  { status, headers: { "content-type": "application/problem+json" } });

function setup(write: (request: Request) => Response, ui: (props: { client: ReturnType<typeof gateway> }) => ReactNode) {
  const writes: Request[] = [];
  const client = gateway({ baseUrl: "https://console.example", send: request => {
    if (request.method === "GET") return Promise.resolve(Response.json({
      items: [agency(lead, "Lead"), agency(support, "Support"), agency(spare, "Spare"), agency("01939a00-0000-7000-8000-00000000000d", "Old", false)],
      next_cursor: null,
    }));
    writes.push(request);
    return Promise.resolve(write(request));
  } });
  const view = render(<QueryClientProvider client={new QueryClient()}>{ui({ client })}</QueryClientProvider>);
  return { view, writes };
}
const scope = { channel: "web" as const, actor: commander.id, agency: lead };
const press = async (user: ReturnType<typeof userEvent.setup>, view: ReturnType<typeof render>, name: string) => {
  await user.click(await view.findByRole("button", { name }));
};
afterEach(cleanup);

test("declaring checks the typed area locally, then asks before overlapping", async () => {
  const user = userEvent.setup();
  const { view, writes } = setup(() => writes.length === 1 ? problem("incident_overlap", 409) : Response.json(summary, { status: 201 }),
    ({ client }) => <Declare client={client} scope={scope} user={commander} locale={locale} />);
  await press(user, view, t("declareIncident"));
  await user.type(view.getByRole("textbox", { name: t("name") }), "فيضان");
  await user.selectOptions(view.getByRole("combobox", { name: t("disasterType") }), "FLOOD");
  await user.selectOptions(view.getByRole("combobox", { name: t("severity") }), "3");
  for (const [key, typed] of [["west", "٣١"], ["south", "30"], ["east", "30.5"], ["north", "30.2"]]) {
    await user.type(view.getByRole("textbox", { name: t(key as "west") }), typed ?? "");
  }
  await press(user, view, t("continueAction"));
  expect(view.getByText(t("errors.invalid_geometry"))).toBeTruthy();
  expect(writes).toHaveLength(0);
  const east = view.getByRole("textbox", { name: t("east") });
  await user.clear(east);
  await user.type(east, "31.5");
  await press(user, view, t("continueAction"));
  expect(await view.findByText(t("errors.incident_overlap"))).toBeTruthy();
  const optIn = view.getByRole("switch", { name: t("confirmOverlap"), checked: false });
  await user.click(optIn);
  expect(optIn).toHaveProperty("checked", true);
  await press(user, view, t("continueAction"));
  expect(await view.findByText(t("done"))).toBeTruthy();
  const sent = await writes[1]?.json() as { confirm_overlap: boolean; area: { coordinates: number[][][][] } };
  expect(sent.confirm_overlap).toBe(true);
  expect(sent.area.coordinates[0]?.[0]).toEqual([[31, 30], [31.5, 30], [31.5, 30.2], [31, 30.2], [31, 30]]);
});

test("people without incident.create or an agency cannot declare", () => {
  const { view } = setup(() => problem("forbidden", 403),
    ({ client }) => <Declare client={client} scope={scope} user={{ ...commander, agency: null }} locale={locale} />);
  expect(view.container.textContent).toBe("");
});

test("the lead closes, invites only absent active agencies and withdraws support", async () => {
  const user = userEvent.setup();
  const { view, writes } = setup(request => request.url.endsWith("/status")
    ? Response.json({ ...summary, status: "CLOSED" }) : Response.json(participant(spare, "SUPPORT", "INVITED"), { status: 201 }),
  ({ client }) => <Manage client={client} scope={scope} user={commander} locale={locale} item={item} agencies={agencies} />);
  await press(user, view, t("inviteAgency"));
  const choices = within(view.getByRole("combobox", { name: t("agencies") })).getAllByRole("option").map(option => option.textContent);
  expect(choices).toEqual([t("selectOption"), "Spare"]);
  await user.selectOptions(view.getByRole("combobox", { name: t("agencies") }), spare);
  await press(user, view, t("continueAction"));
  expect(await writes[0]?.json()).toEqual({ agency_id: spare });
  await press(user, view, t("withdrawAgency").replace("{agency}", "Agency " + support.slice(-2)));
  await press(user, view, t("continueAction"));
  expect(await view.findAllByText(t("done"))).toBeTruthy();
  expect(new URL(writes[1]?.url ?? "").pathname).toBe("/api/v1/incidents/" + id + "/agencies/" + support + "/withdraw");
});

test("an active support commander can withdraw its own agency, a lead cannot withdraw itself, and an invited agency can answer", async () => {
  const user = userEvent.setup();
  const helper = { ...commander, agency: { id: support, name: "Support" } };
  const active = setup(() => Response.json(participant(support, "SUPPORT", "WITHDRAWN")),
    ({ client }) => <Manage client={client} scope={scope} user={helper} locale={locale}
      item={{ ...item, participation_status: "ACTIVE" }} agencies={agencies} />);
  expect(active.view.queryByRole("button", { name: t("editIncident") })).toBeNull();
  await press(user, active.view, t("withdrawAgency").replace("{agency}", "Agency " + support.slice(-2)));
  await press(user, active.view, t("continueAction"));
  expect(await active.view.findByText(t("done"))).toBeTruthy();
  expect(new URL(active.writes[0]?.url ?? "").pathname).toBe("/api/v1/incidents/" + id + "/agencies/" + support + "/withdraw");
  active.view.unmount();

  const nonCommander = setup(() => Response.json(participant(support, "SUPPORT", "WITHDRAWN")),
    ({ client }) => <Manage client={client} scope={scope} user={{ ...helper, role_code: "ANALYST", permissions: ["incident.view"] }} locale={locale}
      item={{ ...item, participation_status: "ACTIVE" }} agencies={agencies} />);
  expect(nonCommander.view.queryByRole("button", { name: t("withdrawAgency").replace("{agency}", "Agency " + support.slice(-2)) })).toBeNull();
  nonCommander.view.unmount();

  const invited = setup(() => Response.json(participant(support, "SUPPORT", "ACTIVE")),
    ({ client }) => <Manage client={client} scope={scope} user={helper} locale={locale}
      item={{ ...item, participation_status: "INVITED" }} agencies={agencies} />);
  await press(user, invited.view, t("acceptInvitation"));
  await press(user, invited.view, t("continueAction"));
  expect(await invited.writes[0]?.json()).toEqual({ accept: true });
});

test("a historical incident offers no commands", () => {
  const { view } = setup(() => problem("forbidden", 403), ({ client }) =>
    <Manage client={client} scope={scope} user={commander} locale={locale} item={{ ...item, is_historical: true }} agencies={agencies} />);
  expect(view.getByText(t("errors.incident_read_only"))).toBeTruthy();
  expect(view.queryAllByRole("button")).toHaveLength(0);
});
