// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { gateway } from "@rescuevision/api";
import { language } from "@rescuevision/i18n";
import { afterEach, expect, test, vi } from "vitest";
import Layers from "./layers";

const id = "01939a00-0000-7000-8000-0000000000f1";
const locale = language("ar");
const { t } = locale;
const cache = new QueryClient();
afterEach(() => { cleanup(); cache.clear(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });
const feature = { type: "Feature", id, geometry: { type: "Point", coordinates: [31, 30] }, properties: { category: "OPEN" } };
function setup(exported = feature, denied = false) {
  const seen: URL[] = [];
  const create = vi.fn(() => "blob:export");
  const revoke = vi.fn();
  vi.stubGlobal("URL", class extends URL {
    static override createObjectURL = create;
    static override revokeObjectURL = revoke;
  });
  const save = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
  const client = gateway({ baseUrl: "https://console.example", send: request => {
    const url = new URL(request.url);
    seen.push(url);
    if (denied) return Promise.resolve(Response.json({ status: 403 }, { status: 403 }));
    if (url.pathname.endsWith("/layers")) return Promise.resolve(Response.json({ ai_unavailable: true,
      layers: [{ layer: "cases", count: 1, updated_at: null }, { layer: "rasters", count: 2, updated_at: null }] }));
    return Promise.resolve(Response.json({ type: "FeatureCollection", features: [exported] },
      { headers: { "Content-Type": "application/geo+json" } }));
  } });
  const view = render(<QueryClientProvider client={cache}>
    <Layers client={client} locale={locale} incident={id} scope={{ actor: id, channel: "web" }} />
  </QueryClientProvider>);
  const person = userEvent.setup();
  const click = async (name: string) => person.click(await view.findByRole("button", { name }));
  async function submit() {
    await click(t("exportLayer"));
    const select = view.getByLabelText(t("exportLayerName"));
    expect(select.querySelector("option[value=rasters]")).toBeNull();
    await person.selectOptions(select, "cases");
    await click(t("continueAction"));
  }
  return { submit, view, click, person, save, revoke, seen };
}
test("CSV viewport and AI warning, selected export revoked after saving", async () => {
  const { click, person, view, seen, submit, save, revoke } = setup();
  await view.findByText(t("mapAiUnavailable"));
  await click(t("positionArea"));
  for (const [key, v] of [["west", "٣١"], ["south", "٣٠"], ["east", "٣١.٠١"], ["north", "٣٠.٠١"]] as const) {
    await person.type(view.getByLabelText(t(key)), v);
  }
  await click(t("continueAction"));
  expect(seen).toHaveLength(1);
  await submit();
  expect(seen[1]?.searchParams.get("bbox")).toBe("31,30,31.01,30.01");
  expect(save).toHaveBeenCalledTimes(1);
  expect(revoke).toHaveBeenCalledWith("blob:export");
});
test("unexpected properties block export", async () => {
  const more = { ...feature, properties: { category: "OPEN", extra: "private" } };
  const { submit, save, view } = setup(more);
  await submit();
  await view.findByRole("alert");
  expect(save).not.toHaveBeenCalled();
});
test("denied scope has no layer export", async () => {
  const { view } = setup(feature, true);
  await view.findByRole("alert");
  expect(view.queryByText(t("exportLayer"))).toBeNull();
});
