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
const teamId = "01939a00-0000-7000-8000-0000000000c1";
const locale = language("ar");
const { t } = locale;
const admin: Profile = {
  id: me, email: "admin@example.org", full_name: "Admin", phone: null, role_code: "AGENCY_ADMIN",
  agency: { id: own, name: "Own" }, mfa_enabled: false, permissions: ["user.manage", "team.manage"],
};
const problem = (code: string, status: number) => Response.json({ status, code, message_key: "errors." + code },
  { status, headers: { "content-type": "application/problem+json" } });
const page = (items: unknown[]) => Response.json({ items, next_cursor: null });
const row = { id: teamId, name: "الشفاء", agency_id: own, geom: { lat: 30, lon: 31 },
  facility_type: "HOSPITAL", capacity_total: 10, capacity_available: 3, distance_m: null };
const cache = new QueryClient();
afterEach(() => { cleanup(); cache.clear(); });
function setup(send: (request: Request) => Response, user = admin) {
  const writes: Request[] = [];
  const client = gateway({ baseUrl: "https://console.example", send: request => {
    if (request.method !== "GET") writes.push(request);
    return Promise.resolve(send(request));
  } });
  const view = render(<QueryClientProvider client={cache}>
    <Administration client={client} user={user} locale={locale} />
  </QueryClientProvider>);
  const person = userEvent.setup();
  return { view, writes, person, click: async (name: string) => person.click(await view.findByRole("button", { name })) };
}
test("only own facilities are editable and a refreshed denial removes all actions", async () => {
  let denied = false;
  const { click, view, writes } = setup(() => denied ? problem("permission_denied", 403) : page([{ ...row, agency_id: me }]));
  await click(t("facilities"));
  await click(row.name);
  expect(view.queryByText(t("editFacility"))).toBeNull();
  denied = true;
  await click(t("refresh"));
  await view.findByText(t("errors.permission_denied"));
  expect(view.queryByText(t("addFacility"))).toBeNull();
  expect(view.queryByText(row.name)).toBeNull();
  expect(writes).toHaveLength(0);
});
test("Arabic capacity changes respect total and send only the changed field", async () => {
  let saved = row;
  const { view, click, writes, person } = setup(req => {
    if (req.method === "GET") return page([saved]);
    saved = { ...row, capacity_available: 0 };
    return Response.json(saved);
  });
  await click(t("facilities"));
  await click(row.name);
  await click(t("editFacility"));
  const input = view.getByLabelText(t("capacityAvailable"));
  await person.clear(input);
  await person.type(input, "١١");
  await click(t("continueAction"));
  await view.findByText(t("errors.facility_capacity_invalid"));
  expect(writes).toHaveLength(0);
  await person.clear(input);
  await person.type(input, "٠");
  await click(t("continueAction"));
  await view.findByText(t("capacityAvailable") + " · 0");
  expect(writes[0]?.method).toBe("PATCH");
  expect(await writes[0]?.json()).toEqual({ capacity_available: 0 });
});
test("creation from an empty directory delegates agency selection to the server", async () => {
  let added = false;
  const { view, click, writes, person } = setup(req => {
    if (req.method === "GET") return page(added ? [row] : []);
    added = true;
    return Response.json(row, { status: 201 });
  });
  await click(t("facilities"));
  await view.findByText(t("noRecords"));
  await click(t("addFacility"));
  await person.type(view.getByLabelText(t("name")), row.name);
  await person.selectOptions(view.getByLabelText(t("facilityType")), row.facility_type);
  await person.type(view.getByLabelText(t("latitude")), "٣٠");
  await person.type(view.getByLabelText(t("longitude")), "٣١");
  await click(t("continueAction"));
  await view.findByText(row.name);
  expect(await writes[0]?.json()).toEqual({ name: row.name, facility_type: row.facility_type, geom: row.geom });
});
test("no facility administration without team.manage", () => {
  const { view } = setup(() => page([]), { ...admin, permissions: ["user.manage"] });
  expect(view.queryByText(t("facilities"))).toBeNull();
});
