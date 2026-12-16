// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { gateway } from "@rescuevision/api";
import { language } from "@rescuevision/i18n";
import { afterEach, expect, test } from "vitest";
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
afterEach(() => { cleanup(); cache.clear(); });
function setup(locale = language("ar"), reply?: (url: URL) => Response | undefined) {
  const seen: Request[] = [];
  const client = gateway({ baseUrl: "https://console.example", send: request => {
    seen.push(request);
    const url = new URL(request.url);
    return Promise.resolve(reply?.(url) ?? (url.pathname.endsWith("/tracks") ? page([track]) :
      url.pathname.endsWith(id) ? Response.json(history) : url.pathname.endsWith("/23") ? Response.json(detail) : page([detection])));
  } });
  const view = render(<QueryClientProvider client={cache}>
    <EvidencePanel client={client} locale={locale} incident={incident} scope={{ actor: id, channel: "web" }} />
  </QueryClientProvider>);
  const person = userEvent.setup();
  return { view, seen, t: locale.t, click: async (name: string) => person.click(await view.findByRole("button", { name })) };
}
test.each(["ar", "en"] as const)("proposal and OD-07 refusal stay separate without a review write (%s)", async locale => {
  const { click, view, t, seen } = setup(language(locale));
  await click("23");
  await view.findByText(t("errors.detection_review_owner_required"));
  expect(view.getByText(new RegExp(t("AI_DETECTED")))).toBeTruthy();
  expect(view.getByText("3, 4, 10, 21")).toBeTruthy();
  expect(view.getByText(/Candidate/)).toBeTruthy();
  expect(seen.map(r => r.method)).toEqual(["GET", "GET"]);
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
