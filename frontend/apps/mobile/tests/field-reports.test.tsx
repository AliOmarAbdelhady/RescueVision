import { cleanup, fireEvent, render } from "@testing-library/react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { gateway, outbox, type Outbox, type Profile } from "@rescuevision/api";
import { sqlite } from "@rescuevision/api/src/test-sqlite";
import { language } from "@rescuevision/i18n";
import { SosPanel } from "../src/features/sos/panel";
import { useQueue } from "../src/features/sos/queue";

let mockBox: Outbox;
let local: ReturnType<typeof sqlite>;
const mockPick = jest.fn();
jest.mock("../src/features/services", () => ({
  deviceQueue: () => Promise.resolve(mockBox),
  photoService: () => ({ api: { useStatus: () => ({ isSuccess: false, isFetching: false }) }, pick: mockPick }),
}));
const cache = new QueryClient();
const locale = language("ar");
const { t } = locale;
const actor = "01939a00-0000-7000-8000-000000000004";
const incident = "01939a00-0000-7000-8000-0000000000f1";
const profile: Profile = { id: actor, email: "r@example.org", full_name: "Responder", phone: null, role_code: "FIELD_RESPONDER",
  agency: null, mfa_enabled: false, permissions: ["incident.view", "hazard.report", "assessment.propose"] };
const active = { id: incident, name: "الجيزة", code: "INC", disaster_type: "FLOOD", status: "ACTIVE", severity: 2,
  lead_agency_id: incident, started_at: "2026-12-14T09:21:07Z", closed_at: null,
  is_historical: false, capabilities: { operations: true, manage_roster: false, upload: false, analyze: false }, access_expires_at: null, participation_status: "ACTIVE" };
afterEach(async () => { await cleanup(); cache.clear(); local.raw.close(); });

async function setup(participation = "ACTIVE", copy = locale) {
  local = sqlite();
  let n = 0;
  mockBox = outbox(local.db, { now: Date.now, random: () => "key-" + String(++n) });
  await mockBox.migrate();
  const posts: { url: string; body: string; key: string | null }[] = [];
  const client = gateway({ baseUrl: "https://api.example", send: async request => {
    if (request.method === "POST") {
      const body = await request.text();
      posts.push({ url: new URL(request.url).pathname, body, key: request.headers.get("Idempotency-Key") });
      if (request.url.endsWith("/hazards")) return Response.json({ hazard_id: actor }, { status: 201 });
      if (request.url.endsWith("/observations")) return Response.json({ observation_id: 7 }, { status: 201 });
      if (request.url.endsWith("/assessments/propose")) return Response.json({ assessment_id: actor }, { status: 201 });
      return Response.json({ case_id: actor }, { status: 201 });
    }
    return Response.json({ items: [{ ...active, participation_status: participation }], next_cursor: null });
  } });
  function Screen({ user }: { user: Profile }) {
    const queue = useQueue(client, actor, false);
    return <QueryClientProvider client={cache}><SosPanel client={client} queue={queue}
      saving={jest.fn()} locale={copy} user={user} /></QueryClientProvider>;
  }
  const view = await render(<Screen user={profile} />);
  await fireEvent.press(await view.findByText(active.name));
  return { view, posts, revoke: () => view.rerender(<Screen user={{ ...profile, permissions: ["incident.view"] }} />) };
}

test("saved Arabic report is sent only by selection after reopening, then hidden on permission loss", async () => {
  const { view, posts, revoke } = await setup();
  await fireEvent.press(view.getByText(t("fieldReports")));
  await fireEvent.press(await view.findByText(t("fieldSaveReport")));
  await view.findByText(t("invalidField"));
  await fireEvent.changeText(view.getByLabelText(t("latitude")), "٣٠٫٥");
  await fireEvent.changeText(view.getByLabelText(t("longitude")), "٣١");
  await fireEvent.changeText(view.getByLabelText(t("sosAccuracy")), "١٢");
  await fireEvent.changeText(view.getByLabelText(t("casePeople")), "٣");
  await fireEvent.changeText(view.getByLabelText(t("fieldReportNote")), "قرب الجسر");
  await fireEvent.press(view.getByText(t("fieldSaveReport")));
  await view.findByText(t("sosQueued"));
  await fireEvent.press(view.getByText(t("fieldReports")));
  await mockBox.enqueue(actor, "case.report", incident, { people_count: 8, location: { lat: 32, lon: 33 }, location_error_m: 4 });
  await fireEvent.press(view.getByText(t("fieldReports")));
  await fireEvent.press(await view.findByText(t("fieldOlder")));
  expect(posts).toEqual([]);
  expect(view.getByText("قرب الجسر")).toBeTruthy();
  const format = (value: number) => value.toLocaleString(locale.locale, { useGrouping: false });
  expect(view.getByText(t("caseCount").replace("{count}", format(3)))).toBeTruthy();
  expect(view.getByText(t("zonePoint").replace("{lat}", format(30.5)).replace("{lon}", format(31)))).toBeTruthy();
  expect(view.getByText(t("caseAccuracy").replace("{distance}", format(12)))).toBeTruthy();
  await fireEvent.press(view.getByText(t("fieldSendReport")));
  await view.findByText(t("fieldReceipt").replace("{id}", actor));
  expect(posts.map(item => JSON.parse(item.body) as unknown)).toEqual([{ people_count: 3, location: { lat: 30.5, lon: 31 },
    location_error_m: 12, note: "قرب الجسر" }]);
  await revoke();
  expect(view.queryByText(t("fieldReports"))).toBeNull();
  expect(view.queryByText(t("fieldSaveReport"))).toBeNull();
});

test("a withdrawn incident cannot open a field report", async () => {
  const { view, posts } = await setup("WITHDRAWN");
  expect(view.queryByText(t("fieldReports"))).toBeNull();
  expect(posts).toEqual([]);
});

test.each(["en", "ar"])("mobile responder submits hazard, road observation and damage proposal, hidden on revoke (%s)", async code => {
  const copy = language(code);
  const buildingId = "01939a00-0000-7000-8000-0000000000b9";
  const { view, posts, revoke } = await setup("ACTIVE", copy);

  // Hazard report
  await fireEvent.press(view.getByText(copy.t("hazardPoint")));
  await fireEvent.changeText(view.getByLabelText(copy.t("latitude")), "30");
  await fireEvent.changeText(view.getByLabelText(copy.t("longitude")), "31");
  await fireEvent.changeText(view.getByLabelText(copy.t("hazardAccuracy")), "5");
  await fireEvent.changeText(view.getByLabelText(copy.t("hazardWater")), "25");
  await fireEvent.press(view.getByText(copy.t("continueAction")));
  await view.findByText(copy.t("fieldReceipt").replace("{id}", actor));
  expect(posts[0]?.url).toBe(`/api/v1/incidents/${incident}/hazards`);
  expect(posts[0]?.key).toBeTruthy();
  expect(JSON.parse(posts[0]?.body ?? "{}")).toMatchObject({
    hazard_type: "FLOOD_WATER", severity: 3, geom: { type: "Point", coordinates: [31, 30] },
    location_error_m: 5, attributes: { water_depth_cm: 25 },
  });

  // Road observation
  await fireEvent.press(view.getByText(copy.t("roadReport")));
  await fireEvent.changeText(view.getByLabelText(copy.t("roadSegmentId")), "91");
  await fireEvent.press(view.getByText(copy.t("BLOCKED")));
  await fireEvent.press(view.getByText(copy.t("continueAction")));
  await view.findByText(copy.t("roadRecorded"));
  expect(posts[1]?.url).toBe(`/api/v1/incidents/${incident}/roads/91/observations`);
  expect(JSON.parse(posts[1]?.body ?? "{}")).toEqual({ condition: "BLOCKED", water_depth_cm: null });

  // Damage grade proposal
  await fireEvent.press(view.getByText(copy.t("gradePropose")));
  await fireEvent.changeText(view.getByLabelText(copy.t("buildingId")), buildingId);
  await fireEvent.press(view.getByText(copy.t("DESTROYED")));
  await fireEvent.changeText(view.getByLabelText(copy.t("gradeReason")), "Collapsed wall");
  await fireEvent.press(view.getByText(copy.t("continueAction")));
  await view.findByText(copy.t("gradeProposed"));
  expect(posts[2]?.url).toBe(`/api/v1/incidents/${incident}/buildings/${buildingId}/assessments/propose`);
  expect(JSON.parse(posts[2]?.body ?? "{}")).toEqual({ damage_grade: "DESTROYED", reason: "Collapsed wall" });

  await revoke();
  expect(view.queryByText(copy.t("hazardPoint"))).toBeNull();
  expect(view.queryByText(copy.t("roadReport"))).toBeNull();
  expect(view.queryByText(copy.t("gradePropose"))).toBeNull();
});
