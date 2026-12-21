// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { gateway, type Profile } from "@rescuevision/api";
import { language } from "@rescuevision/i18n";
import { afterEach, expect, test } from "vitest";
import type { Detail } from "./manage";
import { Zones } from "./zones";

const agency = "01939a00-0000-7000-8000-00000000000a";
const id = "01939a00-0000-7000-8000-0000000000f1";
const zoneId = "01939a00-0000-7000-8000-0000000000f2";
const locale = language("ar");
const { t } = locale;
const commander: Profile = {
  id: "01939a00-0000-7000-8000-000000000001", email: "c@example.org", full_name: "Commander", phone: null,
  role_code: "COMMANDER", agency: { id: agency, name: "Lead" }, mfa_enabled: false, permissions: ["mission.create", "incident.view"],
};
const item = { id, name: "فيضان", severity: 3, status: "ACTIVE" as const, lead_agency_id: agency, is_historical: false, capabilities: { operations: true, manage_roster: false, upload: false, analyze: false }, access_expires_at: null,
  participation_status: "ACTIVE" as const };
const zone = { id: zoneId, incident_id: id, name: "نقطة", zone_type: "EVACUATION_POINT",
  geom: { type: "Point", coordinates: [31.25, 30.05] } };
const scope = { channel: "web" as const, actor: commander.id, agency };

function setup(user: Profile, write: (request: Request) => Response, shown: Detail = item) {
  const writes: Request[] = [];
  const client = gateway({ baseUrl: "https://console.example", send: request => {
    if (request.method === "GET") return Promise.resolve(Response.json({ items: [zone], next_cursor: null }));
    writes.push(request);
    return Promise.resolve(write(request));
  } });
  const view = render(<QueryClientProvider client={new QueryClient()}>
    <Zones client={client} scope={scope} user={user} locale={locale} item={shown} />
  </QueryClientProvider>);
  return { view, writes };
}
afterEach(cleanup);

test("zones list with a localized place, and readers get no commands", async () => {
  const { view } = setup({ ...commander, permissions: ["incident.view"] }, () => Response.json(zone));
  const place = t("zonePoint").replace("{lat}", (30.05).toLocaleString("ar")).replace("{lon}", (31.25).toLocaleString("ar"));
  expect(await view.findByText(t("EVACUATION_POINT") + " · " + place)).toBeTruthy();
  expect(view.queryByRole("button", { name: t("addPointZone") })).toBeNull();
  expect(view.queryByRole("button", { name: t("deleteZone") })).toBeNull();
});

test("a point outside the world is refused locally, then sent longitude first", async () => {
  const user = userEvent.setup();
  const { view, writes } = setup(commander, () => Response.json(zone, { status: 201 }));
  await user.click(await view.findByRole("button", { name: t("addPointZone") }));
  await user.type(view.getByRole("textbox", { name: t("name") }), "تجمع");
  await user.selectOptions(view.getByRole("combobox", { name: t("zoneType") }), "STAGING_AREA");
  const lat = view.getByRole("textbox", { name: t("latitude") });
  await user.type(lat, "91");
  await user.type(view.getByRole("textbox", { name: t("longitude") }), "٣١.٢");
  await user.click(view.getByRole("button", { name: t("continueAction") }));
  expect(writes).toHaveLength(0);
  await user.clear(lat);
  await user.type(lat, "30");
  await user.click(view.getByRole("button", { name: t("continueAction") }));
  expect(await view.findByText(t("done"))).toBeTruthy();
  expect(await writes[0]?.json()).toEqual({ name: "تجمع", zone_type: "STAGING_AREA", geom: { type: "Point", coordinates: [31.2, 30] } });
});

test("a zone outside the incident shows the catalogued refusal and keeps the input", async () => {
  const user = userEvent.setup();
  const { view } = setup(commander, () => Response.json({ status: 422, code: "zone_outside_incident",
    message_key: "errors.zone_outside_incident" }, { status: 422, headers: { "content-type": "application/problem+json" } }));
  await user.click(await view.findByRole("button", { name: t("addAreaZone") }));
  await user.type(view.getByRole("textbox", { name: t("name") }), "قطاع");
  await user.selectOptions(view.getByRole("combobox", { name: t("zoneType") }), "SECTOR");
  for (const [key, typed] of [["west", "31"], ["south", "30"], ["east", "31.1"], ["north", "30.1"]]) {
    await user.type(view.getByRole("textbox", { name: t(key as "west") }), typed ?? "");
  }
  await user.click(view.getByRole("button", { name: t("continueAction") }));
  expect(await view.findByText(t("errors.zone_outside_incident"))).toBeTruthy();
  expect(view.getByRole("textbox", { name: t("name") })).toHaveProperty("value", "قطاع");
});

test("deleting asks first and a closed incident offers no zone commands", async () => {
  const user = userEvent.setup();
  const open = setup(commander, () => Response.json(zone));
  await user.click(await open.view.findByRole("button", { name: t("deleteZone") }));
  expect(open.writes).toHaveLength(0);
  await user.click(open.view.getByRole("button", { name: t("continueAction") }));
  expect(await open.view.findByText(t("done"))).toBeTruthy();
  expect(open.writes[0]?.method).toBe("DELETE");
  expect(new URL(open.writes[0]?.url ?? "").pathname).toBe("/api/v1/incidents/" + id + "/zones/" + zoneId);
  cleanup();
  const closed = setup(commander, () => Response.json(zone), { ...item, status: "CLOSED" });
  expect(await closed.view.findByText("نقطة")).toBeTruthy();
  expect(closed.view.queryByRole("button", { name: t("deleteZone") })).toBeNull();
});
