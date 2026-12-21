// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { gateway, type Profile } from "@rescuevision/api";
import { language } from "@rescuevision/i18n";
import { afterEach, expect, test, vi } from "vitest";
import { Administration } from "./administration";

const own = "01939a00-0000-7000-8000-00000000000a";
const other = "01939a00-0000-7000-8000-00000000000b";
const me = "01939a00-0000-7000-8000-000000000001";
const peer = "01939a00-0000-7000-8000-000000000002";
const stranger = "01939a00-0000-7000-8000-000000000003";
const locale = language("ar");
const { t } = locale;
const admin: Profile = {
  id: me, email: "admin@example.org", full_name: "Admin", phone: null, role_code: "AGENCY_ADMIN",
  agency: { id: own, name: "Own" }, mfa_enabled: false, permissions: ["user.manage"],
};
const platform: Profile = { ...admin, role_code: "PLATFORM_ADMIN", agency: null, permissions: ["user.manage", "agency.manage"] };
function person(id: string, agency_id: string | null, status = "ACTIVE", role_code = "ANALYST") {
  return {
    id, agency_id, role_code, full_name: "Person " + id.slice(-1), job_title: null, badge_number: null, status,
    created_at: "2026-12-15T09:00:00Z", contact_hidden: false, email: "p@example.org", phone: null, last_login_at: null,
  };
}
const agency = { id: own, name: "الإسعاف", agency_type: "EMS", created_at: "2026-12-15T09:00:00Z",
  is_active: true, phone: "123", parent_agency_id: null, jurisdiction: null };
const people = [person(me, own, "ACTIVE", "AGENCY_ADMIN"), person(peer, own, "SUSPENDED"), person(stranger, other)];
const roles = { permissions: [], roles: [
  { code: "PLATFORM_ADMIN", name: "Platform", scope: "PLATFORM", permissions: [] },
  { code: "ANALYST", name: "Analyst", scope: "AGENCY", permissions: [] },
] };
const problem = (code: string, status: number, extra = {}) => Response.json(
  { status, code, message_key: "errors." + code, ...extra },
  { status, headers: { "content-type": "application/problem+json" } });

const path = (request: Request) => new URL(request.url).pathname;
type Reply = (request: Request) => Response | undefined;
function setup(user: Profile, reply: Reply = () => undefined) {
  const seen: Request[] = [];
  const send = vi.fn((request: Request) => {
    seen.push(request);
    const path = new URL(request.url).pathname.replace("/api/v1", "");
    const custom = reply(request);
    if (custom) return Promise.resolve(custom);
    if (path === "/agencies") return Promise.resolve(Response.json({ items: [agency], next_cursor: null }));
    if (path === "/roles") return Promise.resolve(Response.json(roles));
    if (path === "/users") return Promise.resolve(Response.json({ items: people, next_cursor: null }));
    const found = people.find(row => path === "/users/" + row.id);
    if (found) return Promise.resolve(Response.json(found));
    return Promise.resolve(problem("not_found", 404));
  });
  const view = render(<QueryClientProvider client={new QueryClient()}>
    <Administration client={gateway({ baseUrl: "https://console.example", send })} user={user} locale={locale} />
  </QueryClientProvider>);
  return { seen, view, writes: () => seen.filter(request => request.method !== "GET") };
}
afterEach(cleanup);

test("people without user.manage see no administration and send nothing", () => {
  const { view, seen } = setup({ ...admin, role_code: "ANALYST", permissions: [] });
  expect(view.container.textContent).toBe("");
  expect(seen).toHaveLength(0);
});

test("an agency admin manages only their own agency and never themselves", async () => {
  const user = userEvent.setup();
  const { view, seen } = setup(admin);
  expect(view.queryByRole("button", { name: t("audit") })).toBeNull();
  await user.click(view.getByRole("button", { name: t("users") }));
  await user.click(await view.findByRole("button", { name: "Person 1" }));
  expect(await view.findByRole("button", { name: t("editUser") })).toBeTruthy();
  const listed = seen.map(request => new URL(request.url)).find(url => url.pathname === "/api/v1/users");
  expect(listed?.searchParams.get("agency_id")).toBe(admin.agency?.id);
  expect(view.queryByRole("button", { name: t("suspend") })).toBeNull();
  await user.click(view.getByRole("button", { name: "Person 1" }));
  await user.click(view.getByRole("button", { name: "Person 3" }));
  expect(await view.findByText(t("ACTIVE") + " · " + t("ANALYST"))).toBeTruthy();
  expect(view.queryByRole("button", { name: t("editUser") })).toBeNull();
});

test("an agency invitation offers agency roles, omits the agency and reports an unqueued e-mail", async () => {
  const user = userEvent.setup();
  const { view, writes } = setup(admin, request => request.method === "POST"
    ? Response.json({ user: person(peer, own, "INVITED"), invitation_queued: false }, { status: 201 }) : undefined);
  await user.click(view.getByRole("button", { name: t("users") }));
  await user.click(await view.findByRole("button", { name: t("invite") }));
  const role = view.getByRole("combobox", { name: t("role") });
  expect(within(role).queryByRole("option", { name: t("PLATFORM_ADMIN") })).toBeNull();
  expect(view.queryByRole("textbox", { name: t("agencyId") })).toBeNull();
  expect(view.queryByRole("combobox", { name: t("agencyChoice") })).toBeNull();
  await user.type(view.getByRole("textbox", { name: t("full_name") }), "سارة");
  await user.type(view.getByRole("textbox", { name: t("email") }), "sara@example.org");
  await user.selectOptions(role, "ANALYST");
  await user.click(view.getByRole("button", { name: t("continueAction") }));
  expect(await view.findByText(t("notQueued"))).toBeTruthy();
  expect(await writes()[0]?.json()).toEqual({ full_name: "سارة", email: "sara@example.org", role_code: "ANALYST" });
});

test("a platform role with an agency is refused locally and the input is kept", async () => {
  const user = userEvent.setup();
  const { view, writes } = setup(platform);
  await user.click(view.getByRole("button", { name: t("users") }));
  await user.click(await view.findByRole("button", { name: t("invite") }));
  await user.type(view.getByRole("textbox", { name: t("full_name") }), "سارة");
  await user.type(view.getByRole("textbox", { name: t("email") }), "sara@example.org");
  await user.selectOptions(view.getByRole("combobox", { name: t("role") }), "PLATFORM_ADMIN");
  await user.selectOptions(view.getByRole("combobox", { name: t("agencyChoice") }), own);
  await user.click(view.getByRole("button", { name: t("continueAction") }));
  expect(await view.findByText(t("errors.role_scope_mismatch"))).toBeTruthy();
  expect(view.getByRole("textbox", { name: t("full_name") })).toHaveProperty("value", "سارة");
  expect(writes()).toHaveLength(0);
});

test("server validation marks the e-mail field and keeps the form", async () => {
  const user = userEvent.setup();
  const { view } = setup(platform, request => request.method === "POST"
    ? problem("invalid_input", 422, { errors: [{ loc: ["body", "email"], type: "value_error" }] }) : undefined);
  await user.click(view.getByRole("button", { name: t("users") }));
  await user.click(await view.findByRole("button", { name: t("invite") }));
  await user.type(view.getByRole("textbox", { name: t("full_name") }), "سارة");
  await user.type(view.getByRole("textbox", { name: t("email") }), "sara@example.org");
  await user.selectOptions(view.getByRole("combobox", { name: t("role") }), "PLATFORM_ADMIN");
  await user.click(view.getByRole("button", { name: t("continueAction") }));
  expect(await view.findByText(t("errors.invalid_input"))).toBeTruthy();
  const email = view.getByRole("textbox", { name: t("email") });
  expect(email.getAttribute("aria-invalid")).toBe("true");
  expect(email).toHaveProperty("value", "sara@example.org");
});

test("reactivation confirms first and a refusal shows its catalogued message", async () => {
  const user = userEvent.setup();
  const { view, writes } = setup(admin, request => request.method === "POST" ? problem("user_not_managed", 403) : undefined);
  await user.click(view.getByRole("button", { name: t("users") }));
  await user.click(await view.findByRole("button", { name: "Person 2" }));
  await user.click(await view.findByRole("button", { name: t("activate") }));
  expect(writes()).toHaveLength(0);
  await user.click(view.getByRole("button", { name: t("continueAction") }));
  expect(await view.findByText(t("errors.user_not_managed"))).toBeTruthy();
  expect(new URL(writes()[0]?.url ?? "").pathname).toBe("/api/v1/users/" + peer + "/reactivate");
});

test("a denied list shows the refusal without rows, and a malformed list is not shown", async () => {
  const user = userEvent.setup();
  const denied = setup(admin, request => path(request) === "/api/v1/users" ? problem("permission_denied", 403) : undefined);
  await user.click(denied.view.getByRole("button", { name: t("users") }));
  expect(await denied.view.findByText(t("errors.permission_denied"))).toBeTruthy();
  expect(denied.view.queryByRole("button", { name: "Person 1" })).toBeNull();
  cleanup();
  const broken = setup(admin, request => path(request) === "/api/v1/users"
    ? Response.json({ items: [{ ...people[0], status: "DELETED" }], next_cursor: null }) : undefined);
  await user.click(broken.view.getByRole("button", { name: t("users") }));
  expect(await broken.view.findByText(t("errors.unknown"))).toBeTruthy();
  expect(broken.view.queryByRole("button", { name: "Person 1" })).toBeNull();
});

test("the platform admin reads the audit log", async () => {
  const user = userEvent.setup();
  const entry = { id: 7, created_at: "2026-12-15T09:00:00Z", actor_user_id: me, action: "INVITATION_SENT",
    entity_table: "users", entity_id: peer, before: null, after: null };
  const { view } = setup(platform, request => path(request) === "/api/v1/admin/audit-log"
    ? Response.json({ items: [entry,
      { ...entry, id: 8, action: "LOGIN_SUCCEEDED", entity_table: "security", entity_id: null },
      { ...entry, id: 9, action: "LOCKED_OUT", entity_table: "team_members", entity_id: null },
      { ...entry, id: 10, action: "UNKNOWN_EVENT", entity_table: "new_table", entity_id: null }], next_cursor: null }) : undefined);
  await user.click(view.getByRole("button", { name: t("audit") }));
  expect(await view.findByText(t("auditInviteSent"))).toBeTruthy();
  expect(view.queryByText("INVITATION_SENT")).toBeNull();
  expect(view.getByRole("cell", { name: t("auditLocked") })).toBeTruthy();
  expect(view.getByRole("cell", { name: t("auditMembers") })).toBeTruthy();
  expect(view.getAllByRole("cell", { name: t("UNKNOWN") })).toHaveLength(2);
  expect(view.queryByText(/UNKNOWN_EVENT|new_table/)).toBeNull();
  expect(view.getByText(peer.slice(-8))).toBeTruthy();
  expect(view.getByRole("cell", { name: t("auditLogin") })).toBeTruthy();
  expect(view.getByRole("table", { name: t("audit") })).toBeTruthy();
  expect(view.getAllByRole("columnheader").map(cell => cell.textContent)).toEqual([
    t("auditAction"), t("auditRecord"), t("auditWhen"),
  ]);
});

test("a platform invitation keeps the draft while paging through active agencies", async () => {
  const user = userEvent.setup();
  const { view, writes } = setup(platform, request => {
    if (request.method === "POST") return Response.json({ user: person(peer, other, "INVITED"), invitation_queued: true }, { status: 201 });
    if (path(request).endsWith("/agencies")) return Response.json(new URL(request.url).searchParams.get("cursor") === "more.rows" ?
      { items: [{ ...agency, id: other, name: "الشرطة" }], next_cursor: null } :
      { items: [{ ...agency, is_active: false }], next_cursor: "more.rows" });
    return undefined;
  });
  await user.click(view.getByRole("button", { name: t("users") }));
  await user.click(await view.findByRole("button", { name: t("invite") }));
  await user.type(view.getByRole("textbox", { name: t("full_name") }), "سارة");
  await user.type(view.getByRole("textbox", { name: t("email") }), "sara@example.org");
  await user.selectOptions(view.getByRole("combobox", { name: t("role") }), "ANALYST");
  expect(view.queryByRole("option", { name: agency.name })).toBeNull();
  await user.click(view.getByRole("button", { name: t("more") }));
  await user.selectOptions(view.getByRole("combobox", { name: t("agencyChoice") }), await view.findByRole("option", { name: "الشرطة" }));
  await user.click(view.getByRole("button", { name: t("continueAction") }));
  await view.findByText(t("queued"));
  expect(await writes()[0]?.json()).toEqual({ full_name: "سارة", email: "sara@example.org", role_code: "ANALYST", agency_id: other });
});

test("own agency edits omit unchanged fields, exclude self and clear parent explicitly", async () => {
  const user = userEvent.setup();
  const { view, writes } = setup(admin, request => {
    if (path(request).endsWith("/agencies")) return Response.json({ items: [agency, { ...agency, id: other, name: "الشرطة" }], next_cursor: null });
    return Response.json({ ...agency, parent_agency_id: other });
  });
  await user.click(view.getByRole("button", { name: t("agencies") }));
  await user.click(await view.findByRole("button", { name: agency.name }));
  await user.click(await view.findByRole("button", { name: t("editAgency") }));
  const parent = view.getByRole("combobox", { name: t("parentAgency") });
  expect(within(parent).queryByRole("option", { name: agency.name })).toBeNull();
  await user.selectOptions(parent, "clear");
  const phone = view.getByRole("textbox", { name: t("phone") });
  await user.clear(phone);
  await user.type(phone, "++");
  await user.click(view.getByRole("button", { name: t("continueAction") }));
  await view.findByText(t("invalidField"));
  expect(writes()).toHaveLength(0);
  await user.clear(phone);
  await user.click(view.getByRole("button", { name: t("continueAction") }));
  await waitFor(() => { expect(writes()).toHaveLength(1); });
  expect(await writes()[0]?.json()).toEqual({ phone: null, parent_agency_id: null });
});

const area = { type: "MultiPolygon", coordinates: [[[[31, 30], [32, 30], [31, 31], [31, 30]]]] };
async function agencyView(id: string, current: unknown, reject = false) {
  const user = userEvent.setup();
  const row = { ...agency, id, jurisdiction: current };
  const { view, writes } = setup(admin, request => {
    if (path(request).endsWith("/agencies")) return Response.json({ items: [row], next_cursor: null });
    if (request.method === "PATCH" && reject) return problem("invalid_geometry", 422);
    return Response.json(row);
  });
  await user.click(view.getByRole("button", { name: t("agencies") }));
  await user.click(await view.findByRole("button", { name: agency.name }));
  await view.findByRole("region", { name: t("jurisdiction") });
  return { user, view, writes };
}

test("a local boundary preview preserves holes and requires explicit confirmation", async () => {
  const { user, view, writes } = await agencyView(own, null);
  const shape = { ...area, coordinates: [[...area.coordinates.flat(), [[31.1, 30.1], [31.2, 30.1], [31.1, 30.2], [31.1, 30.1]]]] };
  await user.upload(view.getByLabelText(t("jurisdictionFile")), new File([JSON.stringify(shape)], "area.geojson"));
  await view.findByText(t("jurisdictionPreview"));
  expect(view.getAllByRole("listitem")).toHaveLength(8);
  await user.click(view.getByRole("button", { name: t("jurisdictionReplace") }));
  expect(writes()).toHaveLength(0);
  await user.click(view.getByRole("button", { name: t("continueAction") }));
  await waitFor(() => { expect(writes()).toHaveLength(1); });
  expect(await writes()[0]?.json()).toEqual({ jurisdiction: shape });
});

test("invalid file replaces a draft without sending it and invalid topology preserves the preview", async () => {
  const { user, view, writes } = await agencyView(own, null, true);
  const upload = (body: unknown) => user.upload(view.getByLabelText(t("jurisdictionFile")), new File([JSON.stringify(body)], "area.json"));
  await upload(area);
  await view.findByText(t("jurisdictionPreview"));
  await upload({ ...area, coordinates: [[[[31, 30], [32, 30], [31, 31], [31, 32]]]] });
  await view.findByText(t("errors.invalid_geometry"));
  expect(view.queryByText(t("jurisdictionReplace"))).toBeNull();
  expect(writes()).toHaveLength(0);
  await upload(area);
  await user.click(await view.findByRole("button", { name: t("jurisdictionReplace") }));
  await user.click(view.getByRole("button", { name: t("continueAction") }));
  await view.findByText(t("errors.invalid_geometry"));
  expect(view.getByText(t("jurisdictionPreview"))).toBeTruthy();
});

test("a different agency is read-only and clearing the owned area sends only null", async () => {
  const foreign = await agencyView(other, area);
  expect(foreign.view.queryByLabelText(t("jurisdictionFile"))).toBeNull();
  expect(foreign.view.queryByText(t("jurisdictionClear"))).toBeNull();
  foreign.view.unmount();
  const { user, view, writes } = await agencyView(own, area);
  await user.click(view.getByRole("button", { name: t("jurisdictionClear") }));
  expect(writes()).toHaveLength(0);
  await user.click(view.getByRole("button", { name: t("continueAction") }));
  await waitFor(() => { expect(writes()).toHaveLength(1); });
  expect(await writes()[0]?.json()).toEqual({ jurisdiction: null });
});
