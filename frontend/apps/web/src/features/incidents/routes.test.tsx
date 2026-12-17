// @vitest-environment jsdom
import { createRootRoute, createRouter, RouterProvider } from "@tanstack/react-router";
import { MapPlacement, MapSlot } from "../map/slot";
import { incidentSearch } from "./search";

import { onlineManager, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, render, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { gateway } from "@rescuevision/api";
import { language } from "@rescuevision/i18n";
import { afterEach, expect, test } from "vitest";
import { MissionRoutes } from "./routes";

const locale = language("ar");
const { t } = locale;
const incident = "01939a00-0000-7000-8000-0000000000f1";
const mission = "01939a00-0000-7000-8000-0000000000a1";
const id = "01939a00-0000-7000-8000-0000000000b1";
const summary = { id, mission_id: mission, status: "ACTIVE", algorithm: "ASTAR", rank: 1, length_m: 19,
  est_travel_s: 3, vehicle_type: "FIRE_TRUCK", computed_at: "2026-12-15T09:00:00Z", invalidated_by_alert_id: null };
const detail = { ...summary, segment_ids: [91, 92], unverified: [91], alert_title: null, coordinates: [[31, 30], [31.1, 30.1]] };

function setup(load: () => Response, status = "ACTIVE", copy = locale) {
  const { t } = copy;
  const calls: URL[] = [];
  const client = gateway({ baseUrl: "https://console.example", send: request => {
    const url = new URL(request.url);
    calls.push(url);
    return Promise.resolve(url.pathname.endsWith("/routes") ?
      Response.json({ items: [{ ...summary, status }], next_cursor: null }) : load());
  } });
  const cache = new QueryClient();
  const app = (live: boolean, current: string | null = id) => <QueryClientProvider client={cache}>
    <MissionRoutes scope={{ channel: "web", actor: id }} client={client} incident={incident} mission={mission} current={current} locale={copy} live={live} />
  </QueryClientProvider>;
  const view = render(app(true));
  const actions = userEvent.setup();
  async function inspect() {
    await actions.click(view.getByText(t("missionRoutes")));
    await actions.click(await view.findByText(t("routeInspect")));
  }
  return { view, calls, cache, inspect, replace: (next: string | null) => { view.rerender(app(true, next)); }, disconnect: () => { view.rerender(app(false)); } };
}
afterEach(cleanup);

test("active inspection uses the mission filter, marks unknown roads and hides directions on disconnect", async () => {
  const { view, calls, inspect, disconnect } = setup(() => Response.json(detail));
  expect(calls).toHaveLength(0);
  await inspect();
  await view.findByText(t("routeUnknown"));
  expect(calls[0]?.searchParams.get("mission_id")).toBe(mission);
  expect(calls).toHaveLength(2);
  disconnect();
  expect(view.queryByText(t("routeSegments"))).toBeNull();
  expect(view.getByText(t("routeUnavailable"))).toBeTruthy();
});

test("a refreshed invalidation suppresses guidance and retains the alert title", async () => {
  let invalid = false;
  const { view, cache, inspect } = setup(() => Response.json(invalid ?
    { ...detail, status: "INVALIDATED", alert_title: "تحذير", invalidated_by_alert_id: incident } : detail));
  await inspect();
  await view.findByText(t("routeSegments"));
  invalid = true;
  await cache.invalidateQueries({ queryKey: [{ incident }, "routes", mission, "detail"] });
  await view.findByText("تحذير");
  expect(view.queryByText(t("routeSegments"))).toBeNull();
  expect(view.getByText(t("routeStop"))).toBeTruthy();
});

test("an invalidated summary overrides an old active detail", async () => {
  const { view, inspect } = setup(() => Response.json(detail), "INVALIDATED");
  await inspect();
  await view.findByText(t("routeStop"));
  expect(view.queryByText(t("routeSegments"))).toBeNull();
});

test("a mismatched mission or denied refresh never exposes guidance", async () => {
  let allowed = true;
  const { view, cache, inspect } = setup(() => allowed ? Response.json(detail) : new Response(null, { status: 403 }));
  await inspect();
  await view.findByText(t("routeSegments"));
  allowed = false;
  await cache.invalidateQueries({ queryKey: [{ incident }] });
  await waitFor(() => { expect(view.queryByText(t("routeSegments"))).toBeNull(); });
  view.unmount();
  const other = setup(() => Response.json({ ...detail, mission_id: incident }));
  await other.inspect();
  await other.view.findByText(t("errors.unknown"));
  expect(other.view.queryByText(t("routeSegments"))).toBeNull();
});

test.each([null, incident])("a mission pointing at %s immediately removes the old active route", async next => {
  const { view, inspect, replace, calls } = setup(() => Response.json(detail));
  await inspect();
  await view.findByText(t("routeSegments"));
  replace(next);
  expect(view.queryByText(t("routeSegments"))).toBeNull();
  expect(view.getByText(t("routeStop"))).toBeTruthy();
  expect(calls).toHaveLength(2);
});

test("the active map warns about unknown roads and loses its list link on invalidation", async () => {
  let invalid = false;
  const cache = new QueryClient();
  const client = gateway({ baseUrl: "https://console.example", send: request =>
    Promise.resolve(Response.json(request.url.includes("/routes?") ? { items: [summary], next_cursor: null } :
      invalid ? { ...detail, status: "INVALIDATED" } : detail)) });
  window.history.replaceState(null, "", "/?incident=" + incident);
  const router = createRouter({ routeTree: createRootRoute({ validateSearch: incidentSearch, component: () =>
    <QueryClientProvider client={cache}><MapPlacement>
      <MapSlot locale={locale} layers={["roads", "routes"]} />
      <MissionRoutes scope={{ channel: "web", actor: id }} client={client} incident={incident} mission={mission} current={id} locale={locale} live />
    </MapPlacement></QueryClientProvider> }) });
  const view = render(<RouterProvider router={router} />);
  const actions = userEvent.setup();
  await actions.click(await view.findByRole("button", { name: t("routeLayer") }));
  await actions.click(view.getByRole("button", { name: t("missionRoutes") }));
  await actions.click(await view.findByText(t("routeInspect")));
  await view.findByText(t("routeMapUnknown"));
  await view.findByText(t("mapUnavailable"));
  await actions.click(view.getByText(t("showRouteList")));
  expect(document.activeElement?.contains(view.getByText(t("routeSegments")))).toBe(true);
  invalid = true;
  await cache.invalidateQueries({ queryKey: [{ incident }, "routes", mission, "detail"] });
  await view.findByText(t("routeStop"));
  expect(view.queryByText(t("routeMapUnknown"))).toBeNull();
  expect(view.queryByText(t("showRouteList"))).toBeNull();
  cache.clear();
});

test.each(["en", "ar"])("paused detail cannot retain directions before a closure arrives (%s)", async code => {
  const copy = language(code);
  let invalid = false;
  const { view, cache, inspect } = setup(() => Response.json(invalid ?
    { ...detail, status: "INVALIDATED", alert_title: "خطر", invalidated_by_alert_id: incident } : detail), "ACTIVE", copy);
  await inspect();
  await view.findByText(copy.t("routeSegments"));
  const filter = { queryKey: [{ incident }, "routes", mission, "detail"] };
  try {
    onlineManager.setOnline(false);
    invalid = true;
    await act(async () => { await cache.invalidateQueries(filter); });
    expect(cache.getQueryCache().findAll(filter)[0]?.state.fetchStatus).toBe("paused");
    await waitFor(() => { expect(view.queryByText(copy.t("routeSegments"))).toBeNull(); });
    expect(view.getByText(copy.t("routeUnavailable"))).toBeTruthy();
  } finally {
    onlineManager.setOnline(true);
  }
  await view.findByText("خطر");
  expect(view.getByText(copy.t("routeStop"))).toBeTruthy();
});
