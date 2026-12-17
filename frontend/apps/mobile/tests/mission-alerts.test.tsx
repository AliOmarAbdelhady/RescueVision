import { act, cleanup, fireEvent, render, waitFor } from "@testing-library/react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { gateway } from "@rescuevision/api";
import { language } from "@rescuevision/i18n";
import { MissionAlerts } from "../src/features/missions/alerts";

const incident = "01939a00-0000-7000-8000-0000000000f1";
const actor = "01939a00-0000-7000-8000-0000000000a1";
const alert = { id: actor, title: "Flood", status: "ACTIVE", rule_code: "POWER",
  triggered_at: "2026-12-15T09:00:00Z", severity: 5 };
let mockLive = "live";
jest.mock("../src/features/field-live", () => ({ useFieldLive: () => mockLive }));
afterEach(async () => { mockLive = "live"; await cleanup(); });

test.each(["ar", "en"])("mission warnings separate current, stale and denied reads (%s)", async code => {
  const locale = language(code);
  const { t } = locale;
  const cache = new QueryClient({ defaultOptions: { queries: { gcTime: 0 } } });
  let mode = "empty";
  const reads: Request[] = [];
  const client = gateway({ baseUrl: "https://api.example", send: request => {
    reads.push(request);
    if (mode === "denied" || mode === "error") return Promise.resolve(new Response(null, { status: mode === "denied" ? 403 : 500 }));
    if (request.url.endsWith(actor)) return Promise.resolve(Response.json({ ...alert, distance_m: 2, hazard_ids: [],
      assets: [{ asset_id: actor, power_state: "UNKNOWN", treated_as_energized: true }],
      danger_zone: { type: "MultiPolygon", coordinates: [] }, closed_segments: [91], acknowledged_at: null,
      resolved_at: null, resolution_note: null }));
    return Promise.resolve(Response.json({ items: mode === "empty" || request.url.includes("ACKNOWLEDGED") ? [] : [alert], next_cursor: null }));
  } });
  const screen = () => <QueryClientProvider client={cache}>
    <MissionAlerts client={client} scope={{ actor, channel: "mobile" }} incident={incident} locale={locale} />
  </QueryClientProvider>;
  const view = await render(screen());
  const refresh = async () => { await act(async () => { await cache.invalidateQueries(); }); };
  await fireEvent.press(await view.findByText(t("reviewActiveAlerts")));
  await view.findByText(t("noRecords"));
  mode = "active";
  await refresh();
  await fireEvent.press(await view.findByRole("button", { name: alert.title }));
  await view.findByText(t("alertTreatedLive"));
  expect(view.getByText(t("roadId").replace("{id}", "91"))).toBeTruthy();
  expect(view.queryByText(t("alertResolve"))).toBeNull();
  mockLive = "stale";
  await view.rerender(screen());
  await view.findByText(t("stale"));
  expect(view.queryByText(t("alertTreatedLive"))).toBeNull();
  mockLive = "live";
  await view.rerender(screen());
  mode = "error";
  await refresh();
  await view.findAllByText(new RegExp(t("errors.unknown")));
  mode = "denied";
  await refresh();
  await waitFor(() => { expect(view.queryByRole("button", { name: alert.title })).toBeNull(); });
  expect(reads.every(request => request.method === "GET")).toBe(true);
  cache.clear();
});
