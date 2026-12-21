// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { gateway } from "@rescuevision/api";
import { mapProducts } from "@rescuevision/api/src/imagery";
import { language } from "@rescuevision/i18n";
import { afterEach, expect, test, vi } from "vitest";
import Overlay from "./overlay";

vi.mock("../map/canvas", () => ({ webgl: () => true, default: ({ selected }: { selected?: string }) => <output>{selected}</output> }));
const incident = "01939a00-0000-7000-8000-0000000000f1";
const cache = new QueryClient();
afterEach(() => { cleanup(); cache.clear(); });

test.each(["ar", "en"])("bounded overlay keeps matching identifiers separate and drops all on denial (%s)", async code => {
  const locale = language(code);
  const { t } = locale;
  const area = "31,30,31.01,30.01";
  const requests: URL[] = [];
  let denied = false;
  const client = gateway({ baseUrl: "https://console.example", send: request => {
    const url = new URL(request.url);
    requests.push(url);
    return Promise.resolve(denied ? new Response(null, { status: 403 }) :
      Response.json({ type: "FeatureCollection", features: url.searchParams.get("layer") === "roads" ? [] : [
        { type: "Feature", geometry: { type: "Point", coordinates: [31, 30] }, properties: { category: url.searchParams.get("layer") === "hazards" ? "FLOOD_WATER" : null }, id: incident },
      ] }));
  } });
  const api = mapProducts(client, { actor: incident, channel: "web" }, incident);
  const view = render(<QueryClientProvider client={cache}>
    <Overlay locale={locale} api={api} area={area} names={["zones", "roads", "hazards", "cases"]} />
  </QueryClientProvider>);
  expect(requests).toHaveLength(0);
  const add = (name: string) => userEvent.click(view.getByText(t("overlayAdd") + " · " + name));
  await add(t("roads"));
  await view.findByText(t("noRecords"));
  await add(t("zones"));
  await add(t("hazards"));
  expect(view.getByText(t("overlayAdd") + " · " + t("cases")).hasAttribute("disabled")).toBe(true);
  await userEvent.click(await view.findByText(t("hazards") + " · " + incident));
  expect(view.getByText("hazards/" + incident)).toBeTruthy();
  expect(view.getByText(t("FLOOD_WATER"))).toBeTruthy();
  expect(view.queryByText("FLOOD_WATER")).toBeNull();
  expect(view.getByText(t("zones") + " · " + incident)).toBeTruthy();
  expect(requests.every(url => url.searchParams.get("bbox") === area)).toBe(true);
  denied = true;
  await cache.invalidateQueries();
  await view.findByRole("alert");
  expect(view.queryByText("hazards/" + incident)).toBeNull();
  expect(view.queryByText(t("zones") + " · " + incident)).toBeNull();
});
