// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { gateway } from "@rescuevision/api";
import { language } from "@rescuevision/i18n";
import { afterEach, expect, test, vi } from "vitest";
import { Rasters } from "./rasters";
import * as files from "./download";

const incident = "01939a00-0000-7000-8000-0000000000f1";
const id = "01939a00-0000-7000-8000-0000000000a1";
const locale = language("ar");
const { t } = locale;
const cache = new QueryClient();
afterEach(() => { cleanup(); cache.clear(); vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

async function select(mode: "foreign" | "expired" | "fresh") {
  const origin = "https://objects.example";
  vi.stubEnv("VITE_STORAGE_ORIGIN", origin);
  const save = vi.spyOn(files, "download").mockImplementation(() => undefined);
  const read = vi.fn().mockResolvedValue(new Response("data", { headers: { "Content-Length": "4" } }));
  vi.stubGlobal("fetch", read);
  const seen: URL[] = [];
  const client = gateway({ baseUrl: "https://console.example", send: request => {
    const url = new URL(request.url);
    seen.push(url);
    const stamp = new Date(Date.now() - (mode === "expired" ? 90000 : 0)).toISOString().replace(/[-:]/g, "").slice(0, 15) + "Z";
    const signed = origin + "/bucket/incidents/" + (mode === "foreign" ? id : incident) + "/media/" + id +
      "?X-Amz-Date=" + stamp + "&X-Amz-Expires=60&X-Amz-Signature=test" + String(seen.length);
    return Promise.resolve(Response.json(url.searchParams.has("cursor") ? { next_cursor: null, items: [{
      id, session_id: incident, product_type: "DSM", resolution_m: 1, created_at: "2026-12-15T09:00:00Z", download_url: signed,
      bounds: { type: "Polygon", coordinates: [[[30, 31], [31, 31], [31, 32], [30, 31]]] },
    }] } : { items: [], next_cursor: "next.page" }));
  } });
  const view = render(<QueryClientProvider client={cache}>
    <Rasters client={client} locale={locale} incident={incident} scope={{ actor: id, channel: "web" }} />
  </QueryClientProvider>);
  const person = userEvent.setup();
  const click = async (name: string) => person.click(await view.findByRole("button", { name }));
  await click(t("more"));
  await click(id);
  expect(JSON.stringify(cache.getQueryCache().getAll().map(q => q.state.data))).not.toContain("X-Amz");
  await click(t("rasterDownload"));
  return { read, view, seen, save };
}
test.each(["foreign", "expired"] as const)("never fetch a %s signed object", async mode => {
  const { view, read, save } = await select(mode);
  await view.findByRole("alert");
  expect(read).not.toHaveBeenCalled();
  expect(save).not.toHaveBeenCalled();
});
test("re-read only the selected page, then use the fresh signature without cookies", async () => {
  const { seen, read, save } = await select("fresh");
  expect(seen.map(url => url.searchParams.get("cursor"))).toEqual([null, "next.page", "next.page"]);
  expect(read).toHaveBeenCalledWith(expect.any(URL), expect.objectContaining({ credentials: "omit", cache: "no-store" }));
  expect(String(read.mock.calls[0]?.[0])).toContain("Signature=test3");
  expect(save).toHaveBeenCalledWith(expect.any(Blob), id + ".tif");
});

test.each(["ar", "en"])("mask provenance is explicit, optional and removed on denial (%s)", async code => {
  const copy = language(code);
  const source = { run_id: id, source_raster_id: incident, task: "DAMAGE_CLASSIFICATION",
    model_name: "Survey", model_version: "v2", model_digest: "b".repeat(64) };
  let state = "missing";
  const client = gateway({ baseUrl: "https://console.example", send: () => Promise.resolve(state === "denied" ?
    new Response(null, { status: 403 }) : Response.json({ items: [{
      id, session_id: incident, product_type: "DAMAGE_MASK", resolution_m: null, created_at: "2026-12-15T09:00:00Z",
      bounds: { type: "Polygon", coordinates: [[[30, 31], [31, 31], [31, 32], [30, 31]]] },
      provenance: state === "missing" ? null : source,
    }], next_cursor: null })) });
  const view = render(<QueryClientProvider client={cache}>
    <Rasters client={client} locale={copy} incident={incident} scope={{ actor: id, channel: "web" }} />
  </QueryClientProvider>);
  await userEvent.click(await view.findByRole("button", { name: id }));
  await view.findByText(copy.t("maskMissing"));
  state = "known";
  await cache.invalidateQueries();
  await view.findByText(source.model_digest);
  expect(view.getByText(copy.t("DAMAGE_CLASSIFICATION"))).toBeTruthy();
  state = "denied";
  await cache.invalidateQueries();
  await view.findByRole("alert");
  expect(view.queryByText(source.model_digest)).toBeNull();
});
