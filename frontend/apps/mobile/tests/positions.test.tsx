import { act, fireEvent, render, waitFor } from "@testing-library/react-native";
import { AppState } from "react-native";
import { gateway } from "@rescuevision/api";
import { language } from "@rescuevision/i18n";
import { SharePosition } from "../src/features/tracking/share";

const mockFix = jest.fn<ReturnType<typeof import("../src/services/location").foregroundFix>, []>();
const mockPermission = jest.fn<Promise<boolean>, []>();
const mockQueue = { list: jest.fn(), enqueue: jest.fn(), sharePosition: jest.fn() };
jest.mock("../src/features/services", () => ({
  deviceQueue: () => Promise.resolve(mockQueue), foregroundFix: () => mockFix(), mayShare: () => mockPermission(),
}));
const actor = "01939a00-0000-7000-8000-000000000004";
const incident = "01939a00-0000-7000-8000-0000000000f1";
const locale = language("ar");
const { t } = locale;
const fix = { lat: 30, lon: 31, accuracy: 13, timestamp: Date.now() };
const row = { operation: "positions.submit", incident, queued_at: fix.timestamp, state: "confirmed" };
const client = gateway({ baseUrl: "https://api.example", send: () => Promise.reject(new Error("unexpected")) });
const initial = AppState.currentState;
beforeEach(() => {
  AppState.currentState = "active";
  jest.clearAllMocks();
  mockQueue.list.mockResolvedValue([]);
  mockQueue.enqueue.mockResolvedValue(incident);
  mockQueue.sharePosition.mockResolvedValue("idle");
  mockPermission.mockResolvedValue(true);
  mockFix.mockResolvedValue(fix);
});
afterEach(() => { AppState.currentState = initial; });
async function setup() {
  const view = await render(<SharePosition client={client} actor={actor} incident={incident} locale={locale} saving={jest.fn()} />);
  await waitFor(() => { expect(view.queryByText(t("loading"))).toBeNull(); });
  return view;
}

test("only a confirmed foreground measurement is saved and sent", async () => {
  const view = await setup();
  expect(mockFix).not.toHaveBeenCalled();
  await fireEvent.press(view.getByText(t("positionMeasureNow")));
  expect(mockQueue.enqueue).not.toHaveBeenCalled();
  mockQueue.list.mockResolvedValue([row]);
  await fireEvent.press(await view.findByText(t("positionSend")));
  expect(mockQueue.enqueue).toHaveBeenCalledWith(actor, "positions.submit", incident, {
    positions: [{ geom: { lat: 30, lon: 31 }, recorded_at: new Date(fix.timestamp).toISOString(), accuracy_m: 13 }],
  });
  expect(mockQueue.sharePosition).toHaveBeenCalledTimes(1);
  expect(await view.findByText(new RegExp(t("positionAccepted")))).toBeTruthy();
});

test("withdrawing permission between measurement and confirmation discards the fix", async () => {
  const view = await setup();
  await fireEvent.press(view.getByText(t("positionMeasureNow")));
  mockPermission.mockResolvedValue(false);
  await fireEvent.press(await view.findByText(t("positionSend")));
  expect(await view.findByText(t("positionDenied"))).toBeTruthy();
  expect(view.queryByText(t("positionSend"))).toBeNull();
  expect(mockQueue.enqueue).not.toHaveBeenCalled();
  expect(mockQueue.sharePosition).not.toHaveBeenCalled();
});

test("losing incident scope during a permission check never starts a send", async () => {
  const check = Promise.withResolvers<boolean>();
  mockPermission.mockReturnValue(check.promise);
  const view = await setup();
  await fireEvent.press(view.getByText(t("positionMeasureNow")));
  await fireEvent.press(await view.findByText(t("positionSend")));
  await waitFor(() => { expect(mockPermission).toHaveBeenCalled(); });
  await view.unmount();
  await act(async () => { check.resolve(true); await check.promise; });
  expect(mockQueue.enqueue).not.toHaveBeenCalled();
  expect(mockQueue.sharePosition).not.toHaveBeenCalled();
});

test("pending work waits for an explicit retry and a fresh permission check", async () => {
  mockQueue.list.mockResolvedValue([{ ...row, state: "unconfirmed" }]);
  const view = await setup();
  expect(mockQueue.sharePosition).not.toHaveBeenCalled();
  await fireEvent.press(view.getByText(t("positionRetry")));
  expect(mockPermission).toHaveBeenCalled();
  expect(mockQueue.enqueue).not.toHaveBeenCalled();
  expect(mockQueue.sharePosition).toHaveBeenCalledTimes(1);
});

test("an expired position cannot be sent as a fresh measurement", async () => {
  mockFix.mockResolvedValue({ ...fix, timestamp: Date.now() - 301000 });
  const view = await setup();
  await fireEvent.press(view.getByText(t("positionMeasureNow")));
  expect(view.queryByText(t("positionSend"))).toBeNull();
  expect(await view.findByText(t("positionStale"))).toBeTruthy();
  expect(mockQueue.enqueue).not.toHaveBeenCalled();
});

test("an older review cannot hide a pending position or become its retry target", async () => {
  mockQueue.list.mockResolvedValue([
    { ...row, id: "old", state: "review", queued_at: 1000 },
    { ...row, id: "pending", state: "unconfirmed", queued_at: 2000 },
  ]);
  const view = await setup();
  expect(view.queryByText(t("positionMeasureNow"))).toBeNull();
  await fireEvent.press(view.getByText(t("positionRetry")));
  expect(mockQueue.sharePosition).toHaveBeenCalledWith(client, actor, incident, "pending", expect.any(AbortSignal));
});
