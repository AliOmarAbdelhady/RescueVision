// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { gateway } from "@rescuevision/api";
import { language } from "@rescuevision/i18n";
import { afterEach, expect, test, vi } from "vitest";
import BuildingPanel from "./buildings";

const incident = "01939a00-0000-7000-8000-0000000000f1";
const id = "01939a00-0000-7000-8000-0000000000a1";
const ring = [[30, 31], [30.001, 31], [30, 31.001], [30, 31]];
const building = { id, incident_id: incident, address: "Chosen address", source: "OSM", created_at: "2026-12-15T09:00:00Z",
  footprint: { type: "Polygon", coordinates: [ring] }, area_m2: 150, occupancy: "RESIDENTIAL", construction: "WOOD",
  floors: 2, height_m: null, est_occupants: 0, assessment_id: id, damage_grade: "MAJOR", review_status: "PENDING" };
const cache = new QueryClient();
afterEach(() => { cleanup(); cache.clear(); vi.unstubAllEnvs(); vi.unstubAllGlobals(); });
function setup(locale = language("ar"), reply?: (url: URL) => Response | undefined, writable = false, reviewer = false, proposer = false) {
  const seen: Request[] = [];
  const client = gateway({ baseUrl: "https://console.example", send: request => {
    seen.push(request);
    const url = new URL(request.url);
    return Promise.resolve(reply?.(url) ?? (request.method === "POST" ? Response.json(building) : url.pathname.endsWith("/damage-summary") ?
      Response.json([{ damage_grade: "MAJOR", count: 2, confirmed: 1, pending: 1 }]) :
      url.pathname.endsWith(id) ? Response.json(building) : Response.json({ items: [building], next_cursor: null })));
  } });
  const view = render(<QueryClientProvider client={cache}>
    <BuildingPanel reviewer={reviewer} proposer={proposer} writable={writable} client={client} locale={locale} incident={incident} scope={{ actor: id, channel: "web" }} />
  </QueryClientProvider>);
  const person = userEvent.setup();
  return { view, seen, t: locale.t, click: async (name: string) => person.click(await view.findByRole("button", {
    // A building row is named by the short end of its identifier.
    name: name === id ? locale.t("buildingName").replace("{ref}", id.slice(-6).toUpperCase()) : name,
  })) };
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

const photo = { image_id: incident, session_id: id, phase: "PRE_EVENT", captured_at: null };
const assessment = { id, building_id: id, method: "AI_POST_ONLY", damage_grade: "MAJOR", review_status: "PENDING",
  review_note: null, reviewed_by: null, reviewed_at: null, inference_run_id: incident, assessed_by: null,
  is_current: false, created_at: building.created_at };
test.each(["allowed", "denied", "wrong building"])("selected evidence isolates history and image gaps: %s", async mode => {
  const { click, view, t, seen } = setup(language("en"), url => {
    if (url.pathname.endsWith("/imagery")) return Response.json([photo]);
    if (url.pathname.endsWith("/assessments")) return mode === "denied" ? new Response(null, { status: 403 }) :
      Response.json({ items: [{ ...assessment, building_id: mode === "allowed" ? id : incident }], next_cursor: null });
    return undefined;
  });
  await click(id);
  await click(t("buildingEvidence"));
  await view.findByText(t("buildingPhaseGap"));
  if (mode === "allowed") await view.findByText(t("AI_POST_ONLY"));
  else {
    await view.findByRole("alert");
    expect(view.queryByText(t("AI_POST_ONLY"))).toBeNull();
  }
  expect(seen).toHaveLength(5);
});

test("wrong capture session prevents original storage read", async () => {
  vi.stubEnv("VITE_STORAGE_ORIGIN", "https://objects.example");
  const read = vi.fn();
  vi.stubGlobal("fetch", read);
  const { click, view, t } = setup(language("ar"), url => {
    if (url.pathname.endsWith("/imagery")) return Response.json([photo]);
    if (url.pathname.endsWith("/assessments")) return Response.json({ items: [], next_cursor: null });
    if (url.pathname.endsWith("/images/" + incident)) return Response.json({ id: incident, session_id: incident,
      media_kind: "PHOTO", frame_index: null, width_px: 320, height_px: 240, spectral_band: "RGB", captured_at: null,
      camera_position: null, altitude_agl_m: null, gps_accuracy_m: null, gimbal_pitch: null, gimbal_yaw: null, gimbal_roll: null,
      gsd_cm: null, excluded: false, excluded_reason: null, download_url: "https://objects.example/bucket/incidents/" +
        incident + "/captures/" + incident + "/raw/" + incident + "?X-Amz-Date=" +
        new Date().toISOString().replace(/[-:]/g, "").slice(0, 15) + "Z&X-Amz-Expires=60&X-Amz-Signature=test" });
    return undefined;
  });
  await click(id);
  await click(t("buildingEvidence"));
  await click(t("detectionOriginal"));
  await view.findByRole("alert");
  expect(read).not.toHaveBeenCalled();
});

test("an observer cannot edit or add a building", async () => {
  const { view, t, click } = setup();
  await click(id);
  await view.findByText(building.address);
  expect(view.queryByText(t("buildingAdd"))).toBeNull();
  expect(view.queryByText(t("buildingEdit"))).toBeNull();
});
test("Arabic bounds produce a closed footprint and invalid floors block creation", async () => {
  const { click, view, seen, t } = setup(language("ar"), undefined, true);
  const person = userEvent.setup();
  await click(t("buildingAdd"));
  for (const [key, value] of [["west", "٣٠"], ["south", "٣١"], ["east", "٣٠.٠٠١"], ["north", "٣١.٠٠١"]] as const) {
    await person.type(view.getByLabelText(t(key)), value);
  }
  const field = view.getByLabelText(t("buildingFloors"));
  await person.type(field, "٢٠١");
  await click(t("continueAction"));
  await view.findByText(t("invalidField"));
  expect(seen.every(r => r.method === "GET")).toBe(true);
  await person.clear(field);
  await person.type(field, "٢");
  await person.selectOptions(view.getByLabelText(t("buildingMaterial")), "REINFORCED_CONCRETE");
  await click(t("continueAction"));
  expect(await seen.find(r => r.method === "POST")?.json()).toEqual({ floors: 2, construction: "REINFORCED_CONCRETE",
    footprint: { type: "Polygon", coordinates: [[[30, 31], [30.001, 31], [30.001, 31.001], [30, 31.001], [30, 31]]] } });
});
test("only entered building attributes are patched", async () => {
  const { click, view, seen, t } = setup(language("en"), undefined, true);
  await click(id);
  await click(t("buildingEdit"));
  await click(t("continueAction"));
  await view.findByText(t("caseUnchanged"));
  await userEvent.type(view.getByLabelText(t("buildingOccupants")), "0");
  await click(t("continueAction"));
  expect(await seen.find(r => r.method === "PATCH")?.json()).toEqual({ est_occupants: 0 });
});

test.each(["ar", "en"] as const)("BLD-09 allows assessment.propose holders to propose a grade and hides it without the permission (%s)", async code => {
  const denied = setup(language(code), url => url.pathname.endsWith("/imagery") ? Response.json([]) :
    url.pathname.endsWith("/assessments") ? Response.json({ items: [assessment], next_cursor: null }) : undefined);
  await denied.click(id);
  await denied.click(denied.t("buildingEvidence"));
  await denied.view.findByText(denied.t("AI_POST_ONLY"));
  expect(denied.view.queryByText(denied.t("gradePropose"))).toBeNull();
  expect(denied.view.queryByText(denied.t("gradeConfirm"))).toBeNull();
  expect(denied.seen.every(request => request.method === "GET")).toBe(true);
  denied.view.unmount();

  const { view, seen, click, t } = setup(language(code), url => {
    if (url.pathname.endsWith("/imagery")) return Response.json([]);
    if (url.pathname.endsWith("/assessments")) return Response.json({ items: [assessment], next_cursor: null });
    if (url.pathname.endsWith("/assessments/propose")) return Response.json({ assessment_id: id }, { status: 201 });
    return undefined;
  }, false, false, true);
  await click(id);
  await click(t("buildingEvidence"));
  await click(t("gradePropose"));
  await userEvent.selectOptions(view.getByLabelText(t("damageGrade")), "DESTROYED");
  await userEvent.type(view.getByLabelText(t("gradeReason")), "Collapsed roof");
  await click(t("continueAction"));
  await view.findByText(t("gradeProposed"));
  const post = seen.find(request => request.method === "POST");
  expect(post?.headers.get("Idempotency-Key")).toBeTruthy();
  expect(await post?.json()).toEqual({ damage_grade: "DESTROYED", reason: "Collapsed roof" });
});

test.each([["CONFIRMED", "gradeConfirm"], ["CORRECTED", "gradeCorrect"], ["REJECTED", "gradeReject"]] as const)(
  "A6 separate manual review for %s", async (decision, action) => {
    let saved = false;
    const result = { ...assessment, is_current: decision !== "REJECTED", review_status: decision,
      damage_grade: decision === "CORRECTED" ? "MINOR" : "MAJOR" };
    const { view, seen, click, t } = setup(language("ar"), url => {
      if (url.pathname.endsWith("/imagery")) return Response.json([]);
      if (url.pathname.endsWith("/assessments")) return Response.json({ items: [saved ? result : assessment], next_cursor: null });
      if (url.pathname.endsWith("/review")) {
        saved = true;
        return Response.json({ assessment: result, estimate: null });
      }
      return undefined;
    }, false, true);
    await click(id);
    await click(t("buildingEvidence"));
    await click(t(action));
    await click(t(action) + " · " + t("MAJOR"));
    if (decision === "CORRECTED") await userEvent.selectOptions(view.getByLabelText(t("damageGrade")), "MINOR");
    if (decision !== "CONFIRMED") {
      await click(t("continueAction"));
      await view.findByText(t("invalidField"));
      expect(saved).toBe(false);
      await userEvent.type(view.getByLabelText(t("gradeReason")), "Field evidence");
    }
    await click(t("continueAction"));
    await view.findByText(t(decision) + " · " + t(decision === "CORRECTED" ? "MINOR" : "MAJOR"));
    expect(await seen.find(request => request.method === "POST")?.json()).toEqual({ decision,
      ...(decision === "CONFIRMED" ? {} : { reason: "Field evidence" }),
      ...(decision === "CORRECTED" ? { damage_grade: "MINOR" } : {}),
    });
  });

const price = { id, name: "Coastal rates", region: "North", currency: "EGP", valid_from: "2026-12-01", source: "Survey" };
const estimate = { id, building_id: id, assessment_id: id, cost_profile_id: id, floor_area_m2: "300.00",
  repair_ratio_low: "0.300", repair_ratio_high: "0.500", cost_low: "900.00", cost_high: "3000.00", currency: "EGP",
  computed_at: building.created_at, assumptions: { defaulted: true, floors: 2, low_rate: 10, high_rate: 20,
    source: price.source, date: price.valid_from } };
test.each(["saved", "unavailable", "denied", "pending", "malformed"])("estimate history and separate computation: %s", async mode => {
  let posted = false;
  const { click, view, seen, t } = setup(language("ar"), url => {
    if (url.pathname.endsWith("/cost-profiles")) return Response.json({ items: [price], next_cursor: null });
    if (url.pathname.endsWith("/cost-profiles/" + id)) return Response.json({ ...price, unit_rates: [], repair_ratios: [] });
    if (url.pathname.endsWith("/cost-estimates")) {
      if (mode === "denied") return new Response(null, { status: 403 });
      if (mode === "malformed") return Response.json({ items: [{ ...estimate, assumptions: {} }], next_cursor: null });
      if (url.search) return Response.json({ items: posted ? [estimate] : [], next_cursor: null });
      if (mode === "unavailable") return Response.json({ status: 409, code: "estimate_unavailable", message_key: "errors.estimate_unavailable" },
        { status: 409, headers: { "content-type": "application/problem+json" } });
      posted = true;
      return Response.json(estimate);
    }
    if (url.pathname.endsWith(id)) return Response.json({ ...building, floors: null, review_status: mode === "pending" ? "PENDING" : "CORRECTED" });
    return undefined;
  }, false, true);
  await click(id);
  await click(t("estimateHistory"));
  if (mode === "denied" || mode === "malformed" || mode === "pending") {
    if (mode === "pending") await view.findByText(t("noRecords"));
    else await view.findByRole("alert");
    expect(view.queryByText(t("estimatePrepare"))).toBeNull();
    expect(seen.every(req => req.method === "GET")).toBe(true);
    return;
  }
  await click(t("estimatePrepare"));
  await click(price.name);
  await click(t("estimateCompute"));
  await userEvent.type(view.getByLabelText(t("estimateDefault")), "٢");
  await click(t("continueAction"));
  if (mode === "saved") {
    const amount = new Intl.NumberFormat("ar", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    await view.findByText(amount.format(900) + " – " + amount.format(3000) + " EGP");
    const date = new Date("2026-12-01").toLocaleDateString("ar", { timeZone: "UTC" });
    expect(view.getByText("Survey · " + date + " · " + id)).toBeTruthy();
    expect(view.getByText(t("OSM"))).toBeTruthy();
    expect(view.queryByText("OSM")).toBeNull();
  } else await view.findByText(t("errors.estimate_unavailable"));
  expect(view.getByText(t("CORRECTED"))).toBeTruthy();
  expect(await seen.find(req => req.method === "POST")?.json()).toEqual({ cost_profile_id: id, default_floors: 2 });
});
