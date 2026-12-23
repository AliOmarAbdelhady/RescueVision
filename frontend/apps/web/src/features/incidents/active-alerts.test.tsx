// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createRootRoute, createRouter, RouterProvider } from "@tanstack/react-router";
import { cleanup, render, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { gateway, type Profile } from "@rescuevision/api";
import { language } from "@rescuevision/i18n";
import { afterEach, expect, test } from "vitest";
import ActiveAlerts from "./active-alerts";
import { incidentSearch } from "./search";

const incident = "01939a00-0000-7000-8000-0000000000f1";
const row = { incident_id: incident, incident_name: "الجيزة", id: "01939a00-0000-7000-8000-0000000000a1",
  rule_code: "POWER", status: "ACTIVE", title: "Water", severity: 5, triggered_at: "2026-12-15T09:00:00Z" };
afterEach(cleanup);

function setup(code: string, allowed = true) {
  const locale = language(code);
  const cache = new QueryClient();
  const user: Profile = { id: incident, email: "staff@example.org", full_name: "Staff", phone: null,
    agency: null, mfa_enabled: false, role_code: "COMMANDER", permissions: allowed ? ["incident.view"] : [] };
  const reads: URL[] = [];
  let state = "empty";
  const client = gateway({ baseUrl: "https://console.example", send: request => {
    const url = new URL(request.url);
    reads.push(url);
    if (state === "denied" || state === "error") return Promise.resolve(new Response(null, { status: state === "denied" ? 403 : 500 }));
    const next = url.searchParams.has("cursor");
    return Promise.resolve(Response.json({ items: state === "empty" ? [] : next ? [{ ...row, id: incident, title: "Fire" }] : [row],
      next_cursor: state === "empty" || next ? null : "abc.def" }));
  } });
  const router = createRouter({ routeTree: createRootRoute({ validateSearch: incidentSearch, component: () =>
    <QueryClientProvider client={cache}><ActiveAlerts client={client} user={user} locale={locale} /></QueryClientProvider> }) });
  const view = render(<RouterProvider router={router} />);
  return { view, reads, router, t: locale.t, refresh: async (value: string) => { state = value; await cache.invalidateQueries(); } };
}

test.each(["en", "ar"])("one paginated feed opens the chosen incident without a write (%s)", async code => {
  const { view, reads, router, t, refresh } = setup(code);
  await view.findByText(t("noRecords"));
  await refresh("active");
  await userEvent.click(await view.findByText(t("reviewActiveAlerts")));
  await userEvent.click(await view.findByText(t("more")));
  await view.findByText("Fire");
  expect(reads.map(url => url.pathname)).toEqual(Array<string>(3).fill("/api/v1/alerts/active"));
  expect(reads[2]?.searchParams.get("cursor")).toBe("abc.def");
  const open = view.getAllByText(t("openIncident"))[0];
  if (!open) throw new Error("Missing incident action");
  await userEvent.click(open);
  await waitFor(() => { expect(router.state.location.search).toEqual({ incident }); });
});

test.each(["en", "ar"])("failed reads mark stale warnings and denial removes names (%s)", async code => {
  const { view, t, refresh } = setup(code);
  await view.findByText(t("noRecords"));
  await refresh("active");
  await view.findByText(row.title);
  await refresh("error");
  await view.findByText(t("stale"));
  await refresh("denied");
  await view.findByText(t("retry"));
  expect(view.queryByText(row.incident_name)).toBeNull();
  expect(view.queryByText(row.title)).toBeNull();
});

test("no incident permission makes no request", async () => {
  const { reads, router } = setup("en", false);
  await router.load();
  expect(reads).toHaveLength(0);
});

test.each(["en", "ar"])("keyboard review announces expansion and preserves focus on return (%s)", async code => {
  const { view, t, refresh } = setup(code);
  await view.findByText(t("noRecords"));
  await refresh("active");
  const button = await view.findByRole("button", { name: t("reviewActiveAlerts"), expanded: false });
  button.focus();
  await userEvent.keyboard("{Enter}");
  expect(await view.findByRole("button", { name: t("hideAlerts"), expanded: true })).toBe(button);
  expect(view.getByRole("button", { name: t("openIncident") })).toBeTruthy();
  await userEvent.keyboard(" ");
  expect(document.activeElement).toBe(button);
  expect(button.getAttribute("aria-expanded")).toBe("false");
  expect(view.queryByRole("button", { name: t("openIncident") })).toBeNull();
});
