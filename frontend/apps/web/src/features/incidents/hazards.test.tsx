// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { gateway, type Profile } from "@rescuevision/api";
import { language } from "@rescuevision/i18n";
import { afterEach, expect, test, vi } from "vitest";
import { HazardPanel } from "./hazards";

const locale = language("ar");
const { t } = locale;
const incident = "01939a00-0000-7000-8000-0000000000f1";
const actor = "01939a00-0000-7000-8000-0000000000a1";
const viewer: Profile = { id: actor, email: "viewer@example.org", full_name: "Viewer", phone: null,
  role_code: "COMMANDER", agency: null, mfa_enabled: false, permissions: ["incident.view"] };
const geom = { type: "Point", coordinates: [31, 30] };
const hazard = { id: actor, geom, hazard_type: "FLOOD_WATER", severity: 4, origin: "AI_DETECTED",
  status: "SUSPECTED", observed_at: "2026-12-15T09:00:00Z", expires_at: null, location_error_m: null };
const asset = { id: "01939a00-0000-7000-8000-0000000000a2", asset_type: "POWER_LINE", geom: { type: "LineString", coordinates: [[31, 30], [31.1, 30.1]] },
  voltage_kv: 90, operator: "Company", power_state: "UNKNOWN", state_updated_at: null };
const page = (items: unknown[], next_cursor: string | null = null) => Response.json({ items, next_cursor });
const denied = () => Response.json({ code: "permission_denied", status: 403, message_key: "errors.permission_denied" },
  { status: 403, headers: { "content-type": "application/problem+json" } });

function setup(reply: (url: URL, request: Request) => Response, user = viewer, lang = locale, writable = true) {
  const hits: URL[] = [];
  const client = gateway({ baseUrl: "https://console.example", send: request => {
    const url = new URL(request.url);
    hits.push(url);
    return Promise.resolve(reply(url, request));
  } });
  const view = render(<QueryClientProvider client={new QueryClient()}>
    <HazardPanel writable={writable} user={user} scope={{ channel: "web", actor }} client={client} incident={incident} locale={lang} />
  </QueryClientProvider>);
  const actions = userEvent.setup();
  const open = () => actions.click(view.getByRole("button", { name: lang.t("hazardArea") }));
  return { view, actions, hits, open };
}
afterEach(() => { cleanup(); vi.unstubAllEnvs(); vi.restoreAllMocks(); });

test("paginated incident lists preserve uncertainty and only an explicit selection reads linked alerts", async () => {
  const { view, actions, hits, open } = setup(url => {
    if (url.pathname.endsWith("/infrastructure-assets")) return page([asset]);
    if (url.pathname.endsWith("/" + actor)) return Response.json({ ...hazard, alert_ids: [incident], media_ids: [] });
    return url.searchParams.has("cursor") ? page([]) : page([hazard], "one.two");
  });
  expect(hits).toHaveLength(0);
  await open();
  await view.findByText(t("powerUnknown"));
  expect(view.getByText(new RegExp(t("SUSPECTED"))).textContent).toContain(t("AI_DETECTED"));
  expect(hits).toHaveLength(2);
  expect(hits.every(url => url.searchParams.get("limit") === "25" && !url.searchParams.has("bbox"))).toBe(true);
  await actions.click(view.getByText(t("more")));
  expect(hits[2]?.searchParams.get("cursor")).toBe("one.two");
  await actions.click(view.getByText(t("FLOOD_WATER")));
  await view.findByText(incident);
  expect(hits).toHaveLength(4);
});

test("denied refresh removes the cached asset and power state", async () => {
  let allowed = true;
  const { view, open, actions } = setup(url => url.pathname.endsWith("/hazards") ? page([]) : allowed ? page([asset]) : denied());
  await open();
  await view.findByText(t("powerUnknown"));
  allowed = false;
  await actions.click(within(view.getByRole("region", { name: t("assets") })).getByText(t("refresh")));
  await view.findByText(t("errors.permission_denied"));
  expect(view.queryByText(t("powerUnknown"))).toBeNull();
  expect(view.queryByText(asset.operator)).toBeNull();
});

test("malformed geographic data fails the affected page and no permission prevents even opening the list", async () => {
  const { view, open } = setup(url => url.pathname.endsWith("/hazards") ?
    page([{ ...hazard, geom: { ...geom, coordinates: [181, 30] } }]) : page([]));
  await open();
  await view.findByText(t("errors.unknown"));
  expect(view.queryByText(t("FLOOD_WATER"))).toBeNull();
  view.unmount();
  const hidden = setup(denied, { ...viewer, permissions: [] });
  expect(hidden.view.queryByText(t("hazardArea"))).toBeNull();
  expect(hidden.hits).toHaveLength(0);
});

const analyst = { ...viewer, role_code: "ANALYST", permissions: ["incident.view", "hazard.report", "analysis.run", "case.verify"] };
const responder = { ...viewer, role_code: "FIELD_RESPONDER", permissions: ["incident.view", "hazard.report"] };
const photoId = "01939a00-0000-7000-8000-0000000000b1";
const intentId = "01939a00-0000-7000-8000-0000000000b2";

test.each(["ar", "en"])("a responder with hazard.report can submit a hazard with a photo and open hazard media in %s", async tag => {
  const origin = "https://storage.example";
  vi.stubEnv("VITE_STORAGE_ORIGIN", origin);
  vi.stubGlobal("fetch", vi.fn((input: RequestInfo | URL) => {
    const href = input instanceof URL ? input.href : typeof input === "string" ? input : input.url;
    if (href.includes("/quarantine/")) return Promise.resolve(new Response(null, { status: 200 }));
    const bytes = new Uint8Array([1, 2, 3]);
    return Promise.resolve(new Response(bytes, { status: 200, headers: { "content-type": "image/jpeg", "content-length": "3" } }));
  }));
  const createUrl = vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:hazard-photo");
  vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => undefined);
  const lang = language(tag);
  const writes: Request[] = [];
  const { view, actions, open } = setup((url, request) => {
    if (url.pathname === "/api/v1/media/upload-intents" && request.method === "POST") {
      writes.push(request);
      return Response.json({ intent_id: intentId, expires_at: "2099-01-01T00:00:00Z", part_size: null, put_urls: [`${origin}/bucket/quarantine/${intentId}?X-Amz-Signature=test`] }, { status: 201 });
    }
    if (url.pathname === `/api/v1/media/upload-intents/${intentId}/complete`) {
      return Response.json({ intent_id: intentId, status_url: `/api/v1/media/upload-intents/${intentId}` });
    }
    if (url.pathname === `/api/v1/media/upload-intents/${intentId}`) {
      return Response.json({ intent_id: intentId, expires_at: "2099-01-01T00:00:00Z", status: "ACCEPTED", result_id: photoId, reject_code: null });
    }
    if (url.pathname === `/api/v1/media/${photoId}/download-url`) {
      return Response.json({ url: `${origin}/bucket/incidents/${incident}/media/${photoId}?X-Amz-Signature=test`, expires_in: 30 });
    }
    if (url.pathname.endsWith("/hazards") && request.method === "POST") {
      writes.push(request);
      return Response.json({ hazard_id: actor }, { status: 201 });
    }
    if (url.pathname.endsWith("/" + actor)) return Response.json({ ...hazard, alert_ids: [], media_ids: [photoId] });
    return page(url.pathname.endsWith("/hazards") ? [hazard] : []);
  }, responder, lang);
  await open();
  const file = new File([new Uint8Array([1, 2, 3])], "flood.jpg", { type: "image/jpeg" });
  await actions.upload(view.getByLabelText(lang.t("sosPhotoPick")), file);
  await actions.click(await view.findByText(lang.t("helpPhotoAttach")));
  await actions.click(view.getByText(lang.t("hazardPoint")));
  await actions.selectOptions(view.getByRole("combobox", { name: lang.t("hazardKind") }), "FLOOD_WATER");
  await actions.selectOptions(view.getByRole("combobox", { name: lang.t("severity") }), "4");
  await actions.type(view.getByLabelText(lang.t("latitude")), "30");
  await actions.type(view.getByLabelText(lang.t("longitude")), "31");
  await actions.type(view.getByLabelText(lang.t("hazardAccuracy")), "5");
  await actions.click(view.getByText(lang.t("continueAction")));
  await view.findByText(lang.t("done"));
  expect(await writes[0]?.json()).toMatchObject({ incident_id: incident, purpose: "HAZARD_PHOTO", declared_mime: "image/jpeg" });
  expect(await writes[1]?.json()).toMatchObject({ hazard_type: "FLOOD_WATER", severity: 4, media_id: photoId });
  await actions.click(await view.findByText(lang.t("FLOOD_WATER")));
  await actions.click(await view.findByText(lang.t("intakePhoto").replace("{number}", (1).toLocaleString(lang.locale))));
  expect(await view.findByAltText(lang.t("intakePhotoAlt"))).toBeTruthy();
  expect(createUrl).toHaveBeenCalled();
  expect(view.queryByText(lang.t("hazardChange"))).toBeNull();
  view.unmount();
  const deniedView = setup(() => page([]), viewer, lang);
  await deniedView.open();
  expect(deniedView.view.queryByText(lang.t("hazardPoint"))).toBeNull();
});

test("an analyst submits an explicit point after checking coordinate and accuracy bounds", async () => {
  const writes: Request[] = [];
  const { view, actions, open } = setup((url, request) => {
    if (request.method === "GET") return page([]);
    expect(url.pathname).toBe("/api/v1/incidents/" + incident + "/hazards");
    writes.push(request);
    return Response.json({ hazard_id: actor }, { status: 201 });
  }, analyst);
  await open();
  await actions.click(view.getByText(t("hazardPoint")));
  await actions.selectOptions(view.getByRole("combobox", { name: t("hazardKind") }), "FLOOD_WATER");
  await actions.selectOptions(view.getByRole("combobox", { name: t("severity") }), "4");
  await actions.type(view.getByLabelText(t("latitude")), "٣٠");
  await actions.type(view.getByLabelText(t("longitude")), "٣١");
  await actions.type(view.getByLabelText(t("hazardWater")), "٢٠");
  const accuracy = view.getByLabelText(t("hazardAccuracy"));
  await actions.type(accuracy, "0");
  await actions.click(view.getByText(t("continueAction")));
  expect(writes).toHaveLength(0);
  await actions.clear(accuracy);
  await actions.type(accuracy, "0.01");
  await actions.click(view.getByText(t("continueAction")));
  await view.findByText(t("done"));
  expect(writes[0]?.headers.get("Idempotency-Key")).toBeTruthy();
  expect(await writes[0]?.json()).toEqual({ hazard_type: "FLOOD_WATER", severity: 4, geom, location_error_m: 0.01,
    attributes: { water_depth_cm: 20 } });
});

test("an AI suspicion remains unchanged until a person selects and confirms the transition", async () => {
  const writes: Request[] = [];
  const { view, actions, open } = setup((url, request) => {
    if (request.method === "POST") {
      writes.push(request);
      return Response.json({ hazard_id: actor });
    }
    if (url.pathname.endsWith("/" + actor)) return Response.json({ ...hazard, alert_ids: [], media_ids: [] });
    return page(url.pathname.endsWith("/hazards") ? [hazard] : []);
  }, analyst);
  await open();
  await actions.click(await view.findByText(t("FLOOD_WATER")));
  await actions.click(await view.findByText(t("hazardChange")));
  await actions.selectOptions(view.getByRole("combobox"), "CONFIRMED");
  expect(writes).toHaveLength(0);
  await actions.click(view.getByText(t("continueAction")));
  await view.findByText(t("done"));
  expect(writes[0]?.url).toContain("/hazards/" + actor + "/status");
  expect(await writes[0]?.json()).toEqual({ status: "CONFIRMED", note: null });
});

test("historical incidents hide report controls even with the analyst role", async () => {
  const { view, open } = setup(() => page([]), analyst, locale, false);
  await open();
  expect(view.queryByText(t("hazardPoint"))).toBeNull();
});

test.each([["en", "Proposed by AI"], ["ar", "مقترح من الذكاء الاصطناعي"]])("AI provenance stays a proposal in list and detail in %s", async (tag, proposal) => {
  const lang = language(tag);
  const { view, actions, open } = setup(url => {
    if (url.pathname.endsWith("/" + actor)) return Response.json({ ...hazard, alert_ids: [incident], media_ids: [] });
    return page(url.pathname.endsWith("/hazards") ? [hazard] : []);
  }, viewer, lang);
  await open();
  const label = lang.t("SUSPECTED") + " · " + proposal;
  await view.findByText(label);
  await actions.click(view.getByText(lang.t("FLOOD_WATER")));
  await view.findByText(incident);
  expect(view.getByText(label)).toBeTruthy();
});

function assetSetup(user = analyst, writable = true, mismatch = false) {
  const writes: Request[] = [];
  let current = asset;
  const view = setup((url, request) => {
    if (request.method === "GET") return page(url.pathname.endsWith("/hazards") ? [] : [current]);
    writes.push(request);
    if (mismatch) return Response.json({ ...asset, id: incident, power_state: "DE_ENERGIZED" });
    if (url.pathname.endsWith("/power-state")) current = { ...asset, power_state: "DE_ENERGIZED" };
    return Response.json(current);
  }, user, locale, writable);
  return { ...view, writes };
}

test("an analyst creates a point with unknown power and bounded voltage", async () => {
  const { view, actions, open, writes } = assetSetup();
  await open();
  await actions.click(await view.findByText(t("assetPoint")));
  await actions.selectOptions(view.getByRole("combobox"), "TRANSFORMER");
  await actions.type(view.getByLabelText(t("latitude")), "٣٠");
  await actions.type(view.getByLabelText(t("longitude")), "٣١");
  const voltage = view.getByLabelText(t("assetKv"));
  await actions.type(voltage, "1501");
  await actions.click(view.getByText(t("continueAction")));
  expect(writes).toHaveLength(0);
  await actions.clear(voltage);
  await actions.type(voltage, "١٥٠٠");
  await actions.click(view.getByText(t("continueAction")));
  await view.findByText(t("done"));
  expect(await writes[0]?.json()).toEqual({ asset_type: "TRANSFORMER", geom, power_state: "UNKNOWN", voltage_kv: 1500, operator: null });
});

test("editing only the operator never submits power, geometry or voltage", async () => {
  const { view, actions, open, writes } = assetSetup();
  await open();
  await actions.click(await view.findByText(t("manageAsset")));
  await actions.click(view.getByText(t("assetEdit")));
  await actions.clear(view.getByLabelText(t("assetOperator")));
  await actions.click(view.getByText(t("continueAction")));
  await view.findByText(t("done"));
  expect(writes[0]?.method).toBe("PATCH");
  expect(await writes[0]?.json()).toEqual({ operator: null });
});

test.each([false, true])("power needs confirmation and a matching receipt before refresh (mismatch %s)", async mismatch => {
  const { view, actions, open, writes } = assetSetup(analyst, true, mismatch);
  await open();
  await actions.click(await view.findByText(t("manageAsset")));
  await actions.click(view.getByText(t("assetSetPower")));
  await actions.selectOptions(view.getByRole("combobox"), "DE_ENERGIZED");
  expect(writes).toHaveLength(0);
  await actions.click(view.getByText(t("continueAction")));
  await view.findByText(t(mismatch ? "errors.unknown" : "DE_ENERGIZED"));
  if (mismatch) expect(view.getByText(t("powerUnknown"))).toBeTruthy();
  expect(writes[0]?.url).toContain("/infrastructure-assets/" + asset.id + "/power-state");
  expect(await writes[0]?.json()).toEqual({ power_state: "DE_ENERGIZED", note: null });
});

test("a viewer or a historical scope gets no asset commands", async () => {
  for (const { user, writable } of [{ user: viewer, writable: true }, { user: analyst, writable: false }]) {
    const { view, open } = assetSetup(user, writable);
    await open();
    await view.findByText(t("powerUnknown"));
    expect(view.queryByText(t("manageAsset"))).toBeNull();
    expect(view.queryByText(t("assetPoint"))).toBeNull();
    view.unmount();
  }
});

test("Arabic area selection sends one CSV bbox for each list and clearing starts unbounded reads", async () => {
  const { open, view, hits, actions } = setup(url => page(url.pathname.endsWith("/hazards") ? [hazard] : [asset]));
  await open();
  await view.findByText(asset.operator);
  await actions.click(view.getByText(t("hazardBounds")));
  for (const [key, value] of [["west", "٣١"], ["south", "٣٠"], ["east", "٣١.٠١"], ["north", "٣٠.٠١"]] as const) {
    await actions.type(view.getByLabelText(t(key)), value);
  }
  await actions.click(view.getByText(t("continueAction")));
  await view.findByText(t("removeBounds"));
  expect(hits).toHaveLength(4);
  for (const url of hits.slice(2)) expect(url.searchParams.getAll("bbox")).toEqual(["31,30,31.01,30.01"]);
  await actions.click(view.getByText(t("removeBounds")));
  expect(hits).toHaveLength(6);
  expect(hits.slice(4).every(url => !url.searchParams.has("bbox"))).toBe(true);
});
