// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createRootRoute, createRouter, RouterProvider } from "@tanstack/react-router";
import { cleanup, render } from "@testing-library/react";
import { gateway, type Profile } from "@rescuevision/api";
import { language } from "@rescuevision/i18n";
import { afterEach, expect, test } from "vitest";
import { incidentSearch } from "../incidents/search";
import { Dashboard } from "./dashboard";

const locale = language("ar");
const { t } = locale;
const agency = "01939a00-0000-7000-8000-00000000000a";
const commander: Profile = {
  id: "01939a00-0000-7000-8000-000000000001", email: "c@example.org", full_name: "Commander", phone: null,
  role_code: "COMMANDER", agency: { id: agency, name: "Lead" }, mfa_enabled: false, permissions: ["incident.view", "mission.create", "mission.update_status"],
};
const preset = (widgets: unknown[], filters: Record<string, string> = {}) =>
  ({ version: 3, layout: { accent: "police", layers: ["roads"], filters, widgets } });
const problem = (code: string, status: number) => Response.json({ status, code, message_key: "errors." + code },
  { status, headers: { "content-type": "application/problem+json" } });

function setup(answer: () => Response, user: Profile = commander) {
  const seen: string[] = [];
  const client = gateway({ baseUrl: "https://console.example", send: request => {
    const path = new URL(request.url).pathname;
    seen.push(path);
    return Promise.resolve(path === "/api/v1/view-presets/current" ? answer() : Response.json({ items: [], next_cursor: null }));
  } });
  const router = createRouter({ routeTree: createRootRoute({ validateSearch: incidentSearch, component: () =>
    <QueryClientProvider client={new QueryClient()}><Dashboard client={client} user={user} locale={locale} /></QueryClientProvider> }) });
  return { view: render(<RouterProvider router={router} />), seen };
}
afterEach(cleanup);

test("widgets render in preset order with the agency accent, and unbuilt ones say so", async () => {
  const { view } = setup(() => Response.json(preset([{ key: "incident_map", row: 1, column: 2 }, { key: "dispatch", row: 1, column: 1 },
    { key: "my_missions", row: 2, column: 1 }])));
  const headings = await view.findAllByRole("heading", { level: 2 });
  expect(headings.map(heading => heading.textContent)).toEqual([t("myIncidents"), t("incidentMap"), t("myMissions")]);
  expect(view.getByText(t("widgetMobile"))).toBeTruthy();
  expect(view.container.querySelector("[data-agency='police']")).not.toBeNull();
});

test("a widget the user lacks permission for is skipped and never requested", async () => {
  const { view, seen } = setup(() => Response.json(preset([{ key: "dispatch", row: 1, column: 1 }, { key: "audit_log", row: 1, column: 2 }])));
  expect(await view.findByRole("region", { name: t("incidents") })).toBeTruthy();
  expect(view.queryByRole("region", { name: t("audit") })).toBeNull();
  expect(seen.some(path => path.includes("audit"))).toBe(false);
});

test("a missing preset shows the catalogued message and keeps the standard console", async () => {
  const { view } = setup(() => problem("preset_not_found", 404));
  expect(await view.findByText(t("errors.preset_not_found"))).toBeTruthy();
  expect(view.getByRole("heading", { name: t("myIncidents") })).toBeTruthy();
});

test("an unsafe layout is refused with the standard console, and no permitted widget shows a notice", async () => {
  const unsafe = setup(() => Response.json(preset([{ key: "dispatch", row: 1, column: 1 }], { "a b": "x" })));
  expect(await unsafe.view.findByText(t("presetInvalid"))).toBeTruthy();
  expect(unsafe.view.getByRole("heading", { name: t("myIncidents") })).toBeTruthy();
  cleanup();
  const none = setup(() => Response.json(preset([{ key: "users", row: 1, column: 1 }])));
  expect(await none.view.findByText(t("noWidgets"))).toBeTruthy();
});

test("an analyst can open an inbox incident without a dispatch widget, but a denied actor cannot", async () => {
  const answer = () => Response.json(preset([{ key: "assessments", row: 1, column: 1 }]));
  const path = "/api/v1/incidents/" + agency;
  window.history.replaceState(null, "", "/?incident=" + agency);
  try {
    const analyst = { ...commander, role_code: "ANALYST", permissions: ["assessment.review", "incident.view"] };
    const allowed = setup(answer, analyst);
    await allowed.view.findByRole("heading", { name: t("incidentDetails") });
    await allowed.view.findByText(t("assessmentHint"));
    expect(allowed.seen).toContain(path);
    cleanup();
    const denied = setup(answer, { ...analyst, permissions: ["assessment.review"] });
    await denied.view.findByText(t("widgetLater"));
    expect(denied.view.queryByRole("heading", { name: t("incidentDetails") })).toBeNull();
    expect(denied.seen).not.toContain(path);
  } finally {
    window.history.replaceState(null, "", "/");
  }
});

test("a valid preset keeps permitted facility and rule administration reachable without duplicate widgets", async () => {
  const answer = () => Response.json(preset([{ key: "dispatch", row: 1, column: 1 }]));
  const { view, seen } = setup(answer, { ...commander, role_code: "PLATFORM_ADMIN",
    permissions: ["incident.view", "team.manage", "rule.manage"] });
  await view.findByRole("heading", { name: t("incidents") });
  expect(await view.findByRole("button", { name: t("facilities") })).toBeTruthy();
  expect(view.getByRole("button", { name: t("hazardRules") })).toBeTruthy();
  expect(view.queryByRole("button", { name: t("teams") })).toBeNull();
  expect(seen.some(path => /facilities|hazard-rules/.test(path))).toBe(false);
});

test("the fallback loads administration independently from incident access", async () => {
  const { view } = setup(() => problem("preset_not_found", 404), { ...commander, permissions: ["team.manage"] });
  await view.findByRole("button", { name: t("facilities") });
  expect(view.getByRole("button", { name: t("teams") })).toBeTruthy();
  expect(view.queryByRole("button", { name: t("hazardRules") })).toBeNull();
});

test("dispatch list does not request incident detail before selection", async () => {
  window.history.replaceState(null, "", "/");
  const { view, seen } = setup(() => Response.json(preset([{ key: "dispatch", row: 1, column: 1 }])));
  await view.findByText(t("noIncidents"));
  expect(await view.findByText(t("noActiveMap"))).toBeTruthy();
  expect(view.getByText(t("activeIncidents")).nextElementSibling?.textContent).toBe((0).toLocaleString(locale.locale));
  expect(view.getByText(t("openCases")).nextElementSibling?.textContent).toBe("—");
  expect(seen).toContain("/api/v1/incidents");
  expect(seen.some(path => path.startsWith("/api/v1/incidents/"))).toBe(false);
  expect(view.queryByRole("heading", { name: t("incidentDetails") })).toBeNull();
});
