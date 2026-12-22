import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { SosPanel } from "../src/features/sos/panel";
import { AssignedRoute } from "../src/features/missions/route";
import { act, cleanup, fireEvent, render, waitFor } from "@testing-library/react-native";
import { gateway, staffMedia, type Profile, type StaffSession } from "@rescuevision/api";
import { language } from "@rescuevision/i18n";
import { Staff } from "../src/features/auth/staff";

const mockPhotos = jest.fn<ReturnType<typeof import("../src/services/photos").photoService>, []>();
const mockQueue = {
  list: jest.fn(), drain: jest.fn(), enqueue: jest.fn(), pending: jest.fn(), purge: jest.fn(),
};
const mockFix = jest.fn<ReturnType<typeof import("../src/services/location").foregroundFix>, []>();
jest.mock("../src/features/services", () => ({
  photoService: () => mockPhotos(),
  watchInbox: () => jest.fn(),
  deviceQueue: () => Promise.resolve(mockQueue),
  foregroundFix: () => mockFix(),
}));

const locale = language("ar");
const { t } = locale;
const actor = "01939a00-0000-7000-8000-000000000004";
const incident = "01939a00-0000-7000-8000-0000000000f1";
const profile: Profile = {
  id: actor, email: "r@example.org", full_name: "Responder", phone: null, role_code: "FIELD_RESPONDER",
  agency: { id: "01939a00-0000-7000-8000-00000000000a", name: "Own" }, mfa_enabled: false, permissions: ["incident.view", "sos.raise"],
};
const active = {
  id: incident, name: "الجيزة", code: "INC", disaster_type: "FLOOD", status: "ACTIVE", severity: 2,
  lead_agency_id: incident, started_at: "2026-12-14T09:21:07Z", closed_at: null,
  is_historical: false, capabilities: { operations: true, manage_roster: false, upload: false, analyze: false }, access_expires_at: null, participation_status: "ACTIVE",
};
const alert = {
  id: incident, user_id: actor, media_id: null, location: { lat: 30, lon: 31 }, location_error_m: 12, message: null,
  triggered_at: active.started_at, acknowledged_at: active.started_at, acknowledged_by: actor,
  resolved_at: null, resolution_note: null, status: "ACKNOWLEDGED",
};
const pending = { id: incident, incident, actor, queued_at: 1000, lane: "sos", state: "unconfirmed", next_at: Date.now() + 60000 };

async function setup(allowed = true, respond?: (request: Request) => Response | undefined, copy = locale) {
  const logout = jest.fn(() => Promise.resolve());
  const user = allowed ? profile : { ...profile, permissions: [] };
  const requests: string[] = [];
  const session: StaffSession = {
    adopt: jest.fn(), registered: () => false, setDevice: jest.fn(), queueActor: () => undefined,
    begin: jest.fn(), login: () => Promise.resolve(user), logout, restore: () => Promise.resolve(user), refreshProfile: () => Promise.resolve(user),
    client: gateway({ baseUrl: "https://api.example", send: request => {
      const path = new URL(request.url).pathname;
      requests.push(path);
      const response = respond?.(request);
      if (response) return Promise.resolve(response);
      const items = path.endsWith("/incidents") ? [active] : path.endsWith("/sos") ? [alert] : [];
      return Promise.resolve(Response.json({ items, next_cursor: null }));
    } }),
  };
  const view = await render(<Staff session={session} locale={copy} />);
  await view.findByText(user.full_name);
  await view.findByText(copy.t("noRecords"));
  return { view, logout, requests };
}
beforeEach(() => {
  jest.clearAllMocks();
  mockPhotos.mockReset();
  mockQueue.list.mockResolvedValue([]);
  mockQueue.drain.mockResolvedValue("idle");
  mockQueue.enqueue.mockResolvedValue(incident);
  mockQueue.pending.mockResolvedValue(0);
  mockQueue.purge.mockResolvedValue(1);
  mockFix.mockResolvedValue(null);
});
afterEach(cleanup);

test("the manual Arabic fallback validates before enqueue and receipt is separate from responder status", async () => {
  const { view } = await setup();
  await fireEvent.press(await view.findByText(active.name));
  await fireEvent.press(view.getByText(t("sosLocate")));
  await view.findByText(t("sosManual"));
  await fireEvent.press(view.getByText(t("sosSend")));
  expect(await view.findByText(t("invalidField"))).toBeTruthy();
  expect(mockQueue.enqueue).not.toHaveBeenCalled();
  await fireEvent.changeText(view.getByLabelText(t("latitude")), "٣٠٫٥");
  await fireEvent.changeText(view.getByLabelText(t("longitude")), "٣١");
  await fireEvent.changeText(view.getByLabelText(t("sosAccuracy")), "١٢");
  mockQueue.list.mockResolvedValueOnce([pending]).mockResolvedValue([{ ...pending, state: "confirmed" }]);
  await fireEvent.press(view.getByText(t("sosSend")));
  await view.findByText(t("sosSaved"));
  expect(mockQueue.enqueue).toHaveBeenCalledWith(actor, "sos.raise", incident,
    { location: { lat: 30.5, lon: 31 }, location_error_m: 12, message: null });
  expect(view.getByText(new RegExp(t("sosConfirmed")))).toBeTruthy();
  expect(view.getByText(new RegExp(t("ACKNOWLEDGED")))).toBeTruthy();
});

test("a restart resumes this actor's SOS lane and sign-out waits for explicit deletion", async () => {
  mockQueue.pending.mockResolvedValue(1);
  mockQueue.list.mockResolvedValue([pending]);
  const { view, logout } = await setup();
  await view.findByText(new RegExp(t("sosUnconfirmed")));
  expect(mockQueue.drain).toHaveBeenCalledWith(expect.anything(), actor, "sos", 1);
  await fireEvent.press(view.getByText(t("logout")));
  await view.findByText(t("sosPurgeWarning"));
  await fireEvent.press(view.getByText(t("cancel")));
  expect(mockQueue.purge).not.toHaveBeenCalled();
  expect(logout).not.toHaveBeenCalled();
  await fireEvent.press(view.getByText(t("logout")));
  await fireEvent.press(await view.findByText(t("sosPurge")));
  await waitFor(() => { expect(logout).toHaveBeenCalledTimes(1); });
  expect(mockQueue.purge).toHaveBeenCalledWith(actor);
  expect(mockQueue.purge.mock.invocationCallOrder[0]).toBeLessThan(logout.mock.invocationCallOrder[0] ?? 0);
});

test("without sos.raise neither the panel nor replay is started", async () => {
  const { view, requests } = await setup(false);
  expect(view.queryByText(t("sosAlerts"))).toBeNull();
  expect(mockQueue.drain).not.toHaveBeenCalled();
  expect(mockQueue.pending).not.toHaveBeenCalled();
  expect(requests.some(path => path.endsWith("/incidents"))).toBe(false);
});

test("a refused SOS shows the catalogued reason and removal needs confirmation", async () => {
  mockQueue.list.mockResolvedValue([{ ...pending, state: "review", last_error: "permission_denied" }]);
  const { view } = await setup();
  expect(await view.findByText(t("errors.permission_denied"))).toBeTruthy();
  await fireEvent.press(view.getByText(t("sosDismiss")));
  expect(view.getByText(t("continueAction"))).toBeTruthy();
  await fireEvent.press(view.getByText(t("cancel")));
  expect(view.getByText(t("sosDismiss"))).toBeTruthy();
});

test("a foreground fix is requested only on demand and supplies the measured accuracy", async () => {
  mockFix.mockResolvedValue({ lat: 30, lon: 31, accuracy: 7, timestamp: 1000 });
  const { view } = await setup();
  await fireEvent.press(await view.findByText(active.name));
  expect(mockFix).not.toHaveBeenCalled();
  await fireEvent.press(view.getByText(t("sosLocate")));
  expect(await view.findByDisplayValue("7")).toBeTruthy();
  await fireEvent.press(view.getByText(t("sosSend")));
  await view.findByText(t("sosSaved"));
  expect(mockQueue.enqueue).toHaveBeenCalledWith(actor, "sos.raise", incident,
    { location: { lat: 30, lon: 31 }, location_error_m: 7, message: null });
});

test("offline restore warns before clearing the saved actor and a late restore cannot reopen the view", async () => {
  mockQueue.pending.mockResolvedValue(1);
  const late = Promise.withResolvers<Profile>();
  const logout = jest.fn(() => Promise.resolve());
  const restore = jest.fn<Promise<Profile>, []>().mockRejectedValueOnce(new Error("offline")).mockReturnValue(late.promise);
  const session = {
    adopt: jest.fn(), restore, logout, registered: () => false, setDevice: jest.fn(), queueActor: () => actor, begin: jest.fn(), login: () => Promise.resolve(profile), refreshProfile: () => Promise.resolve(null),
    client: gateway({ baseUrl: "https://api.example", send: () => Promise.reject(new Error("offline")) }),
  };
  const view = await render(<Staff session={session} locale={locale} />);
  await fireEvent.press(await view.findByText(t("retry")));
  await waitFor(() => { expect(restore).toHaveBeenCalledTimes(2); });
  await fireEvent.press(view.getByText(t("logout")));
  expect(mockQueue.pending).toHaveBeenCalledWith(actor);
  expect(mockQueue.drain).not.toHaveBeenCalled();
  expect(logout).not.toHaveBeenCalled();
  await fireEvent.press(await view.findByText(t("sosPurge")));
  await view.findByLabelText(t("email"));
  expect(mockQueue.purge).toHaveBeenCalledTimes(1);
  expect(mockQueue.purge).toHaveBeenCalledWith(actor);
  await act(async () => { late.resolve(profile); await late.promise; });
  expect(view.queryByText(profile.full_name)).toBeNull();
  expect(view.getByLabelText(t("email"))).toBeTruthy();
});

test("selected SOS follows dispatch acknowledgement and resolution without a route and keeps its receipt", async () => {
  const stream = new TransformStream<Uint8Array>();
  const writer = stream.writable.getWriter();
  const signals: AbortSignal[] = [];
  let status = "TRIGGERED";
  mockQueue.list.mockResolvedValue([{ ...pending, state: "confirmed" }]);
  const { view } = await setup(true, request => {
    const path = new URL(request.url).pathname;
    if (path.endsWith("/events")) {
      signals.push(request.signal);
      return new Response(stream.readable, { headers: { "content-type": "text/event-stream" } });
    }
    if (path.endsWith("/sos")) return Response.json({ items: [{ ...alert, status,
      acknowledged_at: status === "TRIGGERED" ? null : active.started_at,
      acknowledged_by: status === "TRIGGERED" ? null : actor,
      resolved_at: status === "RESOLVED" ? active.started_at : null }], next_cursor: null });
    return undefined;
  });
  await fireEvent.press(await view.findByRole("button", { name: active.name }));
  await view.findByText(new RegExp(t("TRIGGERED")));
  expect(signals).toHaveLength(1);
  await act(async () => { await writer.write(new TextEncoder().encode(": open\nid: 1\n\n")); });
  await view.findByText(t("live"));
  for (const [id, type, next] of [[2, "sos.acknowledged", "ACKNOWLEDGED"], [3, "sos.resolved", "RESOLVED"]] as const) {
    status = next;
    const event = { id, type, schema_version: 1, incident_id: incident, correlation_id: actor,
      occurred_at: active.started_at, payload: { sos_id: alert.id } };
    await act(async () => {
      await writer.write(new TextEncoder().encode("event: " + type + "\nid: " + String(id) + "\ndata: " + JSON.stringify(event) + "\n\n"));
    });
    await view.findByText(new RegExp(t(next)));
    expect(view.getByText(new RegExp(t("sosConfirmed")))).toBeTruthy();
  }
  await act(async () => { await writer.close(); });
  await view.findByText(t("stale"));
  await fireEvent.press(view.getByText(t("logout")));
  await waitFor(() => { expect(signals[0]?.aborted).toBe(true); });
});

test("opening and closing a route shares the SOS stream until switching to a revoked incident", async () => {
  const cache = new QueryClient();
  const scope = { channel: "mobile" as const, actor, agency: profile.agency?.id };
  const other = { ...active, id: "01939a00-0000-7000-8000-0000000000f2", name: "Other" };
  const signals: AbortSignal[] = [];
  const client = gateway({ baseUrl: "https://api.example", send: request => {
    const path = new URL(request.url).pathname;
    if (path.endsWith("/events")) {
      signals.push(request.signal);
      if (path.includes(other.id)) return Promise.resolve(new Response(null, { status: 403 }));
      return new Promise<Response>((_resolve, reject) => {
        request.signal.addEventListener("abort", () => { reject(new Error("aborted")); }, { once: true });
      });
    }
    if (path.endsWith("/" + incident)) return Promise.resolve(Response.json({ ...active, agencies: [], next_cursor: null }));
    const items = path.endsWith("/incidents") ? [active, other] : path.endsWith("/sos") ? [alert] : [];
    return Promise.resolve(Response.json({ items, next_cursor: null }));
  } });
  const queue = { rows: [], error: undefined, busy: false, warning: false, warn: jest.fn(), run: jest.fn(), logout: jest.fn() };
  const view = await render(<QueryClientProvider client={cache}>
    <SosPanel client={client} user={profile} locale={locale} queue={queue} saving={jest.fn()} />
    <AssignedRoute client={client} scope={scope} locale={locale} incident={incident} mission={actor} current={null} />
  </QueryClientProvider>);
  try {
    await fireEvent.press(await view.findByText(active.name));
    await view.findByText(new RegExp(t("ACKNOWLEDGED")));
    await fireEvent.press(view.getByText(t("routeInspect")));
    await view.findByText(t("hideRoute"));
    expect(signals).toHaveLength(1);
    await fireEvent.press(view.getByText(t("hideRoute")));
    expect(signals[0]?.aborted).toBe(false);
    await fireEvent.press(view.getByText(other.name));
    await view.findByText(t("denied"));
    expect(view.queryByText(t("sosSend"))).toBeNull();
    expect(signals).toHaveLength(2);
    expect(signals[0]?.aborted).toBe(true);
    expect(view.queryByText(new RegExp(t("ACKNOWLEDGED")))).toBeNull();
  } finally {
    await view.unmount();
    cache.clear();
  }
});

test("the signed list bounds inbox rows while keeping the pending SOS and return control", async () => {
  mockQueue.list.mockResolvedValue([pending]);
  const { view } = await setup(true, request => {
    const url = new URL(request.url);
    if (!url.pathname.endsWith("/notifications")) return undefined;
    const n = Number((url.searchParams.get("cursor") ?? "0.page").split(".")[0]);
    const row = { incident_id: incident, severity: 5, read_at: null, alert_id: null, mission_id: null, case_id: null,
      route_id: null, id: incident.slice(0, -1) + String(n), kind: "SOS", title: "notifications.sos.title",
      body: "dispatch-" + String(n), created_at: active.started_at, sos_id: null };
    return Response.json({ items: [row], next_cursor: n < 4 ? String(n + 1) + ".page" : null });
  });
  for (let n = 0; n < 4; n++) {
    await view.findByText("dispatch-" + String(n));
    expect(view.getByText(t("myCases"))).toBeTruthy();
    expect(view.getByText(t("backToSos"))).toBeTruthy();
    expect(view.getByText(new RegExp(t("sosUnconfirmed")))).toBeTruthy();
    await fireEvent.press(view.getByText(t("more")));
  }
  await view.findByText("dispatch-4");
  expect(view.queryAllByText(/^dispatch-/)).toHaveLength(2);
  expect(view.getByText(t("backToSos"))).toBeTruthy();
  expect(view.getByText(new RegExp(t("sosUnconfirmed")))).toBeTruthy();
});

test.each(["ACCEPTED", "VERIFYING"])("optional photo %s never delays or silently changes SOS", async status => {
  const media = "01939a00-0000-7000-8000-0000000000a1";
  const origin = "https://storage.example";
  const expires_at = "2099-01-01T00:00:00Z";
  const client = gateway({ baseUrl: "https://api.example", send: request => {
    if (request.url.endsWith("/complete")) return Promise.resolve(Response.json({ intent_id: media, status_url: "/status" }));
    if (request.method === "GET") return Promise.resolve(Response.json({
      status, intent_id: media, result_id: status === "ACCEPTED" ? media : null, reject_code: null, expires_at,
    }));
    return Promise.resolve(Response.json({ intent_id: media, expires_at, part_size: null,
      put_urls: [origin + "/bucket/quarantine/" + actor + "?X-Amz-Signature=test"] }));
  } });
  const api = staffMedia(client, { channel: "mobile", actor }, incident, origin, () => Promise.resolve(new Response(null)));
  mockPhotos.mockReturnValue({ api, pick: () => Promise.resolve(api.draft("SOS_PHOTO",
    { type: "image/jpeg", bytes: new ArrayBuffer(4) }, actor, incident)) });
  const { view } = await setup();
  await fireEvent.press(await view.findByText(active.name));
  await fireEvent.press(view.getByText(t("sosPhotoPick")));
  await view.findByText(t(status === "ACCEPTED" ? "uploadAccepted" : "uploadChecking"));
  if (status === "ACCEPTED") {
    await fireEvent.press(view.getByText(t("sosPhotoAttach")));
    await view.findByText(t("sosPhotoIncluded"));
  } else expect(view.queryByText(t("sosPhotoAttach"))).toBeNull();
  await fireEvent.changeText(view.getByLabelText(t("latitude")), "30");
  await fireEvent.changeText(view.getByLabelText(t("longitude")), "31");
  await fireEvent.changeText(view.getByLabelText(t("sosAccuracy")), "12");
  await fireEvent.press(view.getByText(t("sosSend")));
  await view.findByText(t("sosSaved"));
  expect(mockQueue.enqueue).toHaveBeenCalledWith(actor, "sos.raise", incident, {
    location: { lat: 30, lon: 31 }, location_error_m: 12, message: null, ...(status === "ACCEPTED" ? { media_id: media } : {}),
  });
  expect(view.queryByText(t("sosPhotoIncluded"))).toBeNull();
});

test.each(["en", "ar"])("staff count covers all local lanes and refreshes after replay (%s)", async code => {
  const copy = language(code);
  const label = (value: number) => copy.t("fieldPending").replace("{count}", value.toLocaleString(copy.locale));
  mockQueue.pending.mockResolvedValue(3);
  const { view } = await setup(true, undefined, copy);
  await view.findByText(label(3));
  expect(mockQueue.pending).toHaveBeenCalledWith(actor);
  mockQueue.pending.mockResolvedValue(0);
  await fireEvent.press(view.getByText(copy.t("sosSync")));
  await view.findByText(label(0));
  expect(view.queryByText(label(3))).toBeNull();
});

test.each(["en", "ar"])("a failed queue read cannot leave an old count visible (%s)", async code => {
  const copy = language(code);
  const old = copy.t("fieldPending").replace("{count}", (2).toLocaleString(copy.locale));
  mockQueue.pending.mockResolvedValue(2);
  const { view } = await setup(true, undefined, copy);
  await view.findByText(old);
  mockQueue.pending.mockRejectedValue(new Error("read failed"));
  await fireEvent.press(view.getByText(copy.t("sosSync")));
  await view.findByText(copy.t("fieldStorage"));
  expect(view.queryByText(old)).toBeNull();
});

test.each(["en", "ar"])("a responder with no incident learns whom to ask (%s)", async code => {
  const copy = language(code);
  const { view } = await setup(true, request => new URL(request.url).pathname.endsWith("/incidents")
    ? Response.json({ items: [], next_cursor: null }) : undefined, copy);
  expect(await view.findByText(copy.t("unassigned"))).toBeTruthy();
  expect(view.getByText(copy.t("unassignedHelp"))).toBeTruthy();
  expect(view.queryByText(copy.t("noIncidents"))).toBeNull();
});
