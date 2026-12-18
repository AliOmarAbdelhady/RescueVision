import { cleanup, fireEvent, render } from "@testing-library/react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { gateway, outbox, type Outbox, type Profile } from "@rescuevision/api";
import { sqlite } from "@rescuevision/api/src/test-sqlite";
import { language } from "@rescuevision/i18n";
import { SosPanel } from "../src/features/sos/panel";
import { useQueue } from "../src/features/sos/queue";

let mockBox: Outbox;
let local: ReturnType<typeof sqlite>;
jest.mock("../src/features/services", () => ({ deviceQueue: () => Promise.resolve(mockBox) }));
const cache = new QueryClient();
const locale = language("ar");
const { t } = locale;
const actor = "01939a00-0000-7000-8000-000000000004";
const incident = "01939a00-0000-7000-8000-0000000000f1";
const profile: Profile = { id: actor, email: "r@example.org", full_name: "Responder", phone: null, role_code: "FIELD_RESPONDER",
  agency: null, mfa_enabled: false, permissions: ["incident.view", "hazard.report"] };
const active = { id: incident, name: "الجيزة", code: "INC", disaster_type: "FLOOD", status: "ACTIVE", severity: 2,
  lead_agency_id: incident, started_at: "2026-12-14T09:21:07Z", closed_at: null,
  is_historical: false, capabilities: { operations: true, manage_roster: false, upload: false, analyze: false }, access_expires_at: null, participation_status: "ACTIVE" };
afterEach(async () => { await cleanup(); cache.clear(); local.raw.close(); });

async function setup(participation = "ACTIVE", copy = locale) {
  local = sqlite();
  let n = 0;
  mockBox = outbox(local.db, { now: Date.now, random: () => "key-" + String(++n) });
  await mockBox.migrate();
  const posts: string[] = [];
  const client = gateway({ baseUrl: "https://api.example", send: async request => {
    if (request.method === "POST") {
      posts.push(await request.text());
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
  await fireEvent.press(view.getByText(t("fieldSendReport")));
  await view.findByText(t("fieldReceipt").replace("{id}", actor));
  expect(posts.map(raw => JSON.parse(raw) as unknown)).toEqual([{ people_count: 3, location: { lat: 30.5, lon: 31 },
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

test.each(["en", "ar"])("other field reports explain refusals without writes or queue entries (%s)", async code => {
  const copy = language(code);
  const { view, posts, revoke } = await setup("ACTIVE", copy);
  await fireEvent.press(view.getByText(copy.t("otherFieldReports")));
  expect(view.getByText(copy.t("fieldReportLimits"))).toBeTruthy();
  for (const key of ["errors.hazard_engine_owner_required", "errors.hazard_media_owner_required",
    "errors.road_effects_owner_required", "errors.assessment_proposal_owner_required"] as const) {
    expect(view.getByText(copy.t(key))).toBeTruthy();
  }
  expect(view.queryByText(copy.t("fieldSaveReport"))).toBeNull();
  expect(await mockBox.list(actor)).toEqual([]);
  expect(posts).toEqual([]);
  await revoke();
  expect(view.queryByText(copy.t("fieldReportLimits"))).toBeNull();
});
