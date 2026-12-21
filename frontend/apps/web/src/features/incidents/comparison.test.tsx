// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { gateway, type components } from "@rescuevision/api";
import { language } from "@rescuevision/i18n";
import { afterEach, expect, test, vi } from "vitest";
import Comparison from "./comparison";

vi.mock("../map/canvas", async original => ({
  ...await original<typeof import("../map/canvas")>(),
  webgl: () => true,
  default: ({ raised, selected }: { raised?: boolean; selected: string }) => <output>{JSON.stringify([raised, selected])}</output>,
}));
const incident = "01939a00-0000-7000-8000-0000000000f1";
const id = "01939a00-0000-7000-8000-0000000000a1";
const ring = [[30, 31], [30.001, 31], [30, 31.001], [30, 31]];
const building = { id, incident_id: incident, address: "Office", source: "OSM", created_at: "2026-12-15T09:00:00Z",
  footprint: { type: "Polygon", coordinates: [ring] }, area_m2: 150, occupancy: "RESIDENTIAL", construction: "WOOD",
  floors: 2, height_m: 8, est_occupants: 0, assessment_id: id, damage_grade: "MAJOR", review_status: "PENDING" };
const option: components["schemas"]["Option"] = { rank: 1, length_m: 19, est_travel_s: 3, segment_ids: [91],
  reversed_edges: [false], unverified: [], steps: [], coordinates: [[30, 31], [30.01, 31]] };
const cache = new QueryClient();
afterEach(() => { cleanup(); cache.clear(); });
test.each(["ar", "en"])("compare ranks independently of dispatch and withdraw heights on denial (%s)", async code => {
  const locale = language(code);
  let state = "empty";
  const requests: Request[] = [];
  const client = gateway({ baseUrl: "https://console.example", send: request => {
    requests.push(request);
    return Promise.resolve(state === "denied" ? new Response(null, { status: 403 }) :
      Response.json({ items: state === "empty" ? [] : [building], next_cursor: null }));
  } });
  const view = render(<QueryClientProvider client={cache}>
    <Comparison locale={locale} client={client} incident={incident} scope={{ channel: "web", actor: id }}
      options={[option, { ...option, rank: 2, unverified: [91] }]} />
  </QueryClientProvider>);
  await userEvent.click(view.getByText(locale.t("routeRank").replace("{rank}", (2).toLocaleString(locale.locale))));
  expect(view.getByText(locale.t("routeMapUnknown"))).toBeTruthy();
  expect(requests).toHaveLength(0);
  await userEvent.click(view.getByText(locale.t("compareHeights")));
  await view.findByText(locale.t("buildingHeightsMissing"));
  expect(new URL(requests[0]?.url ?? "").searchParams.get("bbox")).toBe("29.9999000,30.9999000,30.0101000,31.0001000");
  state = "ready";
  await cache.invalidateQueries();
  await view.findByText(id);
  expect(view.getByText(JSON.stringify([true, "2"]))).toBeTruthy();
  state = "denied";
  await cache.invalidateQueries();
  await view.findByRole("alert");
  expect(view.queryByText(id)).toBeNull();
  expect(requests.map(row => row.method)).toEqual(["GET", "GET", "GET"]);
});
