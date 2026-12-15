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
import { IncidentMap } from "./incident-map";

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

function setup(layers: Layout["layers"], url = "/?incident=" + incident) {
  const seen: string[] = [];
  const client = gateway({ baseUrl: "https://console.example", send: request => {
    seen.push(new URL(request.url).pathname);
    return Promise.resolve(Response.json({ items: [point, area], next_cursor: null }));
  } });
  window.history.replaceState(null, "", url);
  const router = createRouter({ routeTree: createRootRoute({ validateSearch: incidentSearch, component: () =>
    <QueryClientProvider client={new QueryClient()}><IncidentMap client={client} user={user} locale={locale} layers={layers} /></QueryClientProvider> }) });
  return { view: render(<RouterProvider router={router} />), seen };
}
afterEach(cleanup);

test("zones become GeoJSON with only their id and type", () => {
  const data = collection([point, area] as Parameters<typeof collection>[0]);
  expect(data.features.map(feature => feature.properties)).toEqual([
    { id: point.id, zone_type: "EVACUATION_POINT" }, { id: area.id, zone_type: "SECTOR" }]);
  expect(data.features[1]?.geometry).toEqual(area.geom);
});

test("without WebGL the map says so and the list carries every zone with selection", async () => {
  const user = userEvent.setup();
  const { view, seen } = setup(["zones", "roads"]);
  expect(await view.findByText(t("mapUnavailable"))).toBeTruthy();
  const zone = await view.findByRole("button", { name: "قطاع شمالي" });
  expect(view.getByRole("button", { name: "نقطة إخلاء" })).toBeTruthy();
  expect(view.queryByText(t("SECTOR"))).toBeNull();
  await user.click(zone);
  expect(view.getByText(t("SECTOR"))).toBeTruthy();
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
