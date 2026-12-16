// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createRootRoute, createRouter, RouterProvider } from "@tanstack/react-router";
import { cleanup, render } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { gateway, type Layout, type Profile } from "@rescuevision/api";
import { language } from "@rescuevision/i18n";
import { afterEach, expect, test } from "vitest";
import { incidentSearch } from "../incidents/search";
import { areaFeatures, collection, roadLines, routeLine } from "./features";
import { MapContent, MapPlacement, MapSlot } from "./slot";
import { ZoneMap } from "./incident-map";

const locale = language("ar");
const { t } = locale;
const incident = "01939a00-0000-7000-8000-0000000000f1";
const user: Profile = {
  id: "01939a00-0000-7000-8000-000000000001", email: "c@example.org", full_name: "Commander", phone: null,
  role_code: "COMMANDER", agency: { id: "01939a00-0000-7000-8000-00000000000a", name: "Lead" }, mfa_enabled: false, permissions: ["incident.view"],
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
  const layers = setup([]);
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

test("the roads preset never starts a zone read and switching away removes the zone view", async () => {
  const only = setup(["roads"]);
  await only.view.findByText(t("roadMapHint"));
  expect(only.seen).toHaveLength(0);
  cleanup();
  const { view } = setup(["zones", "roads"]);
  await view.findByText(point.name);
  const actions = userEvent.setup();
  await actions.click(view.getByRole("button", { name: t("roads") }));
  expect(view.queryByText(point.name)).toBeNull();
  await actions.click(view.getByRole("button", { name: t("zones") }));
  expect(await view.findByText(point.name)).toBeTruthy();
});

test("road features carry only IDs and two-way closures and respect geometry budgets", () => {
  const segment = { id: 91, name: "Street", road_class: "SERVICE", coordinates: [[31, 30], [31.01, 30.01]],
    condition: "UNKNOWN", length_m: 40, cost: -1, reverse_cost: -1, water_depth_cm: null, distance_m: null } as const;
  const closed = { ...segment, coordinates: [[31, 30], [31.01, 30.01]] };
  const data = roadLines([closed, { ...closed, id: 92, reverse_cost: 2 }]);
  expect(data?.features.map(feature => feature.properties)).toEqual([{ id: "91", closed: true }, { id: "92", closed: false }]);
  expect(data?.features[0]?.geometry).toEqual({ type: "LineString", coordinates: closed.coordinates });
  expect(roadLines([{ ...closed, coordinates: Array.from({ length: 10001 }, () => [31, 30]) }])).toBeUndefined();
  expect(roadLines(Array.from({ length: 5001 }, () => closed))).toBeUndefined();
});

test("route-only presets ask for inspection without reading zones or roads", async () => {
  const { view, seen } = setup(["cases", "routes"]);
  await view.findByText(t("routeMapHint"));
  expect(seen).toHaveLength(0);
  expect(view.queryByRole("button", { name: t("zones") })).toBeNull();
});

test("the active route is one bounded line with no invented segment boundaries", () => {
  const coordinates = [[31, 30], [31.01, 30.1]];
  expect(routeLine(incident, coordinates)?.features).toEqual([{ type: "Feature",
    geometry: { type: "LineString", coordinates }, properties: { id: incident, route: true } }]);
  expect(routeLine(incident, Array.from({ length: 10001 }, () => [31, 30]))).toBeUndefined();
});

test("hazards preset waits for disclosure and bounded geometry excludes metadata", async () => {
  const { view, seen } = setup(["hazards"]);
  await view.findByText(t("hazardMapHint"));
  expect(seen).toHaveLength(0);
  const ring = [[31, 30], [31.1, 30], [31, 30.1], [31, 30]];
  const record = { id: incident, operator: "private", geom: { type: "MultiPolygon" as const, coordinates: [[ring], [ring]] } };
  const result = areaFeatures([record]);
  expect(result?.features.map(feature => feature.properties)).toEqual([{ id: incident }, { id: incident }]);
  expect(areaFeatures([{ id: incident, geom: { type: "LineString", coordinates: Array.from({ length: 10001 }, () => [0, 0]) } }])).toBeUndefined();
  expect(areaFeatures([{ id: incident, geom: { type: "Polygon", coordinates: [[...ring, [1, 1]]] } }])).toBeUndefined();
});


test("case presets require explicit queue access without unrelated reads", async () => {
  const { view, seen } = setup(["cases", "damage"]);
  await view.findByText(t("caseMapHint"));
  expect(view.queryByText(t("noMapLayers"))).toBeNull();
  expect(seen).toHaveLength(0);
});

test("damage preset waits for inventory selection without loading buildings", async () => {
  const { view, seen } = setup(["damage"]);
  await view.findByText(t("buildingHint"));
  expect(seen).toHaveLength(0);
});
