import { act, cleanup, fireEvent, render } from "@testing-library/react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { gateway } from "@rescuevision/api";
import { language } from "@rescuevision/i18n";
import { RouteContext } from "../src/features/missions/route-context";

jest.mock("../src/features/missions/field-map", () => ({ __esModule: true, default: () => null }));
const incident = "01939a00-0000-7000-8000-0000000000f1";
const actor = "01939a00-0000-7000-8000-0000000000a1";
const geom = { type: "Point", coordinates: [31, 30] };
const hazard = { id: actor, geom, hazard_type: "FLOOD_WATER", severity: 4, origin: "AI_DETECTED",
  status: "SUSPECTED", observed_at: "2026-12-15T09:00:00Z", expires_at: null, location_error_m: null };
const cache = new QueryClient();
afterEach(async () => { await cleanup(); cache.clear(); });

test.each(["en", "ar"])("field context loads only one bounded selection and clears denied evidence (%s)", async code => {
  const locale = language(code);
  const { t } = locale;
  let denied = false;
  const hits: URL[] = [];
  const client = gateway({ baseUrl: "https://console.example", send: request => {
    const url = new URL(request.url);
    hits.push(url);
    const items = url.pathname.endsWith("/hazards") ? [hazard] : url.pathname.endsWith("/zones") ?
      [{ id: actor, incident_id: incident, geom, zone_type: "SECTOR", name: "Z1" }] : [];
    return Promise.resolve(denied ? new Response(null, { status: 403 }) : Response.json({ items, next_cursor: null }));
  } });
  const screen = (end: number) => <QueryClientProvider client={cache}>
    <RouteContext points={[[31, 30], [end, 30.01]]} locale={locale} client={client} incident={incident} scope={{ actor, channel: "mobile" }} />
  </QueryClientProvider>;
  const view = await render(screen(31.01));
  expect(hits).toHaveLength(0);
  await fireEvent.press(view.getByText(t("zones")));
  await view.findByText(/Z1/);
  await fireEvent.press(view.getByText(t("fieldClosedRoads")));
  await view.findByText(t("noRecords"));
  expect(hits[1]?.searchParams.get("closed_only")).toBe("true");
  await fireEvent.press(view.getByText(t("hazards")));
  const label = [t("FLOOD_WATER"), t("SUSPECTED"), t("AI_DETECTED")].join(" · ");
  await view.findByText(label);
  expect(hits[2]?.searchParams.get("bbox")).toBe("30.9990000,29.9990000,31.0110000,30.0110000");
  denied = true;
  await act(async () => { await cache.invalidateQueries(); });
  await view.findByRole("alert");
  expect(view.queryByText(label)).toBeNull();
  await view.rerender(screen(32));
  expect(view.getByText(t("fieldContextLarge"))).toBeTruthy();
  expect(view.queryByText(t("hazards"))).toBeNull();
});

test.each(["en", "ar"])("combined context retains the zones when hazards are denied (%s)", async code => {
  const locale = language(code);
  const { t } = locale;
  const client = gateway({ baseUrl: "https://console.example", send: request => {
    const url = new URL(request.url);
    if (url.pathname.endsWith("/hazards")) return Promise.resolve(new Response(null, { status: 403 }));
    const items = url.pathname.endsWith("/zones") ?
      [{ id: actor, incident_id: incident, geom, zone_type: "SECTOR", name: "Z1" }] : [];
    return Promise.resolve(Response.json({ items, next_cursor: null }));
  } });
  const view = await render(<QueryClientProvider client={cache}>
    <RouteContext points={[[31, 30], [31.01, 30.01]]} locale={locale} client={client} incident={incident} scope={{ actor, channel: "mobile" }} />
  </QueryClientProvider>);
  await fireEvent.press(view.getByText(t("allRouteLayers")));
  await view.findByRole("alert");
  await view.findByText(/Z1/);
  await view.findByText(t("noRecords"));
  await fireEvent.press(view.getByText(t("fieldContextHide")));
  expect(view.queryByText(/Z1/)).toBeNull();
  expect(view.queryByRole("alert")).toBeNull();
});
