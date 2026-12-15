import { fireEvent, render } from "@testing-library/react-native";
import { citizenSession } from "@rescuevision/api";
import { language } from "@rescuevision/i18n";
import { Help } from "../src/features/citizen/help";

const mockQueue = { list: jest.fn(), enqueue: jest.fn(), sendHelp: jest.fn(), retry: jest.fn(), discard: jest.fn() };
const mockFix = jest.fn<ReturnType<typeof import("../src/services/location").foregroundFix>, []>();
jest.mock("../src/features/services", () => ({
  deviceQueue: () => Promise.resolve(mockQueue), foregroundFix: () => mockFix(),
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
beforeEach(() => { jest.resetAllMocks(); });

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
