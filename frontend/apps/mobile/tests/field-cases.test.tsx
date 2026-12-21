import { AppState, type AppStateStatus } from "react-native";
import { sqlite } from "@rescuevision/api/src/test-sqlite";
import { act, cleanup, fireEvent, render, waitFor } from "@testing-library/react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { gateway, outbox, staffMedia, type PhotoDraft, type AssistanceCase, type Outbox, type Profile } from "@rescuevision/api";
import { language } from "@rescuevision/i18n";
import { useCaseRows } from "../src/features/missions/cases";

const locale = language("ar");
const { t } = locale;
const incident = "01939a00-0000-7000-8000-0000000000f1";
const id = "01939a00-0000-7000-8000-0000000000a1";
const user: Profile = { id, email: "responder@example.org", full_name: "Responder", phone: null, mfa_enabled: true,
  agency: null, role_code: "FIELD_RESPONDER", permissions: ["incident.view"] };
const row: AssistanceCase = { id, incident_id: incident, code: "CASE-1", source: "CITIZEN_REQUEST", track_id: null,
  citizen_request_id: id, reported_by: null, location: { lat: 30, lon: 31 }, location_error_m: 5, people_count: 2,
  building_id: null, assigned_mission_id: id, transported_to_facility_id: null, triage: "IMMEDIATE",
  triage_colour: "RED", status: "ASSIGNED", verified_by: id, verified_at: "2026-12-15T09:00:00Z", closed_at: null,
  created_at: "2026-12-15T09:00:00Z", inside_danger_zone: true, last_seen_at: null, is_outdated: true };
const page = (items: typeof row[], next_cursor: string | null = null) => Response.json({ items, next_cursor });
const cache = new QueryClient();
afterEach(async () => { await cleanup(); cache.clear(); });
async function setup(reply: (url: URL, request: Request) => Response, profile = user) {
  const hits: URL[] = [];
  const client = gateway({ baseUrl: "https://api.example", send: request => {
    const url = new URL(request.url);
    hits.push(url);
    return Promise.resolve(reply(url, request));
  } });
  function Screen() { return <>{useCaseRows({ client, user: profile, locale })}</>; }
  const view = await render(<QueryClientProvider client={cache}><Screen /></QueryClientProvider>);
  return { hits, view };
}

test("selected case revalidates assignment then shows fresh risk and coordinates", async () => {
  const { hits, view } = await setup(url => url.pathname.endsWith(id) ? Response.json(row) : page([row]));
  expect(hits).toHaveLength(0);
  await fireEvent.press(view.getByText(t("myCases")));
  await fireEvent.press(await view.findByText(row.code));
  await view.findByText(t("caseDanger"));
  expect(view.getByText(t("caseOld"))).toBeTruthy();
  expect(view.getByText(/30.*31/)).toBeTruthy();
  expect(hits.map(url => url.pathname)).toEqual(["/api/v1/me/cases", "/api/v1/me/cases",
    "/api/v1/incidents/" + incident + "/cases/" + id]);
});

test("declined or released assignment disappears before any detail read", async () => {
  let first = true;
  const { hits, view } = await setup(() => page(first ? [row] : []));
  await fireEvent.press(view.getByText(t("myCases")));
  await view.findByText(row.code);
  first = false;
  await fireEvent.press(view.getByText(row.code));
  await view.findByText(t("noRecords"));
  expect(hits.every(url => url.pathname.endsWith("/me/cases"))).toBe(true);
  expect(view.queryByText(row.code)).toBeNull();
});

test("reassigned detail cannot expose a different mission location", async () => {
  const { view } = await setup(url => url.pathname.endsWith(id) ? Response.json({ ...row, assigned_mission_id: incident }) : page([row]));
  await fireEvent.press(view.getByText(t("myCases")));
  await fireEvent.press(await view.findByText(row.code));
  await view.findByText(t("caseMoved"));
  expect(view.queryByText(/30.*31/)).toBeNull();
});

test("no permission gives no control or request", async () => {
  const { hits, view } = await setup(() => page([]), { ...user, permissions: [] });
  expect(view.queryByText(t("myCases"))).toBeNull();
  expect(hits).toHaveLength(0);
});

test("two retained pages and restart keep the field list bounded", async () => {
  const { view } = await setup(url => {
    const cursor = url.searchParams.get("cursor");
    if (!cursor) return page([row], "page.two");
    if (cursor === "page.two") return page([{ ...row, id: incident, code: "CASE-2" }], "page.three");
    return page([{ ...row, id: "01939a00-0000-7000-8000-0000000000a3", code: "CASE-3" }]);
  });
  await fireEvent.press(view.getByText(t("myCases")));
  await fireEvent.press(await view.findByText(t("more")));
  await view.findByText("CASE-2");
  await fireEvent.press(view.getByText(t("more")));
  await view.findByText("CASE-3");
  expect(view.queryByText(row.code)).toBeNull();
  await fireEvent.press(view.getByText(t("firstPage")));
  await view.findByText(row.code);
  expect(view.queryByText("CASE-3")).toBeNull();
});

test("fresh denial hides cached coordinates on reopen", async () => {
  let denied = false;
  const { view } = await setup(url => !url.pathname.endsWith(id) ? page([row]) :
    denied ? new Response(null, { status: 403 }) : Response.json(row));
  await fireEvent.press(view.getByText(t("myCases")));
  await fireEvent.press(await view.findByText(row.code));
  await view.findByText(t("caseDanger"));
  await fireEvent.press(view.getByText(row.code));
  denied = true;
  await fireEvent.press(view.getByText(row.code));
  await view.findByText(t("retry"));
  expect(view.queryByText(/30.*31/)).toBeNull();
});

test("case timeline reads one page at a time and keeps authored notes literal", async () => {
  const event = { id: 1, event_type: "NOTE", note: "case.details_updated", actor_id: id, from_status: null,
    to_status: null, location: null, media_id: null, triage: null, created_at: row.created_at };
  const { view, hits } = await setup(url => {
    if (url.pathname.endsWith("/events")) return url.searchParams.has("cursor")
      ? Response.json({ items: [{ ...event, id: 2, note: "عند الباب" }], next_cursor: null })
      : Response.json({ items: [event], next_cursor: "next.page" });
    return url.pathname.endsWith(id) ? Response.json(row) : page([row]);
  });
  await fireEvent.press(view.getByText(t("myCases")));
  await fireEvent.press(await view.findByText(row.code));
  const button = await view.findByText(t("caseTimeline"));
  expect(hits).toHaveLength(3);
  await fireEvent.press(button);
  await view.findByText(event.note);
  expect(hits.at(-1)?.pathname).toBe("/api/v1/incidents/" + incident + "/cases/" + id + "/events");
  await fireEvent.press(view.getByText(t("more")));
  await view.findByText("عند الباب");
  expect(view.queryByText(event.note)).toBeNull();
  await fireEvent.press(view.getByText(t("firstPage")));
  await view.findByText(event.note);
  await fireEvent.press(view.getByText(t("caseTimelineHide")));
  expect(view.queryByText(event.note)).toBeNull();
});

test("a timeline denial on reopen removes cached notes", async () => {
  let denied = false;
  const { view } = await setup(url => {
    if (url.pathname.endsWith("/events")) return denied ? new Response(null, { status: 403 }) : Response.json({
      items: [{ id: 1, event_type: "NOTE", note: "ملاحظة عند الجسر", actor_id: id, from_status: null, to_status: null,
        location: null, media_id: null, triage: null, created_at: row.created_at }], next_cursor: null });
    return url.pathname.endsWith(id) ? Response.json(row) : page([row]);
  });
  await fireEvent.press(view.getByText(t("myCases")));
  await fireEvent.press(await view.findByText(row.code));
  await fireEvent.press(await view.findByText(t("caseTimeline")));
  await view.findByText("ملاحظة عند الجسر");
  await fireEvent.press(view.getByText(t("caseTimelineHide")));
  denied = true;
  await fireEvent.press(view.getByText(t("caseTimeline")));
  await view.findByText(t("retry"));
  expect(view.queryByText("ملاحظة عند الجسر")).toBeNull();
});

let mockLive = "live";
jest.mock("@rescuevision/api", () => ({
  ...jest.requireActual<typeof import("@rescuevision/api")>("@rescuevision/api"),
  useLiveIncident: (_client: unknown, _scope: unknown, _id: string, active: boolean) => active ? mockLive : "stale",
}));

test("lost incident stream access suppresses detail, timeline and case summaries", async () => {
  mockLive = "denied";
  try {
    const { view, hits } = await setup(() => page([row]));
    await fireEvent.press(view.getByText(t("myCases")));
    await fireEvent.press(await view.findByText(row.code));
    await view.findByText(t("denied"));
    expect(view.queryByText(row.code)).toBeNull();
    expect(view.queryByText(t("caseTimeline"))).toBeNull();
    expect(hits.every(url => url.pathname.endsWith("/me/cases"))).toBe(true);
  } finally {
    mockLive = "live";
  }
});

let mockBox: Outbox;
const mockPhotos = jest.fn<ReturnType<typeof import("../src/services/photos").photoService>, []>();
jest.mock("../src/features/services", () => ({ deviceQueue: () => Promise.resolve(mockBox), photoService: () => mockPhotos() }));

describe("queued case changes", () => {
  let local: ReturnType<typeof sqlite>;
  let now: number;
  beforeEach(async () => {
    local = sqlite();
    now = Date.now();
    let n = 0;
    mockBox = outbox(local.db, { now: () => now, random: () => "key-" + String(++n) });
    await mockBox.migrate();
  });
  afterEach(() => { local.raw.close(); });

  async function controls(permissions = ["incident.view", "case.update", "case.triage"], active = true, receiving?: () => Response) {
    const sent: Request[] = [];
    const { view } = await setup((url, request) => {
      if (request.method === "POST" || request.method === "PATCH") {
        sent.push(request);
        return sent.length === 1 ? new Response(null, { status: 502 }) : Response.json({ case_id: id, event_id: null });
      }
      if (url.pathname.endsWith("/facilities") && receiving) return receiving();
      if (url.pathname.endsWith(incident)) return Response.json({
        id: incident, name: "الجيزة", code: "INC", disaster_type: "FLOOD", status: "ACTIVE", severity: 2,
        lead_agency_id: incident, started_at: row.created_at, closed_at: null, is_historical: false, capabilities: { operations: true, manage_roster: false, upload: false, analyze: false }, access_expires_at: null,
        participation_status: active ? "ACTIVE" : "WITHDRAWN", agencies: [], next_cursor: null,
      });
      if (receiving) {
        const rescued: AssistanceCase = { ...row, status: "RESCUED", closed_at: row.created_at };
        return url.pathname.endsWith(id) ? Response.json(rescued) : page([rescued]);
      }
      const latest: AssistanceCase = sent.length === 2 ? { ...row, triage: "DELAYED", is_outdated: false } : row;
      return url.pathname.endsWith(id) ? Response.json(latest) : page([latest]);
    }, { ...user, permissions });
    await fireEvent.press(view.getByText(t("myCases")));
    await fireEvent.press(await view.findByText(row.code));
    await fireEvent.press(await view.findByText(t("fieldChanges")));
    return { view, sent };
  }

  test("START triage is confirmed explicitly, retained on failure and retried with its original key", async () => {
    const { view, sent } = await controls();
    await fireEvent.press(await view.findByText(t("DELAYED")));
    expect(sent).toHaveLength(0);
    await fireEvent.press(view.getByText(t("continueAction")));
    await view.findByText(t("sosUnconfirmed"));
    expect(await mockBox.caseHead(user.id, incident, id)).toMatchObject({ operation: "case.triage", state: "unconfirmed" });
    await fireEvent.press(view.getByText(t("hideFieldChanges")));
    now += 2100;
    await fireEvent.press(view.getByText(t("fieldChanges")));
    await waitFor(() => { expect(view.getByRole("button", { name: t("progressRetry") })).toBeEnabled(); });
    await fireEvent.press(view.getByText(t("progressRetry")));
    await view.findByText(new RegExp(t("ASSIGNED") + ".*" + t("DELAYED") + ".*" + t("CITIZEN_REQUEST")));
    expect(view.queryByText(t("sosUnconfirmed"))).toBeNull();
    expect(sent).toHaveLength(2);
    expect(sent[0]?.url).toContain("/cases/" + id + "/triage");
    expect(sent[0]?.headers.get("Idempotency-Key")).toBe(sent[1]?.headers.get("Idempotency-Key"));
    expect(await sent[1]?.json()).toEqual({ triage: "DELAYED" });
    expect(await mockBox.caseHead(user.id, incident, id)).toBeUndefined();
  });

  test("status-only access hides triage and allows deliberate review without duplicate writes", async () => {
    const { view, sent } = await controls(["incident.view", "case.update"]);
    await fireEvent.press(await view.findByText(t("EN_ROUTE")));
    expect(view.queryByText(t("fieldTriage"))).toBeNull();
    await fireEvent.press(view.getByText(t("continueAction")));
    await fireEvent.press(await view.findByText(t("fieldHold")));
    await fireEvent.press(await view.findByText(t("fieldRemove")));
    await view.findByText(t("fieldStatus"));
    expect(sent).toHaveLength(1);
    expect(await sent[0]?.json()).toEqual({ status: "EN_ROUTE" });
    expect(await mockBox.caseHead(user.id, incident, id)).toBeUndefined();
  });

  test("withdrawn incident has no update controls", async () => {
    const { view, sent } = await controls(undefined, false);
    await view.findByText(t("fieldLocked"));
    expect(view.queryByText(t("fieldTriage"))).toBeNull();
    expect(view.queryByText(t("fieldStatus"))).toBeNull();
    expect(sent).toHaveLength(0);
  });

  test("a rescued case permits only confirmed transport to a currently listed facility", async () => {
    const facility = { id: incident, name: "المستشفى", agency_id: null, facility_type: "HOSPITAL", geom: row.location,
      capacity_available: 0, capacity_total: 10, distance_m: null };
    let visible = true;
    const { view, sent } = await controls(undefined, true, () => Response.json({ items: visible ? [facility] : [], next_cursor: null }));
    await fireEvent.press(await view.findByText(facility.name));
    expect(view.queryByText(t("fieldTriage"))).toBeNull();
    expect(view.queryByText(t("fieldStatus"))).toBeNull();
    expect(sent).toHaveLength(0);
    await fireEvent.press(view.getByText(t("continueAction")));
    await view.findByText(t("sosUnconfirmed"));
    expect(await sent[0]?.json()).toEqual({ status: "TRANSPORTED", transported_to_facility_id: incident });
    visible = false;
    await fireEvent.press(view.getByText(t("hideFieldChanges")));
    await fireEvent.press(view.getByText(t("fieldChanges")));
    await view.findByText(t("noRecords"));
    expect(view.queryByText(t("progressRetry"))).toBeNull();
    expect(sent).toHaveLength(1);
  });

  test("a denied facility read gives no transport action", async () => {
    const { view, sent } = await controls(undefined, true, () => new Response(null, { status: 403 }));
    await view.findByText(t("retry"));
    expect(view.queryByText(t("continueAction"))).toBeNull();
    expect(sent).toHaveLength(0);
  });

  test.each(["fieldNote", "fieldLocation", "fieldCorrectCount", "fieldCorrectPoint"] as const)(
    "review and queue %s with the right verb and only the selected change", async mode => {
      const { view, sent } = await controls();
      await fireEvent.press(await view.findByText(t(mode)));
      await fireEvent.press(view.getByText(t("fieldReview")));
      expect(sent).toHaveLength(0);
      if (mode === "fieldNote") await fireEvent.changeText(view.getByLabelText(t("fieldNoteText")), " عند الباب ");
      else if (mode === "fieldCorrectCount") {
        await fireEvent.changeText(view.getByLabelText(t("casePeople")), "٢");
        await fireEvent.press(view.getByText(t("fieldReview")));
        await view.findByText(t("caseUnchanged"));
        await fireEvent.changeText(view.getByLabelText(t("casePeople")), "٤");
      } else {
        await fireEvent.changeText(view.getByLabelText(t("latitude")), "٣٠٫٥");
        await fireEvent.changeText(view.getByLabelText(t("longitude")), "٣١");
        if (mode === "fieldCorrectPoint") await fireEvent.changeText(view.getByLabelText(t("sosAccuracy")), "٥");
      }
      await fireEvent.press(view.getByText(t("fieldReview")));
      const button = await view.findByText(t("continueAction"));
      expect(sent).toHaveLength(0);
      await fireEvent.press(button);
      await view.findByText(t("sosUnconfirmed"));
      const append = mode === "fieldLocation" || mode === "fieldNote";
      expect(sent[0]?.method).toBe(append ? "POST" : "PATCH");
      expect(sent[0]?.url.endsWith(append ? "/events" : "/" + id)).toBe(true);
      expect(await sent[0]?.json()).toEqual({
        fieldNote: { event_type: "NOTE", note: "عند الباب" },
        fieldLocation: { event_type: "LOCATION", location: { lat: 30.5, lon: 31 } },
        fieldCorrectCount: { people_count: 4 },
        fieldCorrectPoint: { location: { lat: 30.5, lon: 31 }, location_error_m: 5 },
      }[mode]);
    });

  test.each(["CASE_PHOTO", "SOS_PHOTO"] as const)("resume a picker interruption only for accepted CASE_PHOTO, got %s", async purpose => {
    const listeners = new Set<(state: AppStateStatus) => void>();
    const sub = jest.spyOn(AppState, "addEventListener").mockImplementation((event, listener) => {
      if (event === "change") listeners.add(listener);
      return { remove: () => { listeners.delete(listener); } };
    });
    const origin = "https://storage.example";
    const media = "01939a00-0000-7000-8000-0000000000bb";
    const expires_at = "2099-01-01T00:00:00Z";
    const client = gateway({ baseUrl: "https://api.example", send: request => {
      if (request.url.endsWith("/complete")) return Promise.resolve(Response.json({ intent_id: media, status_url: "/status" }));
      if (request.method === "GET") return Promise.resolve(Response.json({
        status: "ACCEPTED", intent_id: media, result_id: media, reject_code: null, expires_at,
      }));
      return Promise.resolve(Response.json({ intent_id: media, expires_at, part_size: null,
        put_urls: [origin + "/bucket/quarantine/" + id + "?X-Amz-Signature=test"] }));
    } });
    const transfer = jest.fn(() => Promise.resolve(new Response(null)));
    const api = staffMedia(client, { channel: "mobile", actor: user.id }, incident, origin, transfer);
    const picker = Promise.withResolvers<PhotoDraft>();
    mockPhotos.mockReturnValue({ api, pick: () => picker.promise });
    try {
      const { view, sent } = await controls();
      await fireEvent.press(await view.findByText(t("casePhotoEvent")));
      await fireEvent.press(view.getByText(t("sosPhotoPick")));
      await act(() => { for (const listener of listeners) listener("inactive"); });
      await act(() => { picker.resolve(api.draft(purpose, { type: "image/jpeg", bytes: new ArrayBuffer(4) }, id, incident)); });
      await act(() => { for (const listener of listeners) listener("active"); });
      expect(transfer).not.toHaveBeenCalled();
      await fireEvent.press(view.getByText(t("myCases")));
      await fireEvent.press(await view.findByText(row.code));
      await fireEvent.press(await view.findByText(t("fieldChanges")));
      await fireEvent.press(await view.findByText(t("helpPhotoResume")));
      await view.findByText(t("uploadAccepted"));
      expect(sent).toHaveLength(0);
      if (purpose === "SOS_PHOTO") expect(view.queryByText(t("casePhotoAttach"))).toBeNull();
      else {
        await fireEvent.press(view.getByText(t("casePhotoAttach")));
        await fireEvent.press(view.getByText(t("continueAction")));
        await view.findByText(t("sosUnconfirmed"));
        expect(await sent[0]?.json()).toEqual({ event_type: "PHOTO", media_id: media });
      }
    } finally {
      sub.mockRestore();
      mockPhotos.mockReset();
    }
  });
});
