// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createRootRoute, createRouter, RouterProvider } from "@tanstack/react-router";
import { cleanup, render } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { gateway, type Layout, type Profile } from "@rescuevision/api";
import { language } from "@rescuevision/i18n";
import { afterEach, expect, test } from "vitest";
import { incidentSearch } from "../incidents/search";
import { collection } from "./features";
import { MapContent, MapPlacement, MapSlot } from "./slot";
import { ZoneMap } from "./incident-map";

const locale = language("ar");
const { t } = locale;
const incident = "01939a00-0000-7000-8000-0000000000f1";
const user: Profile = {
  id: "01939a00-0000-7000-8000-000000000001", email: "c@example.org", full_name: "Commander", phone: null,
  role_code: "COMMANDER", agency: { id: "01939a00-0000-7000-8000-00000000000a", name: "Lead" }, permissions: ["incident.view"],
};
const point = { id: "01939a00-0000-7000-8000-0000000000e1", incident_id: incident, name: "نقطة إخلاء", zone_type: "EVACUATION_POINT",
  geom: { type: "Point", coordinates: [31.25, 30.05] } };
const area = { id: "01939a00-0000-7000-8000-0000000000e2", incident_id: incident, name: "قطاع شمالي", zone_type: "SECTOR",
  geom: { type: "Polygon", coordinates: [[[31, 30], [31.1, 30], [31.1, 30.1], [31, 30], [31, 30]]] } };

function setup(layers: Layout["layers"], url = "/?incident=" + incident, denyRefresh = false) {
  const seen: string[] = [];
  const client = gateway({ baseUrl: "https://console.example", send: request => {
    seen.push(new URL(request.url).pathname);
    if (denyRefresh && seen.length > 1) return Promise.resolve(new Response(null, { status: 403 }));
    return Promise.resolve(Response.json({ items: [point, area], next_cursor: null }));
  } });
  window.history.replaceState(null, "", url);
  const router = createRouter({ routeTree: createRootRoute({ validateSearch: incidentSearch, component: () =>
    <QueryClientProvider client={new QueryClient()}><MapPlacement>
      <MapSlot locale={locale} layers={layers} />
      <MapContent><ZoneMap client={client} user={user} locale={locale} incident={incident} /></MapContent>
    </MapPlacement></QueryClientProvider> }) });
  return { view: render(<RouterProvider router={router} />), seen };
}
afterEach(cleanup);

test("zones become GeoJSON with only their id and type", () => {
  const data = collection([point, area] as Parameters<typeof collection>[0]);
  expect(data?.features.map(feature => feature.properties)).toEqual([
    { id: point.id, zone_type: "EVACUATION_POINT" }, { id: area.id, zone_type: "SECTOR" }]);
  expect(data?.features[1]?.geometry).toEqual(area.geom);
});

test("without WebGL the map says so and the list carries every zone with selection", async () => {
  const user = userEvent.setup();
  const { view, seen } = setup(["zones", "roads"]);
  expect(await view.findByText(t("mapUnavailable"))).toBeTruthy();
  const zone = await view.findByRole("button", { name: "قطاع شمالي" });
  expect(view.getByRole("button", { name: "نقطة إخلاء" })).toBeTruthy();
  expect(view.queryByText(t("SECTOR"))).toBeNull();
  await user.click(zone);
  expect(await view.findByText(t("SECTOR"))).toBeTruthy();
  expect(new URLSearchParams(window.location.search).get("zone")).toBe(area.id);
  expect(seen).toContain("/api/v1/incidents/" + incident + "/zones");
});

test("no incident or no drawable layer asks rather than loading anything", async () => {
  const none = setup(["zones"], "/");
  expect(await none.view.findByText(t("chooseIncidentForMap"))).toBeTruthy();
  expect(none.seen).toHaveLength(0);
  cleanup();
  const layers = setup(["cases", "routes"]);
  expect(await layers.view.findByText(t("noMapLayers"))).toBeTruthy();
  expect(layers.seen).toHaveLength(0);
});

test("denied refresh removes the whole map, including the WebGL fallback", async () => {
  const { view } = setup(["zones"], undefined, true);
  await view.findByText(point.name);
  await userEvent.setup().click(view.getByRole("button", { name: t("refresh") }));
  await view.findByRole("alert");
  expect(view.queryByText(point.name)).toBeNull();
  expect(view.queryByText(t("mapUnavailable"))).toBeNull();
});

test("invalid longitude and excessive geometry never reach the renderer", () => {
  const invalid = { ...point, geom: { ...point.geom, coordinates: [181, 0] } };
  const oversized = { ...area, geom: { ...area.geom, coordinates: [Array.from({ length: 10001 }, () => [31, 30])] } };
  for (const row of [invalid, oversized]) {
    expect(collection([row] as Parameters<typeof collection>[0])).toBeUndefined();
  }
});
