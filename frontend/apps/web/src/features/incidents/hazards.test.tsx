// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { gateway, type Profile } from "@rescuevision/api";
import { language } from "@rescuevision/i18n";
import { afterEach, expect, test } from "vitest";
import { HazardPanel } from "./hazards";

const locale = language("ar");
const { t } = locale;
const incident = "01939a00-0000-7000-8000-0000000000f1";
const actor = "01939a00-0000-7000-8000-0000000000a1";
const viewer: Profile = { id: actor, email: "viewer@example.org", full_name: "Viewer", phone: null,
  role_code: "COMMANDER", agency: null, permissions: ["incident.view"] };
const geom = { type: "Point", coordinates: [31, 30] };
const hazard = { id: actor, geom, hazard_type: "FLOOD_WATER", severity: 4, origin: "AI_DETECTED",
  status: "SUSPECTED", observed_at: "2026-12-15T09:00:00Z", expires_at: null, location_error_m: null };
const asset = { id: incident, asset_type: "POWER_LINE", geom: { type: "LineString", coordinates: [[31, 30], [31.1, 30.1]] },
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
afterEach(cleanup);

test("paginated incident lists preserve uncertainty and only an explicit selection reads linked alerts", async () => {
  const { view, actions, hits, open } = setup(url => {
    if (url.pathname.endsWith("/infrastructure-assets")) return page([asset]);
    if (url.pathname.endsWith("/" + actor)) return Response.json({ ...hazard, alert_ids: [incident] });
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
test.each(["ar", "en"])("OD-01 and OD-12 remain explicit without a photo submission path in %s", async tag => {
  const lang = language(tag);
  const responder = setup(() => page([]), { ...viewer, role_code: "FIELD_RESPONDER", permissions: ["incident.view", "hazard.report"] }, lang);
  await responder.open();
  expect(responder.view.getByText(lang.t("errors.hazard_engine_owner_required"))).toBeTruthy();
  expect(responder.view.queryByText(lang.t("hazardPoint"))).toBeNull();
  responder.view.unmount();
  const permitted = setup(() => page([]), analyst, lang);
  await permitted.open();
  expect(permitted.view.getByText(lang.t("errors.hazard_media_owner_required"))).toBeTruthy();
  expect(permitted.view.getByText(lang.t("hazardPoint"))).toBeTruthy();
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
    if (url.pathname.endsWith("/" + actor)) return Response.json({ ...hazard, alert_ids: [] });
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
    if (url.pathname.endsWith("/" + actor)) return Response.json({ ...hazard, alert_ids: [incident] });
    return page(url.pathname.endsWith("/hazards") ? [hazard] : []);
  }, viewer, lang);
  await open();
  const label = lang.t("SUSPECTED") + " · " + proposal;
  await view.findByText(label);
  await actions.click(view.getByText(lang.t("FLOOD_WATER")));
  await view.findByText(incident);
  expect(view.getByText(label)).toBeTruthy();
});
