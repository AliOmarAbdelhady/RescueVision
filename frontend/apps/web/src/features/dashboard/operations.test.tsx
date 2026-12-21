// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createRootRoute, createRouter, RouterProvider } from "@tanstack/react-router";
import { cleanup, render } from "@testing-library/react";
import { gateway, type Profile } from "@rescuevision/api";
import { language } from "@rescuevision/i18n";
import { afterEach, expect, test } from "vitest";
import { incidentSearch } from "../incidents/search";
import { Operations } from "./operations";

afterEach(cleanup);

test("a refreshed header-only incident suppresses the map, metrics and activity reads", async () => {
  const locale = language("en");
  const id = "01939a00-0000-7000-8000-000000000002";
  const item = {
    id, name: "Incident", code: "INC", disaster_type: "FLOOD", status: "ACTIVE", severity: 2,
    lead_agency_id: id, started_at: "2026-12-14T09:21:07Z", closed_at: null, is_historical: false,
    capabilities: { operations: true, manage_roster: false, upload: false, analyze: false }, access_expires_at: null, participation_status: "ACTIVE",
  };
  const user: Profile = {
    id, email: "viewer@example.org", full_name: "Viewer", phone: null, role_code: "AGENCY_ADMIN", agency: null, mfa_enabled: false,
    permissions: ["incident.view"],
  };
  const unexpected: string[] = [];
  const client = gateway({ baseUrl: "https://console.example", send: request => {
    const path = new URL(request.url).pathname;
    if (path === "/api/v1/incidents") return Promise.resolve(Response.json({ items: [item], next_cursor: null }));
    if (path === "/api/v1/incidents/" + id) return Promise.resolve(Response.json({
      ...item, capabilities: { ...item.capabilities, operations: false }, agencies: [], next_cursor: null,
    }));
    if (!path.endsWith("/events")) unexpected.push(path);
    return Promise.resolve(new Response(null, { status: 503 }));
  } });
  const cache = new QueryClient();
  const router = createRouter({ routeTree: createRootRoute({ validateSearch: incidentSearch, component: () =>
    <QueryClientProvider client={cache}><Operations client={client} user={user} locale={locale}>{null}</Operations></QueryClientProvider> }) });
  const view = render(<RouterProvider router={router} />);
  expect(await view.findByText(locale.t("headerOnly"))).toBeTruthy();
  expect(unexpected).toEqual([]);
});
