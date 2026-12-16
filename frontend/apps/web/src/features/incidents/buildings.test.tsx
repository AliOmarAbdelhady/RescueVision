// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { gateway } from "@rescuevision/api";
import { language } from "@rescuevision/i18n";
import { afterEach, expect, test } from "vitest";
import BuildingPanel from "./buildings";

const incident = "01939a00-0000-7000-8000-0000000000f1";
const id = "01939a00-0000-7000-8000-0000000000a1";
const ring = [[30, 31], [30.001, 31], [30, 31.001], [30, 31]];
const building = { id, incident_id: incident, address: "Chosen address", source: "OSM", created_at: "2026-12-15T09:00:00Z",
  footprint: { type: "Polygon", coordinates: [ring] }, area_m2: 150, occupancy: "RESIDENTIAL", construction: "WOOD",
  floors: 2, height_m: null, est_occupants: 0, assessment_id: id, damage_grade: "MAJOR", review_status: "PENDING" };
const cache = new QueryClient();
afterEach(() => { cleanup(); cache.clear(); });
function setup(locale = language("ar"), reply?: (url: URL) => Response | undefined) {
  const seen: Request[] = [];
  const client = gateway({ baseUrl: "https://console.example", send: request => {
    seen.push(request);
    const url = new URL(request.url);
    return Promise.resolve(reply?.(url) ?? (url.pathname.endsWith("/damage-summary") ?
      Response.json([{ damage_grade: "MAJOR", count: 2, confirmed: 1, pending: 1 }]) :
      url.pathname.endsWith(id) ? Response.json(building) : Response.json({ items: [building], next_cursor: null })));
  } });
  const view = render(<QueryClientProvider client={cache}>
    <BuildingPanel client={client} locale={locale} incident={incident} scope={{ actor: id, channel: "web" }} />
  </QueryClientProvider>);
  const person = userEvent.setup();
  return { view, seen, t: locale.t, click: async (name: string) => person.click(await view.findByRole("button", { name })) };
}

test.each(["en", "ar"] as const)("summary and paged inventory keep proposals distinct in %s", async code => {
  const { click, view, t, seen } = setup(language(code));
  await view.findByText(t("gradePending"));
  expect(await view.findAllByText(new RegExp(t("MAJOR")))).toHaveLength(2);
  expect(view.queryByText(building.address)).toBeNull();
  expect(seen).toHaveLength(2);
  await click(id);
  await view.findByText(building.address);
  expect(seen).toHaveLength(3);
});
test("a denied detail cannot reuse the list address", async () => {
  const { click, view } = setup(language("en"), url => url.pathname.endsWith(id) ? new Response(null, { status: 403 }) : undefined);
  await click(id);
  await view.findByRole("alert");
  expect(view.queryByText(building.address)).toBeNull();
});
test.each([ring.slice(0, 3), [...ring, [30, 32]], [[181, 0], ...ring, [181, 0]], Array.from({ length: 10001 }, () => [30, 31])].map(points => ({ points })))(
  "reject malformed or oversized footprints %#", async ({ points }) => {
    const { view } = setup(language("en"), url => url.pathname.endsWith("/buildings") ?
      Response.json({ items: [{ ...building, footprint: { type: "Polygon", coordinates: [points] } }], next_cursor: null }) : undefined);
    await view.findByRole("alert");
    expect(view.queryByText(id)).toBeNull();
  });
