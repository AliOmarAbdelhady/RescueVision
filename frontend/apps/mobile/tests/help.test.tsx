import { AppState, type AppStateStatus } from "react-native";
import { act } from "@testing-library/react-native";
import { Citizen } from "../src/features/auth/citizen";
import { fireEvent, render } from "@testing-library/react-native";
import { citizenSession } from "@rescuevision/api";
import { language } from "@rescuevision/i18n";
import { Help } from "../src/features/citizen/help";

const mockPhotos = jest.fn<ReturnType<typeof import("../src/services/photos").helpPhotoService>, []>();
const mockQueue = { list: jest.fn(), enqueue: jest.fn(), sendHelp: jest.fn(), retry: jest.fn(), discard: jest.fn() };
const mockFix = jest.fn<ReturnType<typeof import("../src/services/location").foregroundFix>, []>();
jest.mock("../src/features/services", () => ({
  helpPhotoService: () => mockPhotos(), deviceQueue: () => Promise.resolve(mockQueue), foregroundFix: () => mockFix(),
}));
const locale = language("ar");
const { t } = locale;
const id = "01939a00-0000-7000-8000-0000000000a1";
const saved = { id: "saved", queued_at: 123456, state: "unconfirmed", attempts: 1 };
async function setup() {
  const session = citizenSession("https://example.org", {
    proof: () => id, write: jest.fn(), remove: jest.fn(),
    read: () => Promise.resolve(JSON.stringify({ access_token: "fixture", expires_at: "2099-01-01T00:00:00Z" })),
  }, () => Promise.resolve(Response.json({ preferred_language: "ar", phone_verified_at: null })));
  await session.restore();
  return render(<Help session={session} locale={locale} close={jest.fn()} />);
}
beforeEach(() => {
  jest.clearAllMocks();
  mockPhotos.mockReset();
  mockFix.mockReset();
  for (const method of Object.values(mockQueue)) method.mockReset();
});

test("denied location allows manual Arabic coordinates, validation and one explicit saved retry", async () => {
  mockFix.mockResolvedValue(null);
  mockQueue.list.mockResolvedValueOnce([]).mockResolvedValueOnce([saved]).mockResolvedValueOnce([{ ...saved, state: "confirmed" }]);
  mockQueue.enqueue.mockResolvedValue("saved");
  const view = await setup();
  await fireEvent.press(await view.findByText(t("sosLocate")));
  await view.findByText(t("sosManual"));
  await fireEvent.press(view.getByText(t("INJURED")));
  for (const [key, value] of [["latitude", "٣٠"], ["longitude", "٣١"], ["sosAccuracy", "٢٫٥"], ["helpCount", "٥٠١"]] as const) {
    await fireEvent.changeText(view.getByLabelText(t(key)), value);
  }
  await fireEvent.press(view.getByText(t("helpSend")));
  await view.findByText(t("invalidField"));
  expect(mockQueue.enqueue).not.toHaveBeenCalled();
  await fireEvent.changeText(view.getByLabelText(t("helpCount")), "٢");
  await fireEvent.press(view.getByText(t("helpSend")));
  await view.findByText(t("helpUnknown"));
  expect(mockQueue.enqueue).toHaveBeenCalledWith("citizen." + id, "citizen.help", "", {
    location: { lat: 30, lon: 31 }, location_accuracy_m: 2.5, request_type: "INJURED", description: null, people_count: 2,
  });
  expect(view.queryByText(t("helpReceipt"))).toBeNull();
  await fireEvent.press(view.getByText(t("helpRetry")));
  await view.findByText(t("helpReceipt"));
  expect(mockQueue.enqueue).toHaveBeenCalledTimes(1);
  expect(mockQueue.sendHelp).toHaveBeenCalledTimes(2);
  expect(mockQueue.retry).toHaveBeenCalledWith("citizen." + id, "saved");
});

test("expired submissions require explicit removal and cannot be retried", async () => {
  mockQueue.list.mockResolvedValueOnce([{ ...saved, state: "expired" }]).mockResolvedValueOnce([]);
  const view = await setup();
  await view.findByText(t("helpReview"));
  expect(view.queryByText(t("helpRetry"))).toBeNull();
  await fireEvent.press(view.getByText(t("helpDiscard")));
  expect(mockQueue.discard).not.toHaveBeenCalled();
  await fireEvent.press(view.getByText(t("continueAction")));
  expect(mockQueue.discard).toHaveBeenCalledWith("citizen." + id, "saved");
  await view.findByText(t("helpSend"));
  expect(mockQueue.sendHelp).not.toHaveBeenCalled();
});

afterEach(() => { jest.restoreAllMocks(); });

test.each([true, false])("a deferred fix survives the permission prompt only with renewed access (%s)", async allowed => {
  const listeners = new Set<(state: AppStateStatus) => void>();
  jest.spyOn(AppState, "addEventListener").mockImplementation((event, listener) => {
    if (event === "change") listeners.add(listener);
    return { remove: () => { listeners.delete(listener); } };
  });
  const change = (state: AppStateStatus) => act(() => { for (const listener of listeners) listener(state); });
  const fix = Promise.withResolvers<Awaited<ReturnType<typeof mockFix>>>();
  const refresh = Promise.withResolvers<Response>();
  const profile = () => Response.json({ preferred_language: "ar", phone_verified_at: null });
  let first = true;
  const session = citizenSession("https://example.org", {
    proof: () => id, write: jest.fn(), remove: () => Promise.resolve(),
    read: () => Promise.resolve(JSON.stringify({ access_token: "fixture", expires_at: "2099-01-01T00:00:00Z" })),
  }, () => {
    if (!first) return refresh.promise;
    first = false;
    return Promise.resolve(profile());
  });
  mockQueue.list.mockResolvedValue([]);
  mockFix.mockReturnValue(fix.promise);
  const view = await render(<Citizen session={session} locale={locale} leave={jest.fn()} />);
  await fireEvent.press(await view.findByText(t("helpStart")));
  await fireEvent.changeText(await view.findByLabelText(t("helpNotes")), "عند الباب");
  await fireEvent.press(view.getByText(t("sosLocate")));
  await change("inactive");
  expect(view.queryByLabelText(t("helpNotes"))).toBeNull();
  await change("active");
  await act(() => { fix.resolve({ lat: 30, lon: 31, accuracy: 4, timestamp: Date.now() }); });
  expect(view.queryByText(t("helpSend"))).toBeNull();
  await act(() => { refresh.resolve(allowed ? profile() : new Response(null, { status: 401 })); });
  if (allowed) {
    await view.findByDisplayValue("عند الباب");
    expect(view.getByDisplayValue("30")).toBeTruthy();
    expect(view.getByDisplayValue("31")).toBeTruthy();
  } else {
    await view.findByLabelText(t("citizenPhone"));
    expect(view.queryByDisplayValue("عند الباب", { includeHiddenElements: true })).toBeNull();
  }
  expect(mockQueue.enqueue).not.toHaveBeenCalled();
});

test.each(["ACCEPTED", "VERIFYING"])("a %s citizen photo requires explicit attachment before enqueue", async status => {
  const media = "01939a00-0000-7000-8000-0000000000c2";
  const origin = "https://storage.example";
  const expires_at = "2099-01-01T00:00:00Z";
  const session = citizenSession("https://example.org", {
    proof: () => id, write: jest.fn(), remove: jest.fn(),
    read: () => Promise.resolve(JSON.stringify({ access_token: "fixture", expires_at })),
  }, request => {
    const path = new URL(request.url).pathname;
    if (path.endsWith("/me")) return Promise.resolve(Response.json({ preferred_language: "ar", phone_verified_at: null }));
    if (path.endsWith("/complete")) return Promise.resolve(Response.json({ intent_id: media, status_url: "/status" }));
    if (request.method === "GET") return Promise.resolve(Response.json({
      status, intent_id: media, result_id: status === "ACCEPTED" ? media : null, reject_code: null, expires_at,
    }));
    return Promise.resolve(Response.json({ intent_id: media, expires_at, part_size: null,
      put_urls: [origin + "/bucket/quarantine/" + id + "?X-Amz-Signature=test"] }));
  });
  await session.restore();
  const api = session.requests().photos(origin, () => Promise.resolve(new Response(null)));
  mockPhotos.mockReturnValue({ api, pick: () => Promise.resolve(api.draft({ type: "image/jpeg", bytes: new ArrayBuffer(4) }, id, media)) });
  mockQueue.list.mockResolvedValueOnce([]).mockResolvedValueOnce([saved]);
  mockQueue.enqueue.mockResolvedValue("saved");
  const view = await render(<Help session={session} locale={locale} close={jest.fn()} />);
  await fireEvent.press(await view.findByText(t("sosPhotoPick")));
  await view.findByText(t(status === "ACCEPTED" ? "uploadAccepted" : "uploadChecking"));
  if (status === "ACCEPTED") await fireEvent.press(view.getByText(t("helpPhotoAttach")));
  else expect(view.queryByText(t("helpPhotoAttach"))).toBeNull();
  await fireEvent.press(view.getByText(t("MEDICAL")));
  for (const [key, value] of [["latitude", "30"], ["longitude", "31"], ["sosAccuracy", "10"]] as const) {
    await fireEvent.changeText(view.getByLabelText(t(key)), value);
  }
  await fireEvent.press(view.getByText(t("helpSend")));
  await view.findByText(t("helpUnknown"));
  expect(mockQueue.enqueue).toHaveBeenCalledWith("citizen." + id, "citizen.help", "", {
    request_type: "MEDICAL", location: { lat: 30, lon: 31 }, location_accuracy_m: 10, people_count: null, description: null,
    ...(status === "ACCEPTED" ? { media_ids: [media] } : {}),
  });
});
