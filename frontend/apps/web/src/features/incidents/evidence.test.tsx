// @vitest-environment jsdom
import { writeArrayBuffer } from "geotiff";
import { row as existing } from "./case-fixture";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { gateway } from "@rescuevision/api";
import { language } from "@rescuevision/i18n";
import { afterEach, expect, test, vi } from "vitest";
import EvidencePanel from "./evidence";

const incident = "01939a00-0000-7000-8000-0000000000f1";
const id = "01939a00-0000-7000-8000-0000000000a1";
const time = "2026-12-15T09:00:00Z";
const location = { lat: 30, lon: 31 };
const detection = { id: 23, image_id: incident, track_id: id, confidence: 0.91, location, location_error_m: 5,
  detected_at: time, visibility: "PARTIAL", posture: "SITTING", review_status: "PENDING" };
const detail = { ...detection, bbox_x: 3, bbox_y: 4, bbox_w: 10, bbox_h: 21, occlusion_ratio: 0.1,
  model_name: "Candidate", model_version: "v2", reviewed_at: null, reviewed_by: null, review_note: null };
const track = { id, first_seen_at: time, last_seen_at: time, last_position: location, last_position_error_m: 8,
  age_seconds: 360, is_outdated: true, movement_state: "STATIONARY", detection_count: 1, max_confidence: 0.91 };
const history = { ...track, detection_ids: [23], path: [location], nearby_request_ids: [incident] };
const cache = new QueryClient();
const page = (items: unknown[]) => Response.json({ items, next_cursor: null });
afterEach(() => { cleanup(); cache.clear(); vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); });
function setup(locale = language("ar"), reply?: (url: URL) => Response | undefined, writable = false, review?: string) {
  const seen: Request[] = [];
  const client = gateway({ baseUrl: "https://console.example", send: request => {
    seen.push(request);
    const url = new URL(request.url);
    return Promise.resolve(reply?.(url) ?? (url.pathname.endsWith("/tracks") ? page([track]) :
      url.pathname.endsWith(id) ? Response.json(history) : url.pathname.endsWith("/23") ? Response.json(detail) : page([detection])));
  } });
  const view = render(<QueryClientProvider client={cache}>
    <EvidencePanel review={review} writable={writable} client={client} locale={locale} incident={incident} scope={{ actor: id, channel: "web" }} />
  </QueryClientProvider>);
  const person = userEvent.setup();
  return { view, seen, t: locale.t, click: async (name: string) => person.click(await view.findByRole("button", { name })) };
}
test.each(["ar", "en"] as const)("CS-03 allows case.verify holders to review a detection and hides it for read-only users (%s)", async locale => {
  const readonly = setup(language(locale));
  await readonly.click("23");
  await readonly.view.findByText("3, 4, 10, 21");
  expect(readonly.view.getByText(new RegExp(readonly.t("AI_DETECTED")))).toBeTruthy();
  expect(readonly.view.getByText(/Candidate/)).toBeTruthy();
  expect(readonly.view.queryByText(readonly.t("detectionReview"))).toBeNull();
  expect(readonly.seen.map(r => r.method)).toEqual(["GET", "GET"]);
  readonly.view.unmount();

  let reviewed = false;
  const { click, view, t, seen } = setup(language(locale), url => {
    if (url.pathname.endsWith("/23/review")) {
      reviewed = true;
      return Response.json({ ...detail, review_status: "CONFIRMED", review_note: "Visible person" });
    }
    if (url.pathname.endsWith("/23")) {
      return Response.json(reviewed ? { ...detail, review_status: "CONFIRMED", review_note: "Visible person" } : detail);
    }
    return undefined;
  }, true);
  await click("23");
  await click(t("detectionReview"));
  await userEvent.selectOptions(view.getByLabelText(t("detectionDecision")), "CONFIRMED");
  await userEvent.type(view.getByLabelText(t("detectionNote")), "Visible person");
  await click(t("continueAction"));
  await view.findByText("Visible person");
  const post = seen.find(request => request.method === "POST");
  expect(post?.url).toContain("/detections/23/review");
  expect(await post?.json()).toEqual({ decision: "CONFIRMED", note: "Visible person" });
});
test("outdated track suppresses stationarity and reads only the chosen detection", async () => {
  const { click, view, t, seen } = setup();
  await click(t("tracks"));
  await click(id);
  await view.findByText(incident);
  expect(view.getByText(new RegExp(t("caseOld")))).toBeTruthy();
  expect(view.queryByText(new RegExp(t("STATIONARY")))).toBeNull();
  expect(seen).toHaveLength(3);
  await click("23");
  await view.findByText(/Candidate/);
  expect(seen).toHaveLength(4);
});
test("unsafe numeric IDs never reach selection", async () => {
  const { view, seen } = setup(language("en"), () => page([{ ...detection, id: Number.MAX_SAFE_INTEGER + 1 }]));
  await view.findByRole("alert");
  expect(seen).toHaveLength(1);
});
test("denied detail contains no model evidence", async () => {
  const { view, click } = setup(language("en"), url => url.pathname.endsWith("/23") ? new Response(null, { status: 403 }) : undefined);
  await click("23");
  await view.findByRole("alert");
  expect(view.queryByText(/Candidate/)).toBeNull();
});

test.each(["allowed", "allowed Arabic", "wrong image", "wrong path", "overrun"])("original evidence authorization and bounded box: %s", async mode => {
  const origin = "https://objects.example";
  vi.stubEnv("VITE_STORAGE_ORIGIN", origin);
  const read = vi.fn().mockResolvedValue(new Response("data", { headers: { "Content-Length": "4", "Content-Type": "image/jpeg" } }));
  vi.stubGlobal("fetch", read);
  const revoke = vi.fn();
  vi.stubGlobal("URL", class extends URL {
    static override createObjectURL = () => "blob:preview";
    static override revokeObjectURL = revoke;
  });
  const stamp = new Date().toISOString().replace(/[-:]/g, "").slice(0, 15) + "Z";
  const signed = origin + "/bucket/incidents/" + (mode === "wrong path" ? id : incident) + "/captures/" + id +
    "/raw/" + incident + "?X-Amz-Date=" + stamp + "&X-Amz-Expires=60&X-Amz-Signature=test";
  const { click, t, view } = setup(language(mode === "allowed Arabic" ? "ar" : "en"), url => url.searchParams.get("include_download_url") === "true" ?
    Response.json({ id: mode === "wrong image" ? id : incident, session_id: id, media_kind: "PHOTO", frame_index: null,
      width_px: mode === "overrun" ? 8 : 320, height_px: 240, spectral_band: "RGB", captured_at: time, camera_position: null,
      altitude_agl_m: null, gps_accuracy_m: null, gimbal_pitch: null, gimbal_yaw: null, gimbal_roll: null, gsd_cm: null,
      excluded: false, excluded_reason: null, download_url: signed }) : undefined);
  await click("23");
  expect(read).not.toHaveBeenCalled();
  await click(t("detectionOriginal"));
  if (mode === "allowed" || mode === "allowed Arabic") {
    const overlay = await view.findByRole("img", { name: t("detectionOverlay") });
    expect(overlay.querySelector("rect")?.getAttribute("width")).toBe("10");
    expect(read).toHaveBeenCalledWith(expect.any(URL), expect.objectContaining({ credentials: "omit" }));
    await click(t("detectionZoom"));
    expect(view.getByRole("img", { name: t("detectionCrop") }).getAttribute("viewBox")).toBe("3 4 10 21");
    await click(t("detectionFull"));
    expect(overlay.getAttribute("viewBox")).toBe("0 0 320 240");
    expect(read).toHaveBeenCalledTimes(1);
    await click("23");
    expect(revoke).toHaveBeenCalledWith("blob:preview");
  } else {
    await view.findByRole("alert");
    expect(read).not.toHaveBeenCalled();
  }
  expect(JSON.stringify(cache.getQueryCache().getAll().map(q => q.state.data))).not.toContain("X-Amz");
});

test.each(["drawn", "unsupported"])("a TIFF original is %s without losing the saved file", async mode => {
  const origin = "https://objects.example";
  vi.stubEnv("VITE_STORAGE_ORIGIN", origin);
  const bytes = mode === "drawn" ? writeArrayBuffer(new Uint8Array(40 * 30 * 3), { width: 40, height: 30, SamplesPerPixel: 3,
    BitsPerSample: [8, 8, 8], PhotometricInterpretation: 2 }) : new ArrayBuffer(8);
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(bytes, { headers: {
    "Content-Length": String(bytes.byteLength), "Content-Type": "image/tiff" } })));
  vi.stubGlobal("ImageData", vi.fn());
  vi.stubGlobal("URL", class extends URL {
    static override createObjectURL = () => "blob:preview";
    static override revokeObjectURL = () => undefined;
  });
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(vi.fn().mockReturnValue({ putImageData: vi.fn() }));
  vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation(done => { done(new Blob(["png"])); });
  // jsdom has no Blob.arrayBuffer.
  Object.defineProperty(window.Blob.prototype, "arrayBuffer", { configurable: true, value: () => Promise.resolve(bytes) });
  const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
  const stamp = new Date().toISOString().replace(/[-:]/g, "").slice(0, 15) + "Z";
  const { click, t, view } = setup(language("ar"), url => url.searchParams.get("include_download_url") === "true" ?
    Response.json({ id: incident, session_id: id, media_kind: "PHOTO", frame_index: null, width_px: 40, height_px: 30,
      spectral_band: "RGB", captured_at: time, camera_position: null, altitude_agl_m: null, gps_accuracy_m: null,
      gimbal_pitch: null, gimbal_yaw: null, gimbal_roll: null, gsd_cm: null, excluded: false, excluded_reason: null,
      download_url: origin + "/bucket/incidents/" + incident + "/captures/" + id + "/raw/" + incident +
        "?X-Amz-Date=" + stamp + "&X-Amz-Expires=60&X-Amz-Signature=test" }) : undefined);
  await click("23");
  await click(t("detectionOriginal"));
  await view.findByRole("button", { name: t("detectionDownload") });
  if (mode === "drawn") {
    const overlay = view.getByRole("img", { name: t("detectionOverlay") });
    expect(overlay.getAttribute("viewBox")).toBe("0 0 40 30");
    expect(warn).not.toHaveBeenCalled();
  } else {
    expect(view.getByText(t("originalPreview"))).toBeTruthy();
    expect(view.queryByRole("img")).toBeNull();
  }
});

const recent = { ...history, age_seconds: 4, is_outdated: false };
test.each([
  [recent, false], [history, true], [{ ...recent, path: [], detection_ids: [] }, true],
] as const)("only fresh eligible writable tracks allow comparison %j %s", async (data, write) => {
  const { click, t, view } = setup(language("en"), url => url.pathname.endsWith(id) ? Response.json(data) : undefined, write);
  await click(t("tracks"));
  await click(id);
  await view.findByText(incident);
  expect(view.queryByText(t("trackCheck"))).toBeNull();
});
test("a linked case prevents conversion", async () => {
  const { click, t, view } = setup(language("en"), url => url.pathname.endsWith(id) ? Response.json(recent) :
    url.pathname.endsWith("/cases") ? page([existing]) : undefined, true);
  await click(t("tracks"));
  await click(id);
  await click(t("trackCheck"));
  await view.findByText(t("trackLinked"));
  expect(view.queryByText(t("trackConfirm"))).toBeNull();
});
test("duplicate override needs another human decision after a fresh comparison", async () => {
  let tries = 0;
  const { click, t, view, seen } = setup(language("ar"), url => {
    if (url.pathname.endsWith(id)) return Response.json(recent);
    if (url.pathname.endsWith("/cases")) return page([{ ...existing, track_id: null }]);
    if (url.pathname.endsWith("/convert-to-case")) return ++tries === 1 ?
      Response.json({ code: "case_track_conflict", message_key: "errors.case_track_conflict", status: 409 },
        { status: 409, headers: { "content-type": "application/problem+json" } }) :
      Response.json({ case_id: id, event_id: null }, { status: 201 });
    return undefined;
  }, true);
  await click(t("tracks"));
  await click(id);
  await click(t("trackCheck"));
  await click(t("trackConfirm"));
  await userEvent.type(await view.findByLabelText(t("casePeople")), "٣");
  await click(t("continueAction"));
  await view.findByText(t("trackConflict"));
  expect(tries).toBe(1);
  expect(seen.filter(req => req.url.includes("/cases?"))).toHaveLength(2);
  await click(t("trackOverride"));
  await click(t("continueAction"));
  await view.findByText(new RegExp(t("VERIFIED")));
  expect(await Promise.all(seen.filter(req => req.method === "POST").map(req => req.json()))).toEqual([
    { people_count: 3, force_create: false }, { people_count: 3, force_create: true },
  ]);
});
test("stale track at confirmation blocks the write", async () => {
  let reads = 0;
  const { click, t, view, seen } = setup(language("en"), url => url.pathname.endsWith(id) ?
    Response.json(++reads === 1 ? recent : history) : url.pathname.endsWith("/cases") ? page([]) : undefined, true);
  await click(t("tracks"));
  await click(id);
  await click(t("trackCheck"));
  await click(t("trackConfirm"));
  await userEvent.type(await view.findByLabelText(t("casePeople")), "1");
  await click(t("continueAction"));
  await view.findByText(new RegExp(t("caseOld")));
  expect(seen.every(request => request.method === "GET")).toBe(true);
});

test.each(["en", "ar"])("a flagged track rechecks detail and suppresses stale stationarity (%s)", async code => {
  const { view, seen, t } = setup(language(code), undefined, false, id);
  await view.findByText(new RegExp(t("caseOld")));
  expect(view.queryByText(new RegExp(t("STATIONARY")))).toBeNull();
  expect(seen.some(request => request.url.endsWith("/tracks/" + id))).toBe(true);
  expect(seen.every(request => request.method === "GET")).toBe(true);
});

test.each(["en", "ar"])("detection map falls back to evidence and closes on denial (%s)", async code => {
  let denied = false;
  const { click, view, t, seen } = setup(language(code), url =>
    denied && url.pathname.endsWith("/23") ? new Response(null, { status: 403 }) : undefined);
  await click("23");
  await click(t("showDetection"));
  await view.findByText(t("detectionMapMissing"));
  expect(view.getByText(t("caseAccuracy").replace("{distance}", "5"))).toBeTruthy();
  expect(seen).toHaveLength(2);
  denied = true;
  await cache.invalidateQueries();
  await view.findByRole("alert");
  expect(view.queryByText(t("detectionMapMissing"))).toBeNull();
  expect(view.queryByText(t("showDetection"))).toBeNull();
});
