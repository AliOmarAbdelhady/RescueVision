import { act, fireEvent, render } from "@testing-library/react-native";
import { AppState, type AppStateStatus } from "react-native";
import { ApiError, gateway, type StaffSession } from "@rescuevision/api";
import { language } from "@rescuevision/i18n";
import { Staff } from "../src/features/auth/staff";

const mockQueue = { pending: jest.fn(() => 0), purge: jest.fn(), drain: jest.fn() };
jest.mock("../src/features/services", () => ({
  watchInbox: () => jest.fn(), deviceQueue: () => Promise.resolve(mockQueue),
}));
// The boxes finish one short turn before the next page.
const slow = { timeout: 4000 };
const locale = language("ar");
const { t } = locale;
const user = { id: "01939a00-0000-7000-8000-000000000002", email: "staff@example.org",
  full_name: "Test", phone: null, mfa_enabled: false, permissions: [], role_code: "COMMANDER", agency: null };
const codes = Array.from({ length: 10 }, (_, n) => String(n).padStart(16, "0"));
const secret = "A".repeat(32);
const listeners = new Set<(state: AppStateStatus) => void>();
beforeEach(() => {
  jest.spyOn(AppState, "addEventListener").mockImplementation((event, listen) => {
    if (event === "change") listeners.add(listen);
    return { remove: () => { listeners.delete(listen); } };
  });
});
afterEach(() => { jest.restoreAllMocks(); listeners.clear(); });
function change(state: AppStateStatus) {
  return act(() => { for (const listener of listeners) listener(state); });
}

function setup() {
  const seen: string[] = [];
  const verify = jest.fn(() => Promise.resolve(user));
  const cancel = jest.fn();
  const session: StaffSession = {
    adopt: jest.fn(), registered: () => false, setDevice: jest.fn(), queueActor: () => user.id,
    restore: jest.fn(() => Promise.resolve(null)),
    refreshProfile: jest.fn(() => Promise.resolve({ ...user, mfa_enabled: true })),
    logout: jest.fn(() => Promise.resolve()), login: jest.fn(),
    begin: () => Promise.resolve({ kind: "challenge" as const, verify, cancel }),
    client: gateway({ baseUrl: "https://api.example", send: request => {
      seen.push(new URL(request.url).pathname);
      return Promise.resolve(Response.json(request.url.endsWith("/enroll") ?
        { provisioning_uri: "otpauth://totp/test?secret=" + secret } :
        request.url.endsWith("/confirm") ? { recovery_codes: codes } : { items: [], next_cursor: null }));
    } }),
  };
  return { session, verify, seen };
}
async function login(session: StaffSession) {
  const view = await render(<Staff session={session} locale={locale} />);
  await fireEvent.changeText(await view.findByLabelText(t("email")), user.email);
  await fireEvent.changeText(view.getByLabelText(t("password")), "example");
  await fireEvent.press(view.getByText(t("login")));
  await view.findByLabelText(t("mfaTotp"));
  return view;
}

test("background hides proof and setup, enrollment never starts protected reads before a fresh profile", async () => {
  const { session, verify, seen } = setup();
  const refreshed = Promise.withResolvers<typeof user>();
  jest.mocked(session.refreshProfile).mockReturnValueOnce(refreshed.promise);
  const view = await login(session);
  await change("background");
  expect(view.queryByLabelText(t("mfaTotp"))).toBeNull();
  await change("active");
  await fireEvent.changeText(view.getByLabelText(t("mfaTotp")), "١٢٣٤٥٦");
  expect(verify).toHaveBeenCalledWith("TOTP", "123456");
  await fireEvent.press(await view.findByText(t("mfaStart"), undefined, slow));
  await view.findByText(secret);
  await change("background");
  expect(view.queryByText(secret)).toBeNull();
  await change("active");
  await fireEvent.changeText(view.getByLabelText(t("mfaTotp")), "123456");
  await view.findByText("0000000000000009", undefined, slow);
  expect(seen).toEqual(["/api/v1/me/mfa/enroll", "/api/v1/me/mfa/confirm"]);
  expect(session.refreshProfile).not.toHaveBeenCalled();
  await fireEvent.press(view.getByText(t("mfaSaved")));
  expect(session.refreshProfile).toHaveBeenCalledTimes(1);
  expect(view.queryByText(t("notifications"))).toBeNull();
  expect(view.queryByText(t("myMissions"))).toBeNull();
  expect(seen).toEqual(["/api/v1/me/mfa/enroll", "/api/v1/me/mfa/confirm"]);
  await act(() => { refreshed.resolve({ ...user, mfa_enabled: true }); });
  await view.findByText(t("inboxEmpty"));
  await view.findByText(t("noRecords"));
  expect(view.getByRole("header", { name: t("notifications") })).toBeTruthy();
  expect(view.getByRole("header", { name: t("myMissions") })).toBeTruthy();
  expect(seen).toContain("/api/v1/me/notifications");
  expect(seen).toContain("/api/v1/me/missions");
  expect(view.queryByText(secret)).toBeNull();
  expect(session.refreshProfile).toHaveBeenCalledTimes(1);
  expect(view.queryByText("0000000000000009")).toBeNull();
});

test("expired recovery challenges return to a fresh login", async () => {
  const { session, verify } = setup();
  verify.mockRejectedValueOnce(new ApiError(401, "invalid_token"));
  const view = await login(session);
  await fireEvent.press(view.getByText(t("mfaUseRecovery")));
  await fireEvent.changeText(view.getByLabelText(t("mfaRecovery")), "0123456789abcdef");
  await fireEvent.press(view.getByText(t("mfaVerify")));
  await view.findByText(t("mfaRestart"));
  expect(view.getByLabelText(t("email")).props.value).toBe("");
  expect(verify).toHaveBeenCalledTimes(1);
  expect(session.refreshProfile).not.toHaveBeenCalled();
});

test("restart restores a restricted profile, logout clears setup and still checks pending work", async () => {
  const { session, seen } = setup();
  session.restore = () => Promise.resolve(user);
  const view = await render(<Staff session={session} locale={locale} />);
  await fireEvent.press(await view.findByText(t("mfaStart")));
  await view.findByText(secret);
  await fireEvent.press(view.getByText(t("logout")));
  await view.findByText(t("login"));
  expect(view.queryByText(secret)).toBeNull();
  expect(mockQueue.pending).toHaveBeenCalledWith(user.id);
  expect(mockQueue.drain).not.toHaveBeenCalled();
  expect(session.logout).toHaveBeenCalledTimes(1);
  expect(seen).toEqual(["/api/v1/me/mfa/enroll"]);
});

test("a refused code is sent once, survives the background and its reason stays above the sign-in form", async () => {
  const { session, verify } = setup();
  const answer = Promise.withResolvers<typeof user>();
  verify.mockReturnValueOnce(answer.promise);
  const view = await login(session);
  const field = view.getByLabelText(t("mfaTotp"));
  await fireEvent.changeText(field, "123456");
  await fireEvent.changeText(field, "123456");
  await change("background");
  expect(view.queryByLabelText(t("mfaTotp"))).toBeNull();
  await change("active");
  expect(view.getByLabelText(t("mfaTotp")).props.value).toBe("123456");
  await act(() => { answer.reject(new ApiError(401, "invalid_token")); });
  await view.findByText(t("codeWrong") + " " + t("mfaRestart"), undefined, slow);
  await view.findByLabelText(t("password"), undefined, slow);
  expect(view.getByText(t("codeWrong"))).toBeTruthy();
  expect(view.getByText(t("mfaRestart"))).toBeTruthy();
  expect(verify).toHaveBeenCalledTimes(1);
});

test("no connection is not a wrong code", async () => {
  const { session, verify } = setup();
  verify.mockRejectedValueOnce(new TypeError("Network request failed"));
  const view = await login(session);
  await fireEvent.changeText(view.getByLabelText(t("mfaTotp")), "123456");
  await view.findByText(t("codeUnreachable"), undefined, slow);
  expect(view.queryByText(t("codeWrong") + " " + t("mfaRestart"))).toBeNull();
  await view.findByLabelText(t("password"), undefined, slow);
});
