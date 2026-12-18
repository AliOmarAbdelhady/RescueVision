// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createRootRoute, createRouter, RouterProvider } from "@tanstack/react-router";
import { cleanup, render } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { gateway, type Profile } from "@rescuevision/api";
import { language } from "@rescuevision/i18n";
import { afterEach, expect, test } from "vitest";
import { incidentSearch } from "../incidents/search";
import { InboxPanel } from "./inbox";

const incident = "01939a00-0000-7000-8000-0000000000f1";
const locale = language("ar");
const { t } = locale;
const user: Profile = {
  id: "01939a00-0000-7000-8000-000000000001", email: "c@example.org", full_name: "Commander", phone: null,
  role_code: "COMMANDER", agency: { id: "01939a00-0000-7000-8000-00000000000a", name: "Lead" }, mfa_enabled: false, permissions: [],
};
const base = { incident_id: incident, severity: 5, read_at: null, alert_id: null, mission_id: null, case_id: null, route_id: null };
const sos = { ...base, id: "01939a00-0000-7000-8000-0000000000b1", kind: "SOS", title: "notifications.sos.title",
  body: "notifications.sos.body", created_at: "2026-12-15T09:00:00.123456Z", sos_id: "01939a00-0000-7000-8000-0000000000c1" };
const hazard = { ...base, id: "01939a00-0000-7000-8000-0000000000b2", kind: "HAZARD_ALERT", severity: 4,
  title: "Flooded line", body: "Water near live cable on Nile St", created_at: "2026-12-15T08:00:00Z", sos_id: null };

function setup(rows: unknown[], write: () => Response = () => Response.json({ updated: 1 }), next: string | null = null) {
  const reads: URL[] = [];
  const writes: Request[] = [];
  const client = gateway({ baseUrl: "https://console.example", send: request => {
    if (request.method === "GET") {
      reads.push(new URL(request.url));
      return Promise.resolve(Response.json({ items: rows, next_cursor: next }));
    }
    writes.push(request);
    return Promise.resolve(write());
  } });
  const router = createRouter({ routeTree: createRootRoute({ validateSearch: incidentSearch, component: () =>
    <QueryClientProvider client={new QueryClient()}><InboxPanel client={client} user={user} locale={locale} /></QueryClientProvider> }) });
  const view = render(<RouterProvider router={router} />);
  return { view, reads, writes, router };
}
afterEach(cleanup);

test("catalogue notifications are translated and rule text is shown as written", async () => {
  const { view, reads } = setup([sos, hazard]);
  expect(await view.findByText(t("notifications.sos.title"))).toBeTruthy();
  expect(view.getByText(t("notifications.sos.body"))).toBeTruthy();
  expect(view.getByText("Flooded line")).toBeTruthy();
  expect(view.getByText("Water near live cable on Nile St")).toBeTruthy();
  expect(reads[0]?.searchParams.get("unread_only")).toBe("true");
});

test("marking one as read sends its id, and mark all covers only what is shown", async () => {
  const userActions = userEvent.setup();
  const { view, writes } = setup([sos, hazard]);
  const [first] = await view.findAllByRole("button", { name: t("markRead") });
  if (!first) throw new Error("no mark-read command");
  await userActions.click(first);
  await userActions.click(view.getByRole("button", { name: t("continueAction") }));
  expect(await view.findByText(t("done"))).toBeTruthy();
  expect(await writes[0]?.json()).toEqual({ notification_ids: [sos.id] });
  await userActions.click(view.getByRole("button", { name: t("markAllRead") }));
  await userActions.click(view.getByRole("button", { name: t("continueAction") }));
  await view.findAllByText(t("done"));
  expect(await writes[1]?.json()).toEqual({ notification_ids: [sos.id, hazard.id] });
});

test("all notifications drops the unread filter, and opening one selects its incident", async () => {
  const userActions = userEvent.setup();
  const { view, reads, router } = setup([{ ...sos, read_at: "2026-12-15T09:10:00Z" }]);
  expect(await view.findByRole("button", { name: t("unreadOnly"), pressed: true })).toBeTruthy();
  await userActions.click(view.getByRole("button", { name: t("allNotifications"), pressed: false }));
  expect(view.getByRole("button", { name: t("allNotifications"), pressed: true })).toBeTruthy();
  await view.findByText(t("notifications.sos.title"));
  expect(reads.at(-1)?.searchParams.get("unread_only")).toBe("false");
  expect(view.queryByRole("button", { name: t("markRead") })).toBeNull();
  await userActions.click(view.getByRole("button", { name: t("openIncident") }));
  expect(router.state.location.search).toEqual({ incident });
});

test("a refused read shows the catalogued message and an empty inbox says so", async () => {
  const userActions = userEvent.setup();
  const refused = setup([sos], () => Response.json({ status: 422, code: "invalid_input", message_key: "errors.invalid_input" },
    { status: 422, headers: { "content-type": "application/problem+json" } }));
  await userActions.click(await refused.view.findByRole("button", { name: t("markRead") }));
  await userActions.click(refused.view.getByRole("button", { name: t("continueAction") }));
  expect(await refused.view.findByText(t("errors.invalid_input"), { exact: false })).toBeTruthy();
  cleanup();
  const empty = setup([]);
  expect(await empty.view.findByText(t("noRecords"))).toBeTruthy();
});

test("bulk confirmation excludes already read rows and never selects unseen pages by timestamp", async () => {
  const actions = userEvent.setup();
  const { view, writes } = setup([sos, { ...hazard, read_at: hazard.created_at }], undefined, "older.page");
  await actions.click(await view.findByRole("button", { name: t("allNotifications") }));
  await view.findByRole("button", { name: t("more") });
  await actions.click(view.getByRole("button", { name: t("markAllRead") }));
  await actions.click(view.getByRole("button", { name: t("continueAction") }));
  await view.findByText(t("done"));
  expect(await writes[0]?.json()).toEqual({ notification_ids: [sos.id] });
});

test("authored hazard text and mismatched fields stay literal even when they match catalogue keys", async () => {
  const { view } = setup([
    { ...hazard, title: sos.title, body: sos.body },
    { ...sos, title: "notifications.assignment.title", body: sos.title },
  ]);
  expect(await view.findByText(sos.body)).toBeTruthy();
  expect(view.getAllByText(sos.title)).toHaveLength(2);
  expect(view.getByText("notifications.assignment.title")).toBeTruthy();
});
