import { sqlite } from "@rescuevision/api/src/test-sqlite";
import { act, cleanup, fireEvent, render, waitFor } from "@testing-library/react-native";
import { onlineManager, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { language } from "@rescuevision/i18n";
import { gateway, outbox, type Outbox, type Profile } from "@rescuevision/api";
import { MyMissions } from "../src/features/missions/mine";

let cache: QueryClient;
let mockBox: Outbox;
let mockClock: number;
let local: ReturnType<typeof sqlite>;
beforeEach(async () => {
  cache = new QueryClient();
  local = sqlite();
  mockClock = Date.now();
  let count = 0;
  mockBox = outbox(local.db, { now: () => mockClock, random: () => "row-" + String(++count) });
  await mockBox.migrate();
  mockQueue.enqueue.mockReset().mockImplementation(mockBox.enqueue);
});
afterEach(async () => {
  try {
    await cleanup();
  } finally {
    cache.clear();
    local.raw.close();
  }
  expect(cache.getQueryCache().getAll()).toHaveLength(0);
});

const me = "01939a00-0000-7000-8000-000000000004";
const incident = "01939a00-0000-7000-8000-0000000000f1";
const missionId = "01939a00-0000-7000-8000-0000000000f3";
const assignmentId = "01939a00-0000-7000-8000-0000000000a1";
const locale = language("ar");
const { t } = locale;
const responder: Profile = { id: me, email: "r@example.org", full_name: "Responder", phone: null, role_code: "FIELD_RESPONDER",
  agency: { id: "01939a00-0000-7000-8000-00000000000a", name: "Own" }, mfa_enabled: false, permissions: ["mission.update_status"] };
const mission = { id: missionId, incident_id: incident, agency_id: "01939a00-0000-7000-8000-00000000000a", code: "MSN-1",
  title: "بحث", mission_type: "SEARCH_RESCUE", priority: 2, status: "ASSIGNED", target_zone_id: null, target_geom: null,
  started_at: null, completed_at: null };
const detail = { ...mission, active_route_id: null, linked_cases: 0, next_cursor: null, assignments: [{ id: assignmentId,
  mission_id: missionId, team_id: null, user_id: me, vehicle_id: null, assigned_at: "2026-12-15T09:00:00Z", released_at: null,
  response: "PENDING", responded_at: null }] };
const problem = (code: string, status: number) => Response.json({ status, code, message_key: "errors." + code },
  { status, headers: { "content-type": "application/problem+json" } });

function setup(list: () => Response, write: (count: number) => Response) {
  const writes: Request[] = [];
  const client = gateway({ baseUrl: "https://api.example", send: request => {
    if (request.method !== "GET") {
      writes.push(request);
      return Promise.resolve(write(writes.length));
    }
    return Promise.resolve(new URL(request.url).pathname === "/api/v1/me/missions" ? list() : Response.json(detail));
  } });
  return { writes, client };
}
const page = () => Response.json({ items: [mission], next_cursor: null });

test("a responder accepts a pending assignment after confirming", async () => {
  const { client, writes } = setup(page, () => Response.json({ mission_id: missionId, status: "ASSIGNED", assignment_id: assignmentId, response: "ACCEPTED" }));
  const view = await render(<QueryClientProvider client={cache}><MyMissions client={client} user={responder} locale={locale} /></QueryClientProvider>);
  await fireEvent.press(await view.findByRole("button", { name: "بحث" }));
  await fireEvent.press(await view.findByRole("button", { name: t("acceptAssignment") }));
  expect(writes).toHaveLength(0);
  await fireEvent.press(view.getByRole("button", { name: t("continueAction") }));
  expect(await view.findByText(t("done"))).toBeTruthy();
  expect(await writes[0]?.json()).toEqual({ response: "ACCEPTED", note: null });
  expect(writes[0]?.headers.get("Idempotency-Key")).toBeTruthy();
});

test("a refused decline keeps the note and retries with the same key", async () => {
  const { client, writes } = setup(page, count => count === 1 ? new Response(null, { status: 502 }) : problem("assignment_not_pending", 409));
  const view = await render(<QueryClientProvider client={cache}><MyMissions client={client} user={responder} locale={locale} /></QueryClientProvider>);
  await fireEvent.press(await view.findByRole("button", { name: "بحث" }));
  await fireEvent.press(await view.findByRole("button", { name: t("declineAssignment") }));
  await fireEvent.changeText(view.getByLabelText(t("declineNote")), "الطريق مغلق");
  await fireEvent.press(view.getByRole("button", { name: t("continueAction") }));
  expect(await view.findByText(t("errors.unknown"))).toBeTruthy();
  mockClock += 2000;
  await fireEvent.press(view.getByRole("button", { name: t("continueAction") }));
  expect(await view.findByText(t("errors.assignment_not_pending"))).toBeTruthy();
  expect(view.getByDisplayValue("الطريق مغلق")).toBeTruthy();
  expect(await writes[1]?.json()).toEqual({ response: "DECLINED", note: "الطريق مغلق" });
  expect(writes[1]?.headers.get("Idempotency-Key")).toBe(writes[0]?.headers.get("Idempotency-Key"));
});

test("a denied list shows the refusal and no missions", async () => {
  const { client } = setup(() => problem("permission_denied", 403), () => Response.json({}));
  const view = await render(<QueryClientProvider client={cache}><MyMissions client={client} user={responder} locale={locale} /></QueryClientProvider>);
  expect(await view.findByText(t("errors.permission_denied"))).toBeTruthy();
  expect(view.queryByRole("button", { name: "بحث" })).toBeNull();
});

test("losing list access hides a previously selected mission and its actions", async () => {
  let denied = false;
  const { client } = setup(() => denied ? problem("permission_denied", 403) : page(), page);
  const view = await render(<QueryClientProvider client={cache}><MyMissions client={client} user={responder} locale={locale} /></QueryClientProvider>);
  await fireEvent.press(await view.findByRole("button", { name: "بحث" }));
  expect(await view.findByText(t("acceptAssignment"))).toBeTruthy();
  denied = true;
  await act(async () => { await cache.invalidateQueries(); });
  expect(await view.findByText(t("errors.permission_denied"))).toBeTruthy();
  expect(view.queryByText(t("acceptAssignment"))).toBeNull();
});

let mockLive = "live";
jest.mock("@rescuevision/api", () => ({
  ...jest.requireActual<typeof import("@rescuevision/api")>("@rescuevision/api"), useLiveIncident: () => mockLive,
}));

const route = { id: assignmentId, mission_id: missionId, status: "ACTIVE", algorithm: "ASTAR", rank: 1, length_m: 19,
  est_travel_s: 3, vehicle_type: "FIRE_TRUCK", computed_at: "2026-12-15T09:00:00Z", invalidated_by_alert_id: null,
  segment_ids: Array.from({ length: 26 }, (_, index) => index + 1), unverified: [1], alert_title: null, coordinates: [[31, 30], [31.1, 30.1]] };

async function inspect(active: () => string | null, load = () => Response.json(route), copy = locale) {
  const client = gateway({ baseUrl: "https://api.example", send: request => {
    const path = new URL(request.url).pathname;
    if (path === "/api/v1/me/missions") return Promise.resolve(page());
    if (path === "/api/v1/me/missions/" + missionId + "/route") return Promise.resolve(load());
    if (path.endsWith(incident)) return Promise.resolve(Response.json({
      id: incident, name: "الجيزة", code: "INC", disaster_type: "FLOOD", status: "ACTIVE", severity: 2,
      lead_agency_id: incident, started_at: route.computed_at, closed_at: null, is_historical: false, capabilities: { operations: true, manage_roster: false, upload: false, analyze: false }, access_expires_at: null,
      participation_status: "ACTIVE", agencies: [], next_cursor: null,
    }));
    return Promise.resolve(Response.json({ ...detail, active_route_id: active() }));
  } });
  const user = { ...responder, permissions: ["incident.view"] };
  const view = await render(<QueryClientProvider client={cache}><MyMissions client={client} user={user} locale={copy} /></QueryClientProvider>);
  await fireEvent.press(await view.findByRole("button", { name: "بحث" }));
  await fireEvent.press(await view.findByRole("button", { name: copy.t("routeInspect") }));
  return view;
}

test.each(["en", "ar"])("paused route refresh suppresses guidance until an invalidation is received (%s)", async code => {
  const copy = language(code);
  let invalid = false;
  const view = await inspect(() => assignmentId, () => Response.json(invalid
    ? { ...route, status: "INVALIDATED", invalidated_by_alert_id: me, alert_title: "خطر" } : route), copy);
  await view.findByText(copy.t("routeSegments"));
  const filter = { queryKey: [{ incident }, "routes"] };
  try {
    onlineManager.setOnline(false);
    invalid = true;
    await act(async () => { await cache.invalidateQueries(filter); });
    expect(cache.getQueryCache().findAll(filter)[0]?.state.fetchStatus).toBe("paused");
    await waitFor(() => { expect(view.queryByText(copy.t("routeSegments"))).toBeNull(); });
    expect(view.getByText(copy.t("routeUnavailable"))).toBeTruthy();
  } finally {
    await act(() => { onlineManager.setOnline(true); });
  }
  await view.findByText(copy.t("routeStop"));
  expect(view.queryByText(copy.t("routeSegments"))).toBeNull();
});

test.each(["en", "ar"])("directions name the streets and keep the road list one tap away (%s)", async code => {
  const copy = language(code);
  const at = { lon: 31, lat: 30 };
  const steps = [{ turn: "DEPART", street: "شارع التحرير", length_m: 444, at }, { turn: "LEFT", street: null, length_m: 1200, at }];
  const view = await inspect(() => assignmentId, () => Response.json({ ...route, steps, est_travel_s: 312 }), copy);
  expect(await view.findByText(copy.t("turnDEPART").replace("{street}", "شارع التحرير"))).toBeTruthy();
  expect(view.getByText(copy.t("turnLEFT").replace("{street}", copy.t("mapUnnamed")))).toBeTruthy();
  expect(view.getByText(copy.t("mapMinutes").replace("{n}", (5).toLocaleString(copy.locale)))).toBeTruthy();
  const first = copy.t("roadId").replace("{id}", "1");
  expect(view.queryByText(first)).toBeNull();
  await fireEvent.press(view.getByText(copy.t("fieldRoadsShow")));
  expect(view.getByText(first)).toBeTruthy();
});

test.each([null, me])("a mission change to %s overrides an old ACTIVE detail", async changed => {
  let current: string | null = assignmentId;
  const view = await inspect(() => current);
  expect(await view.findByText(t("routeSegments"))).toBeTruthy();
  expect(view.getByText(new RegExp(t("routeUnknown")))).toBeTruthy();
  const last = t("roadId").replace("{id}", "26");
  expect(view.queryByText(last)).toBeNull();
  await fireEvent.press(view.getByText(t("nextSegments")));
  expect(view.getByText(last)).toBeTruthy();
  current = changed;
  await act(async () => { await cache.invalidateQueries({ queryKey: [{ incident }, "missions"] }); });
  expect(await view.findByText(t("routeStop"))).toBeTruthy();
  expect(view.queryByText(t("routeSegments"))).toBeNull();
});

test("route invalidation names the alert and removes directions", async () => {
  const view = await inspect(() => assignmentId, () => Response.json({ ...route, status: "INVALIDATED",
    invalidated_by_alert_id: me, alert_title: "خطر" }));
  expect(await view.findByText("خطر")).toBeTruthy();
  expect(view.queryByText(t("routeSegments"))).toBeNull();
});

test("losing the stream withdraws previously visible guidance", async () => {
  const view = await inspect(() => assignmentId);
  expect(await view.findByText(t("routeSegments"))).toBeTruthy();
  try {
    mockLive = "stale";
    await act(async () => { await cache.invalidateQueries(); });
    expect(await view.findByText(t("routeUnavailable"))).toBeTruthy();
    expect(view.queryByText(t("routeSegments"))).toBeNull();
  } finally {
    mockLive = "live";
  }
});

test.each([["route_not_found", 404, t("noRecords")], ["permission_denied", 403, t("errors.permission_denied")]] as const)(
  "assigned route handles %s", async (code, status, label) => {
    const view = await inspect(() => assignmentId, () => problem(code, status));
    expect(await view.findByText(label)).toBeTruthy();
    expect(view.queryByText(t("routeSegments"))).toBeNull();
  });

test("a started mission no longer offers a pending assignment response", async () => {
  const client = gateway({ baseUrl: "https://api.example", send: request => Promise.resolve(
    request.url.includes("/me/missions") ? page() : Response.json({ ...detail, status: "IN_PROGRESS" })) });
  const view = await render(<QueryClientProvider client={cache}><MyMissions client={client} user={responder} locale={locale} /></QueryClientProvider>);
  await fireEvent.press(await view.findByRole("button", { name: "بحث" }));
  await waitFor(() => { expect(view.getAllByText(t("refresh"))).toHaveLength(2); });
  expect(view.queryByText(t("acceptAssignment"))).toBeNull();
});

const mockQueue = { progress: jest.fn(), enqueue: jest.fn(), sendProgress: jest.fn(), reviewProgress: jest.fn(), removeProgress: jest.fn() };
jest.mock("../src/features/services", () => ({ deviceQueue: () => Promise.resolve({ ...mockBox, ...mockQueue }) }));

async function progressView(status = "ASSIGNED", closed = false) {
  const client = gateway({ baseUrl: "https://api.example", send: request => {
    const path = new URL(request.url).pathname;
    if (path.endsWith("/me/missions")) return Promise.resolve(page());
    if (path.endsWith("/history")) return Promise.resolve(Response.json({ items: [{ id: 1, from_status: "PLANNED",
      to_status: "ASSIGNED", changed_at: route.computed_at, changed_by: null, note: null }], next_cursor: null }));
    if (path.endsWith(incident)) return Promise.resolve(Response.json({
      id: incident, name: "الجيزة", code: "INC", disaster_type: "FLOOD", status: closed ? "CLOSED" : "ACTIVE", severity: 2,
      lead_agency_id: incident, started_at: route.computed_at, closed_at: closed ? route.computed_at : null, is_historical: false, capabilities: { operations: true, manage_roster: false, upload: false, analyze: false }, access_expires_at: null,
      participation_status: "ACTIVE", agencies: [], next_cursor: null,
    }));
    return Promise.resolve(Response.json({ ...detail, status }));
  } });
  const user = { ...responder, permissions: ["incident.view", "mission.update_status"] };
  const view = await render(<QueryClientProvider client={cache}><MyMissions client={client} user={user} locale={locale} /></QueryClientProvider>);
  await fireEvent.press(await view.findByText("بحث"));
  await fireEvent.press(await view.findByText(t("missionProgress")));
  await view.findByText(new RegExp(t("PLANNED")));
  return view;
}

test("starting requires a separate confirmation and a saved command before sending", async () => {
  mockQueue.progress.mockResolvedValueOnce(null).mockResolvedValue({ id: assignmentId, state: "unconfirmed",
    body: JSON.stringify({ status: "IN_PROGRESS", note: null }) });
  mockQueue.enqueue.mockResolvedValue(assignmentId);
  const view = await progressView();
  await fireEvent.press(await view.findByText(t("missionStart")));
  expect(view.getByText(t("startWarning"))).toBeTruthy();
  expect(mockQueue.enqueue).not.toHaveBeenCalled();
  await fireEvent.press(view.getByText(t("continueAction")));
  await view.findByText(t("sosUnconfirmed"));
  expect(mockQueue.enqueue).toHaveBeenCalledWith(me, "mission.status", incident, { status: "IN_PROGRESS", note: null }, missionId);
  expect(mockQueue.sendProgress).toHaveBeenCalledWith(expect.anything(), me, incident, missionId, assignmentId, expect.anything());
  await fireEvent.press(view.getByText(t("progressRetry")));
  await waitFor(() => { expect(mockQueue.sendProgress).toHaveBeenCalledTimes(2); });
  expect(mockQueue.enqueue).toHaveBeenCalledTimes(1);
});

test("a changed mission offers reconciliation instead of a replay or a new update", async () => {
  mockQueue.progress.mockResolvedValue({ id: assignmentId, state: "unconfirmed", body: JSON.stringify({ status: "IN_PROGRESS" }) });
  const view = await progressView("IN_PROGRESS");
  await fireEvent.press(await view.findByText(t("progressHold")));
  expect(mockQueue.reviewProgress).toHaveBeenCalledWith(me, incident, missionId, assignmentId);
  expect(view.queryByText(t("progressRetry"))).toBeNull();
  expect(view.queryByText(t("missionFinish"))).toBeNull();
});

test("a closed incident keeps history without progress actions", async () => {
  mockQueue.progress.mockResolvedValue(null);
  const view = await progressView("IN_PROGRESS", true);
  expect(await view.findByText(t("progressLocked"))).toBeTruthy();
  expect(view.queryByText(t("missionFinish"))).toBeNull();
});

test("a pending personal assignment on the next page remains actionable", async () => {
  const cursors: (string | null)[] = [];
  const client = gateway({ baseUrl: "https://api.example", send: request => {
    const url = new URL(request.url);
    if (url.pathname.endsWith("/me/missions")) return Promise.resolve(page());
    const cursor = url.searchParams.get("cursor");
    cursors.push(cursor);
    return Promise.resolve(Response.json(cursor ? detail : { ...detail, next_cursor: "next.page", assignments: [] }));
  } });
  const view = await render(<QueryClientProvider client={cache}><MyMissions client={client} user={responder} locale={locale} /></QueryClientProvider>);
  await fireEvent.press(await view.findByText("بحث"));
  await fireEvent.press(await view.findByText(t("more")));
  expect(await view.findByText(t("acceptAssignment"))).toBeTruthy();
  expect(cursors).toEqual([null, "next.page"]);
});

async function teamView(leader: () => boolean) {
  const members: URL[] = [];
  const client = gateway({ baseUrl: "https://api.example", send: request => {
    const url = new URL(request.url);
    if (url.pathname.endsWith("/me/missions")) return Promise.resolve(page());
    if (url.pathname.endsWith("/members")) {
      members.push(url);
      const row = { id: assignmentId, user_id: me, team_id: incident, full_name: null, role_code: null, is_leader: leader(), joined_at: route.computed_at, left_at: null };
      return Promise.resolve(Response.json(url.searchParams.has("cursor") ?
        { items: [row], next_cursor: null } : { items: [], next_cursor: "next.page" }));
    }
    return Promise.resolve(Response.json({ ...detail, assignments: detail.assignments.map(row =>
      ({ ...row, user_id: null, team_id: incident })) }));
  } });
  const view = await render(<QueryClientProvider client={cache}><MyMissions client={client} user={responder} locale={locale} /></QueryClientProvider>);
  await fireEvent.press(await view.findByText("بحث"));
  await waitFor(() => { expect(view.getAllByText(t("refresh"))).toHaveLength(2); });
  expect(view.queryByText(t("acceptAssignment"))).toBeNull();
  expect(members).toHaveLength(0);
  return { members, view };
}

test("a team response is never offered before checking the selected roster", async () => {
  await teamView(() => false);
});

test("only a current leader on a paginated roster can answer and losing leadership hides both actions", async () => {
  let leader = true;
  const { view, members } = await teamView(() => leader);
  await fireEvent.press(view.getByText(t("checkTeamLeader").replace("{team}", incident)));
  await fireEvent.press(await view.findByText(t("more")));
  expect(await view.findByText(t("acceptAssignment"))).toBeTruthy();
  expect(members.map(url => url.searchParams.get("cursor"))).toEqual([null, "next.page"]);
  expect(members.every(url => url.pathname === "/api/v1/teams/" + incident + "/members")).toBe(true);
  leader = false;
  await act(async () => { await cache.invalidateQueries({ queryKey: ["teams"] }); });
  expect(await view.findByText(t("onlyLeaderAnswers"))).toBeTruthy();
  expect(view.queryByText(t("acceptAssignment"))).toBeNull();
  expect(view.queryByText(t("declineAssignment"))).toBeNull();
});

test("returning to a saved decline restores its note and retries only the original key", async () => {
  const { client, writes } = setup(page, () => new Response(null, { status: 502 }));
  const view = await render(<QueryClientProvider client={cache}><MyMissions client={client} user={responder} locale={locale} /></QueryClientProvider>);
  await fireEvent.press(await view.findByText("بحث"));
  await fireEvent.press(await view.findByText(t("declineAssignment")));
  await fireEvent.changeText(view.getByLabelText(t("declineNote")), "خطر");
  await fireEvent.press(view.getByText(t("continueAction")));
  await view.findByText(t("errors.unknown"));
  expect(await mockBox.pending(me)).toBe(1);
  await fireEvent.press(view.getByText("بحث"));
  await fireEvent.press(view.getByText("بحث"));
  expect(await view.findByDisplayValue("خطر")).toBeTruthy();
  expect(view.queryByText(t("acceptAssignment"))).toBeNull();
  expect(writes).toHaveLength(1);
  mockClock += 2000;
  await fireEvent.press(await view.findByRole("button", { name: t("continueAction"), disabled: false }));
  await waitFor(() => { expect(writes).toHaveLength(2); });
  await waitFor(async () => { expect(await mockBox.answer(me, incident, missionId, assignmentId)).toMatchObject({ state: "unconfirmed", attempts: 2 }); });
  expect(writes[1]?.headers.get("Idempotency-Key")).toBe(writes[0]?.headers.get("Idempotency-Key"));
});

test("a withdrawn assignment allows local reconciliation without resending the saved response", async () => {
  await mockBox.enqueue(me, "assignments.respond", incident, { response: "DECLINED", note: "خطر" }, missionId, assignmentId);
  const client = gateway({ baseUrl: "https://api.example", send: request => {
    if (request.method !== "GET") throw new Error("unexpected write");
    return Promise.resolve(request.url.includes("/me/missions") ? page() : Response.json({ ...detail, assignments: [] }));
  } });
  const view = await render(<QueryClientProvider client={cache}><MyMissions client={client} user={responder} locale={locale} /></QueryClientProvider>);
  await fireEvent.press(await view.findByText("بحث"));
  await fireEvent.press(await view.findByText(t("answerHold")));
  expect(view.queryByText(t("continueAction"))).toBeNull();
  await fireEvent.press(await view.findByText(t("answerRemove")));
  await waitFor(async () => { expect(await mockBox.pending(me)).toBe(0); });
});

test("mission pages evict older rows and return to the first cursor without changing the selected mission", async () => {
  const calls: string[] = [];
  const client = gateway({ baseUrl: "https://api.example", send: request => {
    if (!request.url.includes("/me/missions")) return Promise.resolve(Response.json(detail));
    const cursor = new URL(request.url).searchParams.get("cursor") ?? "0.page";
    calls.push(cursor);
    const n = Number(cursor.split(".")[0]);
    const row = { ...mission, id: missionId.slice(0, -1) + String(n), title: "mission-" + String(n) };
    return Promise.resolve(Response.json({ items: [row], next_cursor: n < 4 ? String(n + 1) + ".page" : null }));
  } });
  const view = await render(<QueryClientProvider client={cache}><MyMissions client={client} user={responder} locale={locale} /></QueryClientProvider>);
  await view.findByText("mission-0");
  for (let n = 1; n <= 4; n++) {
    await fireEvent.press(await view.findByText(t("more")));
    await view.findByText("mission-" + String(n));
  }
  expect(view.queryAllByText(/^mission-/)).toHaveLength(2);
  const query = cache.getQueryCache().getAll().find(entry => entry.queryKey[1] === "mine");
  expect(query?.state.data).toMatchObject({ pageParams: ["3.page", "4.page"] });
  await fireEvent.press(view.getByText("mission-3"));
  await view.findByText(t("acceptAssignment"));
  await fireEvent.press(view.getByText("العودة إلى الصفحة الأولى"));
  await view.findByText("mission-0");
  expect(view.queryByText("mission-3")).toBeNull();
  expect(view.queryByText(t("acceptAssignment"))).toBeNull();
  expect(calls.at(-1)).toBe("0.page");
});

jest.mock("../src/features/missions/field-map", () => ({
  __esModule: true,
  default: ({ points }: { points: number[][] }) => {
    const { createElement } = jest.requireActual<typeof import("react")>("react");
    const { Text } = jest.requireActual<typeof import("react-native")>("react-native");
    return createElement(Text, null, JSON.stringify(points));
  },
}));

test.each(["en", "ar"])("route outline follows fresh guidance and disappears on denial (%s)", async code => {
  const copy = language(code);
  let denied = false;
  const view = await inspect(() => assignmentId, () => denied ? problem("permission_denied", 403) : Response.json(route), copy);
  await fireEvent.press(await view.findByText(copy.t("fieldShowRoute")));
  const line = JSON.stringify(route.coordinates);
  expect(await view.findByText(line)).toBeTruthy();
  expect(view.getByText(copy.t("routeMapUnknown"))).toBeTruthy();
  expect(view.getByText(copy.t("routeSegments"))).toBeTruthy();
  denied = true;
  await act(async () => { await cache.invalidateQueries({ queryKey: [{ incident }, "routes"] }); });
  await view.findByText(copy.t("errors.permission_denied"));
  expect(view.queryByText(line)).toBeNull();
  expect(view.queryByText(copy.t("fieldShowRoute"))).toBeNull();
});
