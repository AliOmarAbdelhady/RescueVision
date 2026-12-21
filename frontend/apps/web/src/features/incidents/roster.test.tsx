// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { gateway, type Profile } from "@rescuevision/api";
import { language } from "@rescuevision/i18n";
import { afterEach, expect, test, vi } from "vitest";
import IncidentDetail from "./incident-detail";
import { OffersPanel } from "./offers";
import RosterPanel from "./roster";

const at = (tail: string) => "01939a00-0000-7000-8000-0000000000" + tail;
const incident = at("f1"), person = at("04"), grant = at("a1"), own = at("0a");
const when = "2026-12-19T09:00:00Z";
const scope = { channel: "web" as const, actor: at("01"), agency: own };
const entry = { id: grant, user_id: person, full_name: "سارة", role_code: "ANALYST", state: "ACTIVE", version: 3,
  invited_at: when, accepted_at: when, expires_at: null, closed_at: null, closed_reason: null };
const candidate = { user_id: person, full_name: "سارة", role_code: "ANALYST", access: "NONE", assignment_id: null };
const page = (...items: unknown[]) => Response.json({ items, next_cursor: null });
const problem = (code: string, status: number) => Response.json({ code, message_key: "errors." + code, status },
  { status, headers: { "content-type": "application/problem+json" } });
afterEach(cleanup);

function setup(respond: (request: Request, path: string) => Response) {
  const requests: Request[] = [];
  const client = gateway({ baseUrl: "https://console.example", send: request => {
    requests.push(request.clone());
    return Promise.resolve(respond(request, new URL(request.url).pathname.split("/").slice(-1)[0] ?? ""));
  } });
  const cache = new QueryClient();
  return { client, requests, writes: () => requests.filter(request => request.method === "POST"), user: userEvent.setup(),
    show: (node: React.ReactNode) => render(<QueryClientProvider client={cache}>{node}</QueryClientProvider>) };
}

test.each(["en", "ar"])("a manager finds a person and gives access until a date (%s)", async code => {
  const locale = language(code);
  const { t } = locale;
  const { client, requests, writes, user, show } = setup((request, path) => request.method === "POST"
    ? Response.json({ id: grant, user_id: person, state: "ACTIVE", version: 1, expires_at: "2027-01-01T00:00:00Z" }, { status: 201 })
    : path === "assignment-candidates" ? page(candidate) : page());
  const view = show(<RosterPanel client={client} scope={scope} locale={locale} incident={incident} />);
  expect(await view.findByText(t("rosterNone"))).toBeTruthy();
  await user.click(view.getByRole("button", { name: t("rosterFind") }));
  await user.type(view.getByRole("textbox", { name: t("name") }), "سار{Enter}");
  await user.click(await view.findByRole("button", { name: t("rosterGive").replace("{name}", "سارة") }));
  expect(requests.some(request => new URL(request.url).searchParams.get("q") === "سار")).toBe(true);
  const end = view.getByRole("textbox", { name: t("rosterEnds") });
  await user.type(end, "tomorrow");
  await user.click(view.getByRole("button", { name: t("continueAction") }));
  expect(writes()).toHaveLength(0);
  await user.clear(end);
  await user.type(end, "2027-01-01T00:00:00Z");
  await user.click(view.getByRole("button", { name: t("continueAction") }));
  await vi.waitFor(() => { expect(writes()).toHaveLength(1); });
  expect(await writes()[0]?.json()).toEqual({ user_id: person, mode: "DIRECT", expires_at: "2027-01-01T00:00:00Z" });
  expect(writes()[0]?.headers.get("Idempotency-Key")).toMatch(/^[0-9a-f-]{36}$/);
});

test("ending access needs a reason and keeps the warning about open missions", async () => {
  const locale = language("en");
  const { t } = locale;
  let ended = false;
  const { client, writes, user, show } = setup(request => {
    if (request.method !== "POST") return ended ? page() : page(entry);
    ended = true;
    return Response.json({ id: grant, user_id: person, state: "REVOKED", version: 4, expires_at: null, closed_at: when, open_mission_count: 2 });
  });
  const view = show(<RosterPanel client={client} scope={scope} locale={locale} incident={incident} />);
  await user.click(await view.findByRole("button", { name: t("rosterRevoke").replace("{name}", "سارة") }));
  await user.click(view.getByRole("button", { name: t("continueAction") }));
  expect(writes()).toHaveLength(0);
  await user.type(view.getByRole("textbox", { name: t("rosterReason") }), "Shift ended");
  await user.click(view.getByRole("button", { name: t("continueAction") }));
  expect(await view.findByText(t("rosterOpenWork").replace("{name}", "سارة").replace("{count}", "2"))).toBeTruthy();
  expect(await writes()[0]?.json()).toEqual({ version: 3, reason: "Shift ended" });
  expect(await view.findByText(t("rosterNone"))).toBeTruthy();
});

test("a stale revocation is explained and a retry of the same request keeps its key", async () => {
  const locale = language("en");
  const { t } = locale;
  const { client, writes, user, show } = setup(request => request.method === "POST" ? problem("assignment_changed", 409) : page(entry));
  const view = show(<RosterPanel client={client} scope={scope} locale={locale} incident={incident} />);
  await user.click(await view.findByRole("button", { name: t("rosterRevoke").replace("{name}", "سارة") }));
  await user.type(view.getByRole("textbox", { name: t("rosterReason") }), "Shift ended");
  await user.click(view.getByRole("button", { name: t("continueAction") }));
  expect(await view.findByText(t("errors.assignment_changed"))).toBeTruthy();
  await user.click(view.getByRole("button", { name: t("continueAction") }));
  await vi.waitFor(() => { expect(writes()).toHaveLength(2); });
  expect(writes()[0]?.headers.get("Idempotency-Key")).toBe(writes()[1]?.headers.get("Idempotency-Key"));
});

test("closed access shows why it ended and offers no action", async () => {
  const locale = language("ar");
  const { t } = locale;
  const { client, requests, user, show } = setup(request => new URL(request.url).searchParams.get("state") === "REVOKED"
    ? page({ ...entry, state: "REVOKED", closed_at: when, closed_reason: "account_changed" }) : page());
  const view = show(<RosterPanel client={client} scope={scope} locale={locale} incident={incident} />);
  await user.click(await view.findByRole("button", { name: t("access_REVOKED") }));
  expect(await view.findByText(t("closedAccount"))).toBeTruthy();
  expect(view.queryByRole("button", { name: t("rosterRevoke").replace("{name}", "سارة") })).toBeNull();
  expect(requests.every(request => request.method === "GET")).toBe(true);
});

test("a refused roster shows no names", async () => {
  const locale = language("en");
  const { client, show } = setup(() => problem("forbidden", 403));
  const view = show(<RosterPanel client={client} scope={scope} locale={locale} incident={incident} />);
  expect(await view.findByRole("alert")).toBeTruthy();
  expect(view.queryByRole("listitem")).toBeNull();
});

const offer = { id: grant, kind: "STAFF", version: 1, invited_at: when, expires_at: "2099-12-20T09:00:00Z" };
test.each(["en", "ar"])("an offer names no incident, and accepting opens it (%s)", async code => {
  const locale = language(code);
  const { t } = locale;
  const open = vi.fn();
  const { client, writes, user, show } = setup(request => request.method === "POST"
    ? Response.json({ id: grant, kind: "STAFF", accepted: true, incident_id: incident }) : page(offer));
  const view = show(<OffersPanel client={client} scope={scope} locale={locale} open={open} />);
  expect(await view.findByText(t("offerSTAFF"))).toBeTruthy();
  await user.click(view.getByRole("button", { name: t("offerAccept") }));
  expect(writes()).toHaveLength(0);
  await user.click(view.getByRole("button", { name: t("continueAction") }));
  await vi.waitFor(() => { expect(open).toHaveBeenCalledWith(incident); });
  expect(await writes()[0]?.json()).toEqual({ accept: true, version: 1 });
});

test("declining opens nothing, and an offer that is gone says so", async () => {
  const locale = language("en");
  const { t } = locale;
  const open = vi.fn();
  let gone = true;
  const { client, user, show } = setup(request => request.method !== "POST" ? page(offer) : gone ? problem("invitation_not_found", 404)
    : Response.json({ id: grant, kind: "STAFF", accepted: false, incident_id: null }));
  const view = show(<OffersPanel client={client} scope={scope} locale={locale} open={open} />);
  await user.click(await view.findByRole("button", { name: t("offerDecline") }));
  await user.click(view.getByRole("button", { name: t("continueAction") }));
  expect(await view.findByText(t("errors.invitation_not_found"))).toBeTruthy();
  gone = false;
  await user.click(view.getByRole("button", { name: t("continueAction") }));
  expect(await view.findByText(t("done"))).toBeTruthy();
  expect(open).not.toHaveBeenCalled();
});

const item = { id: incident, name: "فيضان", code: "INC", disaster_type: "FLOOD", status: "ACTIVE", severity: 2, lead_agency_id: own,
  started_at: when, closed_at: null, is_historical: false, participation_status: "ACTIVE", access_expires_at: null, next_cursor: null,
  area: { type: "MultiPolygon", coordinates: [] },
  agencies: [{ agency_id: own, agency_name: "الحماية المدنية", participation: "LEAD", status: "ACTIVE", invited_at: when, joined_at: when }] };
const admin: Profile = { id: scope.actor, email: "a@example.org", full_name: "Admin", phone: null, role_code: "AGENCY_ADMIN",
  agency: { id: own, name: "Own" }, mfa_enabled: false, permissions: ["incident.view", "incident.assign"] };
test("an agency administrator gets the header and the roster, and reads no operational content", async () => {
  const locale = language("ar");
  const { t } = locale;
  const { client, requests, show } = setup((_, path) => path === incident
    ? Response.json({ ...item, capabilities: { operations: false, manage_roster: true, upload: false, analyze: false } })
    : path === "events" ? new Response(new ReadableStream(), { headers: { "content-type": "text/event-stream" } }) : page());
  const view = show(<IncidentDetail client={client} scope={scope} locale={locale} user={admin} id={incident}
    selection={{ incident }} select={vi.fn()} />);
  expect(await view.findByRole("region", { name: t("roster") })).toBeTruthy();
  expect(view.getByText("الحماية المدنية")).toBeTruthy();
  expect(view.getByText(t("headerOnly"))).toBeTruthy();
  expect(within(view.container).queryByRole("button", { name: t("evidencePanel") })).toBeNull();
  await vi.waitFor(() => { expect(requests.some(request => request.url.includes("/assignments"))).toBe(true); });
  const reads = new Set(requests.map(request => new URL(request.url).pathname.replace("/api/v1/incidents/" + incident, "")));
  expect([...reads].sort()).toEqual(["", "/assignments", "/events"]);
});
