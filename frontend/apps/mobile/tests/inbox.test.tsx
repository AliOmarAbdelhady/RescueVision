import { act, cleanup, fireEvent, render, waitFor } from "@testing-library/react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { language } from "@rescuevision/i18n";
import { gateway, type Profile } from "@rescuevision/api";
import { MobileInbox } from "../src/features/inbox/list";

const mockStop = jest.fn();
let mockTap: (payload: unknown) => void;
let mockReceived: () => void;
jest.mock("expo-notifications", () => ({
  addNotificationReceivedListener: (listener: () => void) => { mockReceived = listener; return { remove: mockStop }; },
  addNotificationResponseReceivedListener: (listener: () => void) => { mockTap = listener; return { remove: mockStop }; },
}));

let cache: QueryClient;
beforeEach(() => { cache = new QueryClient(); mockStop.mockClear(); });
afterEach(async () => {
  await cleanup();
  cache.clear();
});

const locale = language("ar");
const { t } = locale;
const id = "01939a00-0000-7000-8000-0000000000f1";
const user: Profile = {
  id: "01939a00-0000-7000-8000-000000000001", email: "c@example.org", full_name: "Responder", phone: null,
  role_code: "FIELD_RESPONDER", agency: null, mfa_enabled: false, permissions: ["incident.view"],
};
const row = {
  incident_id: id, severity: 5, read_at: null, alert_id: null, mission_id: null, case_id: null, route_id: null,
  id: "01939a00-0000-7000-8000-0000000000b1", kind: "SOS", title: "notifications.sos.title",
  body: "notifications.sos.body", created_at: "2026-12-15T09:00:00Z", sos_id: null,
};
const incident = {
  id, name: "الجيزة", code: "INC", disaster_type: "FLOOD", status: "ACTIVE", severity: 2,
  lead_agency_id: id, started_at: row.created_at, closed_at: null, is_historical: false, capabilities: { operations: true, manage_roster: false, upload: false, analyze: false }, access_expires_at: null,
  participation_status: "ACTIVE", agencies: [], next_cursor: null,
};
function denied() {
  return Response.json({ status: 404, code: "incident_not_found", message_key: "errors.incident_not_found" },
    { status: 404, headers: { "content-type": "application/problem+json" } });
}

async function setup(detail: () => Response = denied) {
  const calls: Request[] = [];
  let read = false;
  let allowed = true;
  const client = gateway({ baseUrl: "https://api.example", send: request => {
    calls.push(request);
    if (request.method === "POST") { read = true; return Promise.resolve(Response.json({ updated: 1 })); }
    if (request.url.includes("/incidents/")) return Promise.resolve(detail());
    if (!allowed) return Promise.resolve(new Response(null, { status: 403 }));
    return Promise.resolve(Response.json({ items: read ? [] : [row], next_cursor: null }));
  } });
  const view = await render(<QueryClientProvider client={cache}>
    <MobileInbox locale={locale} user={user} client={client} />
  </QueryClientProvider>);
  await view.findByText(t("notifications.sos.title"));
  return { calls, view, revoke: () => { allowed = false; } };
}

test("only the selected notification is marked and the unread page refreshes", async () => {
  const { view, calls } = await setup();
  await fireEvent.press(view.getByText(t("markRead")));
  expect(await view.findByText(t("inboxEmpty"))).toBeTruthy();
  expect(await calls[1]?.json()).toEqual({ notification_ids: [row.id] });
});

test("the linked incident must reauthorize even when previously opened", async () => {
  let allowed = true;
  const { view } = await setup(() => allowed ? Response.json(incident) : denied());
  await fireEvent.press(view.getByText(t("openIncident")));
  await view.findByText(/الجيزة/);
  await fireEvent.press(view.getByText(t("openIncident")));
  allowed = false;
  await fireEvent.press(view.getByText(t("openIncident")));
  expect(await view.findByText(t("errors.incident_not_found"))).toBeTruthy();
  expect(view.queryByText(/الجيزة/)).toBeNull();
});

test("foreground receipt and taps reload only the authenticated inbox and hide results on denial", async () => {
  const { view, calls, revoke } = await setup();
  await act(() => { mockReceived(); });
  await waitFor(() => { expect(calls).toHaveLength(2); });
  revoke();
  await act(() => { mockTap({ url: "https://external.example", incident_id: id }); });
  await waitFor(() => { expect(view.queryByText(t("notifications.sos.title"))).toBeNull(); });
  expect(calls).toHaveLength(3);
  expect(calls.every(call => new URL(call.url).pathname === "/api/v1/me/notifications")).toBe(true);
  await view.unmount();
  expect(mockStop).toHaveBeenCalledTimes(2);
});

test("mobile inbox trims pages and recovers an expired continuation from the first page", async () => {
  const cursors: string[] = [];
  const client = gateway({ baseUrl: "https://api.example", send: request => {
    const cursor = new URL(request.url).searchParams.get("cursor") ?? "0.page";
    cursors.push(cursor);
    const n = Number(cursor.split(".")[0]);
    if (n === 3) return Promise.resolve(Response.json({
      status: 422, code: "invalid_cursor", message_key: "errors.invalid_cursor",
    }, { status: 422, headers: { "content-type": "application/problem+json" } }));
    return Promise.resolve(Response.json({ items: [{ ...row, id: row.id.slice(0, -1) + String(n), body: "notice-" + String(n) }],
      next_cursor: String(n + 1) + ".page" }));
  } });
  const view = await render(<QueryClientProvider client={cache}>
    <MobileInbox locale={locale} user={user} client={client} />
  </QueryClientProvider>);
  for (let i = 0; i < 3; i++) {
    await view.findByText("notice-" + String(i));
    if (i === 2) {
      expect(view.queryByText("notice-0")).toBeNull();
      expect(view.getByText(t("firstPage"))).toBeTruthy();
    }
    await fireEvent.press(view.getByText(t("more")));
  }
  await view.findByText("notice-0");
  expect(cursors).toEqual(["0.page", "1.page", "2.page", "3.page", "0.page"]);
});
