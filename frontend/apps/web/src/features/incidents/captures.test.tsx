// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { gateway, type Profile, type components } from "@rescuevision/api";
import { language } from "@rescuevision/i18n";
import { afterEach, expect, test, vi } from "vitest";
import Inventory from "./captures";

const incident = "01939a00-0000-7000-8000-0000000000f1";
const id = "01939a00-0000-7000-8000-0000000000a1";
const image = "01939a00-0000-7000-8000-0000000000a2";
const viewer: Profile = { id, email: "v@example.org", full_name: "Viewer", phone: null, role_code: "ANALYST",
  agency: null, mfa_enabled: false, permissions: ["incident.view", "imagery.upload"] };
const session = { id, incident_id: incident, provider: "صور", phase: "POST_EVENT", source_type: "DRONE",
  created_at: "2026-12-14T09:21:07Z", status: "UPLOADING", mission_id: null, captured_from: null, captured_to: null };
const summary = { ...session, valid: 1, own_duplicates: 2, missing_gps: 1, excluded: 0, raster_count: 0 };
const photo: components["schemas"]["CaptureImage"] = { id: image, session_id: id, media_kind: "PHOTO", frame_index: null, width_px: 320, height_px: 240,
  spectral_band: "RGB", captured_at: null, camera_position: null, altitude_agl_m: null, gps_accuracy_m: null,
  gimbal_pitch: null, gimbal_yaw: null, gimbal_roll: null, gsd_cm: null, excluded: false, excluded_reason: null };
const page = (items: unknown[]) => Response.json({ items, next_cursor: null });
const cache = new QueryClient();
afterEach(() => { cleanup(); cache.clear(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); });
function setup(reply: (url: URL, req: Request) => Response | undefined, writable = true, locale = language("ar"), user = viewer) {
  const seen: Request[] = [];
  const client = gateway({ baseUrl: "https://console.example", send: req => {
    const url = new URL(req.url);
    seen.push(req);
    return Promise.resolve(reply(url, req) ?? (url.pathname.endsWith("/images") ? page([photo]) :
      url.pathname.endsWith(id) ? Response.json(summary) : url.pathname.endsWith(image) ? Response.json(photo) : page([session])));
  } });
  const view = render(<QueryClientProvider client={cache}>
    <Inventory client={client} scope={{ actor: id, channel: "web" }} incident={incident} user={user} locale={locale} writable={writable} />
  </QueryClientProvider>);
  const person = userEvent.setup();
  // A record shows its ID as text; its button is named after what the record is.
  const click = async (name: string) => {
    if (![id, image, incident].includes(name)) { await person.click(await view.findByRole("button", { name })); return; }
    const row = (await view.findAllByText(name))[0]?.parentElement;
    if (!row) throw new Error("no record " + name);
    await person.click(within(row).getAllByRole("button")[0] ?? row);
  };
  return { view, seen, person, t: locale.t, click };
}
test.each(["ar", "en"] as const)("read one image without a download, hide OD-25 actions when read-only, clear on GPS filter (%s)", async lang => {
  const { view, seen, t, click } = setup(() => undefined, false, language(lang));
  await click(id);
  await view.findByText(t("captureDuplicates") + " · " + (2).toLocaleString(lang));
  await view.findByText(image);
  expect(seen).toHaveLength(3);
  expect(view.queryByText(t("captureAdd"))).toBeNull();
  await click(image);
  await view.findByText((320).toLocaleString(lang) + " × " + (240).toLocaleString(lang));
  expect(view.queryByText(t("imageSetLocation"))).toBeNull();
  expect(view.queryByText(t("imageExclude"))).toBeNull();
  expect(seen.at(-1)?.url).toContain("include_download_url=false");
  await click(t("captureMissing"));
  await view.findByText(image);
  expect(seen.at(-1)?.url).toContain("needs_geolocation=true");
  expect(view.queryByText((320).toLocaleString(lang) + " × " + (240).toLocaleString(lang))).toBeNull();
});
test.each(["ar", "en"] as const)("IMG-08 and IMG-09 let imagery.upload holders fill missing position and exclude an image (%s)", async lang => {
  let current = photo;
  const { view, seen, person, t, click } = setup((url, req) => {
    if (req.method === "PATCH" && url.pathname.endsWith("/location")) {
      current = { ...current, camera_position: { lat: 30, lon: 31, altitude: 120 }, gps_accuracy_m: 3.5, altitude_agl_m: 50 };
      return Response.json(current);
    }
    if (req.method === "DELETE" && url.pathname.endsWith(image)) {
      current = { ...current, excluded: true, excluded_reason: "BLURRY" };
      return Response.json(current);
    }
    if (url.pathname.endsWith(image)) return Response.json(current);
    return undefined;
  }, true, language(lang));
  await click(id);
  await click(image);
  await click(t("imageSetLocation"));
  await person.type(view.getByLabelText(t("latitude")), "30");
  await person.type(view.getByLabelText(t("longitude")), "31");
  await person.type(view.getByLabelText(t("imageAltitude")), "120");
  await person.type(view.getByLabelText(t("imageGpsAccuracy")), "3.5");
  await person.type(view.getByLabelText(t("imageAltitudeAgl")), "50");
  await click(t("continueAction"));
  await view.findByText(t("zonePoint").replace("{lat}", (30).toLocaleString(lang)).replace("{lon}", (31).toLocaleString(lang)));
  const patch = seen.find(req => req.method === "PATCH");
  expect(await patch?.json()).toEqual({ camera_position: { lat: 30, lon: 31, altitude: 120 }, gps_accuracy_m: 3.5, altitude_agl_m: 50 });
  await click(t("imageExclude"));
  await click(t("continueAction"));
  await view.findByText(t("imageBlurry"));
  expect(view.queryByText("BLURRY")).toBeNull();
  expect(seen.find(req => req.method === "DELETE")?.url).toContain("/images/" + image);
});
test.each([{ session_id: incident }, { download_url: "https://objects.example/private" }])("reject foreign or signed detail %j", async wrong => {
  const { click, view, t } = setup(url => url.pathname.endsWith(image) ? Response.json({ ...photo, ...wrong }) : undefined);
  await click(id);
  await click(image);
  await view.findByRole("alert");
  expect(view.queryByText(t("imageSetLocation"))).toBeNull();
  expect(JSON.stringify(cache.getQueryCache().getAll().map(q => q.state.data))).not.toContain("objects.example");
});
test("authorization loss clears open metadata", async () => {
  let denied = false;
  const { view, click, person, t } = setup(() => denied ? Response.json({ status: 403, code: "permission_denied",
    message_key: "errors.permission_denied" }, { status: 403 }) : undefined);
  await click(id);
  await view.findByText(session.provider);
  denied = true;
  const refresh = view.getAllByRole("button", { name: t("refresh") }).at(-1);
  if (!refresh) throw new Error("No refresh");
  await person.click(refresh);
  await view.findByRole("alert");
  expect(view.queryByText(session.provider)).toBeNull();
});
test("empty inventory validates the capture interval and posts only entered metadata", async () => {
  const { click, view, t, seen, person } = setup((_, req) => req.method === "GET" ? page([]) : Response.json(session, { status: 201 }));
  await view.findByText(t("noRecords"));
  await click(t("captureAdd"));
  await person.selectOptions(view.getByLabelText(t("captureSource")), "DRONE");
  await person.selectOptions(view.getByLabelText(t("capturePhase")), "POST_EVENT");
  await person.type(view.getByLabelText(t("captureFrom")), session.created_at);
  await person.type(view.getByLabelText(t("captureTo")), "2026-12-01T03:00:00Z");
  await click(t("continueAction"));
  expect(seen).toHaveLength(1);
  await person.clear(view.getByLabelText(t("captureTo")));
  await click(t("continueAction"));
  await view.findByText(new RegExp(id));
  expect(await seen[1]?.json()).toEqual({ source_type: "DRONE", phase: "POST_EVENT", captured_from: session.created_at });
});

test("frame zero requires video, then only status acceptance exposes the image ID", async () => {
  const origin = "https://objects.example";
  vi.stubEnv("VITE_STORAGE_ORIGIN", origin);
  const put = vi.fn().mockResolvedValue(new Response(null));
  vi.stubGlobal("fetch", put);
  const expires_at = "2099-01-01T00:00:00Z";
  const result = "01939a00-0000-7000-8000-000000000033";
  let accepted = false;
  const { click, view, t, seen, person } = setup(url => {
    if (url.pathname.endsWith("/upload-intents")) return Response.json({ intent_id: image, expires_at, part_size: null,
      put_urls: [origin + "/bucket/quarantine/" + image + "?X-Amz-Signature=test"] }, { status: 201 });
    if (url.pathname.endsWith("/complete")) return Response.json({ intent_id: image, status_url: "/status" }, { status: 202 });
    if (url.pathname.endsWith("/upload-intents/" + image)) return Response.json({ intent_id: image, expires_at,
      status: accepted ? "ACCEPTED" : "VERIFYING", result_id: accepted ? result : null, reject_code: null });
    return undefined;
  });
  await click(id);
  await person.upload(await view.findByLabelText(t("captureFile")), new File(["image"], "capture.png", { type: "image/png" }));
  await click(t("captureUpload"));
  await person.selectOptions(view.getByLabelText(t("captureKind")), "PHOTO");
  await person.selectOptions(view.getByLabelText(t("captureBand")), "THERMAL");
  await person.type(view.getByLabelText(t("captureFrame")), "٠");
  await click(t("continueAction"));
  expect(put).not.toHaveBeenCalled();
  await person.selectOptions(view.getByLabelText(t("captureKind")), "VIDEO_FRAME");
  await click(t("continueAction"));
  await view.findByText(t("uploadChecking"));
  expect(view.queryByText(result)).toBeNull();
  expect(put).toHaveBeenCalledTimes(1);
  expect(await seen.find(req => req.method === "POST")?.json()).toMatchObject({ frame_index: 0, media_kind: "VIDEO_FRAME" });
  accepted = true;
  const area = view.getByRole("region", { name: t("captureUpload") });
  await person.click(within(area).getByRole("button", { name: t("refresh") }));
  await view.findByText(result);
});
test.each(["en", "ar"] as const)("an interrupted capture keeps one upload and one key until it resumes (%s)", async lang => {
  const origin = "https://objects.example";
  vi.stubEnv("VITE_STORAGE_ORIGIN", origin);
  const put = vi.fn().mockRejectedValueOnce(new TypeError("offline")).mockResolvedValue(new Response(null));
  vi.stubGlobal("fetch", put);
  const expires_at = "2099-01-01T00:00:00Z";
  let received = false;
  const { click, view, t, seen, person } = setup(url => {
    if (url.pathname.endsWith("/upload-intents")) return Response.json({ intent_id: image, expires_at, part_size: null,
      put_urls: [origin + "/bucket/quarantine/" + image + "?X-Amz-Signature=test"] }, { status: 201 });
    if (url.pathname.endsWith("/complete")) {
      received = true;
      return Response.json({ intent_id: image, status_url: "/status" }, { status: 202 });
    }
    if (url.pathname.endsWith("/upload-intents/" + image)) return Response.json({ intent_id: image, expires_at,
      status: received ? "REJECTED" : "PENDING", result_id: null, reject_code: received ? "duplicate" : null });
    return undefined;
  }, true, language(lang));
  await click(id);
  await person.upload(await view.findByLabelText(t("captureFile")), new File(["image"], "capture.png", { type: "image/png" }));
  await click(t("captureUpload"));
  await person.selectOptions(view.getByLabelText(t("captureKind")), "PHOTO");
  await person.selectOptions(view.getByLabelText(t("captureBand")), "RGB");
  await click(t("continueAction"));
  await view.findByText(t("uploadPending"));
  expect(seen.some(req => req.url.endsWith("/complete"))).toBe(false);
  await person.click(within(view.getByRole("region", { name: t("captureUpload") })).getByRole("button", { name: t("retry") }));
  // The server found the same image already in this session. The screen shows its reason instead of success.
  await view.findByText(t("rejectDuplicate"));
  expect(view.queryByText(t("uploadAccepted"))).toBeNull();
  const created = seen.filter(req => req.method === "POST" && req.url.endsWith("/upload-intents"));
  expect(new Set(created.map(req => req.headers.get("Idempotency-Key"))).size).toBe(1);
  expect(put).toHaveBeenCalledTimes(2);
});
test("closed scope never offers upload despite an open session", async () => {
  vi.stubEnv("VITE_STORAGE_ORIGIN", "https://objects.example");
  const { view, click, t } = setup(() => undefined, false);
  await click(id);
  await view.findByText(session.provider);
  expect(view.queryByLabelText(t("captureFile"))).toBeNull();
});

test("an analyst can register an accepted matching GeoTIFF with a digest and valid rectangle", async () => {
  const origin = "https://objects.example";
  vi.stubEnv("VITE_STORAGE_ORIGIN", origin);
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null)));
  const sha = "a".repeat(64);
  const expires_at = "2099-01-01T00:00:00Z";
  const { view, click, person, t, seen } = setup(url => {
    const path = url.pathname;
    if (path.endsWith("/import-upload-intents")) return Response.json({ intent_id: image, expires_at, part_size: null,
      put_urls: [origin + "/bucket/quarantine/" + image + "?X-Amz-Signature=test"] }, { status: 201 });
    if (path.endsWith("/complete")) return Response.json({ intent_id: image, status_url: "/status" }, { status: 202 });
    if (path.endsWith("/import-upload-intents/" + image)) return Response.json({ intent_id: image, expires_at,
      status: "ACCEPTED", result_id: incident, reject_code: null });
    if (path.endsWith("/rasters/register")) return Response.json({ job_id: incident, status_url: "/job" }, { status: 202 });
    if (path.endsWith("/jobs/" + incident)) return Response.json({ id: incident, incident_id: incident, session_id: id,
      job_type: "REGISTER_RASTER", status: "SUCCEEDED", progress_pct: 100, queued_at: session.created_at,
      started_at: null, finished_at: session.created_at, retried_from_job_id: null, error_code: null, inference_run_ids: [], skipped_low_resolution: 0 });
    return undefined;
  }, true, language("ar"), { ...viewer, permissions: ["incident.view", "analysis.run"] });
  await click(id);
  await person.upload(await view.findByLabelText(t("rasterFile")), new File(["map"], "map.tif", { type: "image/tiff" }));
  expect(view.queryByLabelText(t("captureFile"))).toBeNull();
  await click(t("rasterSend"));
  await person.selectOptions(view.getByLabelText(t("rasterType")), "MESH_3D_TILES");
  await person.type(view.getByLabelText(t("rasterDigest")), sha);
  await click(t("continueAction"));
  expect(seen.filter(r => r.method === "POST")).toHaveLength(0);
  await person.selectOptions(view.getByLabelText(t("rasterType")), "DSM");
  await click(t("continueAction"));
  await click(t("rasterRegister"));
  for (const [key, v] of [["west", "٣١"], ["south", "٣٠"], ["east", "٣١.٠١"], ["north", "٣٠.٠١"]] as const) {
    await person.type(view.getByLabelText(t(key)), v);
  }
  await click(t("continueAction"));
  await view.findByText(new RegExp(t("jobSucceeded")));
  const writes = seen.filter(r => r.method === "POST");
  expect(new Set(writes.map(r => r.headers.get("Idempotency-Key"))).size).toBe(3);
  expect(await writes[0]?.json()).toMatchObject({ purpose: "RASTER_PRODUCT", client_sha256: sha });
  expect(await writes[2]?.json()).toEqual({ product_type: "DSM", intent_id: image, expected_sha256: sha,
    bounds: { type: "Polygon", coordinates: [[[31, 30], [31.01, 30], [31.01, 30.01], [31, 30.01], [31, 30]]] } });
});

const job = { id: image, incident_id: incident, session_id: id, job_type: "ANALYZE", status: "FAILED", progress_pct: 0,
  queued_at: session.created_at, started_at: null, finished_at: null, retried_from_job_id: null, error_code: "ai_unavailable",
  inference_run_ids: [], skipped_low_resolution: 0 };
const analyst = { ...viewer, permissions: ["incident.view", "analysis.run"] };
test("submission uses one task, follows a failed job and explicitly retries without reviewing the result", async () => {
  const { view, click, seen, person, t } = setup((url, req) => {
    if (req.method === "POST") return Response.json({ job_id: url.pathname.endsWith("retry") ? incident : image,
      status_url: "/job" }, { status: 202 });
    if (url.pathname.endsWith("/jobs/" + image)) return Response.json(job);
    if (url.pathname.endsWith("/jobs/" + incident)) return Response.json({ ...job, id: incident,
      status: "SUCCEEDED", progress_pct: 100, error_code: null, retried_from_job_id: image, skipped_low_resolution: 3 });
    return undefined;
  }, true, language("ar"), analyst);
  await click(id);
  await click(t("analysisSubmit"));
  await person.selectOptions(view.getByLabelText(t("modelTask")), "PERSON_DETECTION");
  await click(t("continueAction"));
  await view.findByText(t("failureModel"));
  await click(t("jobRetry"));
  await click(t("continueAction"));
  await view.findByText(t("analysisReview"));
  const posts = seen.filter(r => r.method === "POST");
  expect(posts).toHaveLength(2);
  expect(await posts[0]?.json()).toEqual({ job_type: "ANALYZE", session_id: id, tasks: ["PERSON_DETECTION"] });
  expect(posts[1]?.url).toContain("/jobs/" + image + "/retry");
  expect(posts[1]?.headers.get("Idempotency-Key")).not.toBe(posts[0]?.headers.get("Idempotency-Key"));
});
test("disabled embeddings return the catalogued problem without job success", async () => {
  const { view, click, person, t } = setup((_, req) => req.method === "POST" ?
    Response.json({ status: 409, code: "task_disabled", message_key: "errors.task_disabled" },
      { status: 409, headers: { "content-type": "application/problem+json" } }) : undefined, true, language("en"), analyst);
  await click(id);
  await click(t("analysisSubmit"));
  await person.selectOptions(view.getByLabelText(t("modelTask")), "IMAGE_EMBEDDING");
  await click(t("continueAction"));
  await view.findByText(t("errors.task_disabled"));
  expect(view.queryByText(t("jobQueued"))).toBeNull();
});
test("a read-only job list opens one detail without a retry control", async () => {
  const { view, click, seen, t } = setup(url => url.pathname.endsWith("/jobs") ? page([job]) :
    url.pathname.endsWith("/jobs/" + image) ? Response.json(job) : undefined, false);
  await click(t("analysisJobs"));
  await click(image);
  await view.findByText(t("failureModel"));
  expect(view.queryByText(t("jobRetry"))).toBeNull();
  expect(seen.filter(r => r.url.includes("/jobs"))).toHaveLength(2);
});

const reference = "01939a00-0000-7000-8000-0000000000f2";
const match = { incident_id: reference, similarity: 0.84 };
test.each(["allowed", "denied", "not historical"])("RP-12 opens only the selected reference (%s)", async mode => {
  const { view, click, seen, t } = setup(url => {
    if (url.pathname.endsWith("/similar-incidents")) return Response.json([match]);
    if (url.pathname.endsWith(reference)) return mode === "denied" ? new Response(null, { status: 403 }) :
      Response.json({ id: reference, name: "Past flood", code: "INC", disaster_type: "FLOOD", status: "CLOSED",
        severity: 2, lead_agency_id: id, started_at: session.created_at, closed_at: session.created_at,
        is_historical: mode === "allowed", capabilities: { operations: true, manage_roster: false, upload: false, analyze: false }, access_expires_at: null, participation_status: null, agencies: [], next_cursor: null });
    return undefined;
  });
  await click(id);
  await click(image);
  expect(seen.every(req => req.method === "GET")).toBe(true);
  await click(t("similarFind"));
  await view.findByText(t("similarHelp"));
  expect(seen.at(-1)?.url.endsWith("/similar-incidents")).toBe(true);
  expect(await seen.at(-1)?.json()).toEqual({ image_id: image, limit: 5 });
  await click(reference);
  if (mode === "allowed") await view.findByText(/Past flood/);
  else {
    await view.findByRole("alert");
    expect(view.queryByText(/Past flood/)).toBeNull();
  }
  expect(seen.filter(req => req.method !== "GET")).toHaveLength(1);
  await click(t("similarClose"));
  expect(view.queryByText(reference)).toBeNull();
});
test.each([["task_disabled", 409], ["embedding_missing", 404]] as const)("server refusal %s never starts analysis", async (code, status) => {
  const { view, t, seen, click } = setup(url => url.pathname.endsWith("/similar-incidents") ?
    Response.json({ code, status, message_key: "errors." + code }, { status, headers: { "content-type": "application/problem+json" } }) : undefined);
  await click(id);
  await click(image);
  await click(t("similarFind"));
  await view.findByText(t(code === "task_disabled" ? "errors.task_disabled" : "errors.embedding_missing"));
  expect(seen.filter(req => req.method === "POST")).toHaveLength(1);
});
test.each([[match, match], [{ ...match, similarity: 2 }], [{ ...match, incident_id: incident }]].map(rows => ({ rows })))(
  "malformed similarity results cannot be selected %#", async ({ rows }) => {
    const { view, t, click } = setup(url => url.pathname.endsWith("/similar-incidents") ? Response.json(rows) : undefined);
    await click(id);
    await click(image);
    await click(t("similarFind"));
    await view.findByRole("alert");
    expect(view.queryByText(reference)).toBeNull();
  });

test.each(["en", "ar"])("one explicit crop job then a separate historical lookup (%s)", async code => {
  const { view, click, seen, person, t } = setup((url, req) => {
    if (url.pathname.endsWith(id)) return Response.json({ ...summary, raster_count: 1 });
    if (url.pathname.endsWith("/similar-incidents")) return Response.json([]);
    if (req.method === "POST") return Response.json({ job_id: image, status_url: "/job" }, { status: 202 });
    if (url.pathname.endsWith("/jobs/" + image)) return Response.json({ ...job, job_type: "EMBED",
      status: "SUCCEEDED", error_code: null, progress_pct: 100 });
    return undefined;
  }, true, language(code), analyst);
  await click(id);
  await click(t("similarPrepare"));
  await person.type(view.getByLabelText(t("caseBuildingId")), reference);
  await click(t("continueAction"));
  await view.findByText(t("similarBuilding"));
  const posts = () => seen.filter(r => r.method === "POST");
  expect(posts()).toHaveLength(1);
  expect(await posts()[0]?.json()).toEqual({ job_type: "EMBED", session_id: id, building_id: reference, tasks: ["IMAGE_EMBEDDING"] });
  await click(t("similarBuilding"));
  await view.findAllByText(t("noRecords"));
  expect(await posts()[1]?.json()).toEqual({ building_id: reference, limit: 5 });
});
