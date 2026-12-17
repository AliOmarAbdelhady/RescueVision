import { act, fireEvent, render } from "@testing-library/react-native";
import { AppState, type AppStateStatus } from "react-native";
import { ApiError, type CitizenSession } from "@rescuevision/api";
import { language } from "@rescuevision/i18n";
import { Citizen } from "../src/features/auth/citizen";

const locale = language("ar");
const { t } = locale;
const profile = { preferred_language: "ar", phone_verified_at: "2026-12-15T09:00:00Z" } as const;
const expiry = () => new Date(Date.now() + 60000).toISOString();
function setup(overrides: Partial<CitizenSession> = {}) {
  const verify = jest.fn(() => Promise.resolve(profile));
  const request = jest.fn(() => Promise.resolve(verify));
  const logout = jest.fn(() => Promise.resolve());
  const session: CitizenSession = {
    requests: jest.fn(), restore: () => Promise.resolve(null), request,
    profile: () => Promise.resolve(profile), expiresAt: () => undefined, logout,
    preference: jest.fn(preferred_language => Promise.resolve({ ...profile, preferred_language })), ...overrides,
  };
  const leave = jest.fn();
  return { request, logout, verify, leave, screen: render(<Citizen session={session} locale={locale} leave={leave} />) };
}
afterEach(() => { jest.restoreAllMocks(); });

test("Arabic digits, independent account, language preference and logout", async () => {
  const { request, logout, screen, verify, leave } = setup();
  const view = await screen;
  await fireEvent.changeText(await view.findByLabelText(t("citizenPhone")), "+٢٠١٠٠٠٠٠٠٠٠١");
  await fireEvent.press(view.getByText(t("citizenSend")));
  expect(request).toHaveBeenCalledWith("+201000000001", "ar");
  await fireEvent.changeText(await view.findByLabelText(t("citizenCode")), "٠٠١٢٣٤");
  await fireEvent.press(view.getByText(t("mfaVerify")));
  await view.findByText(t("citizenVerified"));
  expect(verify).toHaveBeenCalledWith("001234");
  expect(view.queryByDisplayValue("001234")).toBeNull();
  await fireEvent.press(view.getByText(t("language")));
  const en = language("en").t;
  await fireEvent.press(await view.findByText(en("logout")));
  expect(logout).toHaveBeenCalledTimes(1);
  await fireEvent.press(await view.findByText(en("staffEntry")));
  expect(leave).toHaveBeenCalledTimes(1);
});

test.each(["citizen_blocked", "citizen_registration_owner_required", "invalid_token"] as const)(
  "no profile or proof retained on %s", async code => {
    const { screen } = setup({ request: () => Promise.resolve(() => Promise.reject(new ApiError(code === "invalid_token" ? 401 : 403, code))) });
    const view = await screen;
    await fireEvent.changeText(await view.findByLabelText(t("citizenPhone")), "+201000000001");
    await fireEvent.press(view.getByText(t("citizenSend")));
    await fireEvent.changeText(await view.findByLabelText(t("citizenCode")), "123456");
    await fireEvent.press(view.getByText(t("mfaVerify")));
    await view.findByText(t(`errors.${code}`));
    expect(view.queryByDisplayValue("123456")).toBeNull();
    expect(view.queryByText(t("citizenProfile"))).toBeNull();
  });

test("foreground authorization loss removes the account and requires new proof", async () => {
  const listeners = new Set<(state: AppStateStatus) => void>();
  jest.spyOn(AppState, "addEventListener").mockImplementation((event, listener) => {
    if (event === "change") listeners.add(listener);
    return { remove: () => { listeners.delete(listener); } };
  });
  let active = true;
  const { screen } = setup({ restore: () => Promise.resolve(profile), expiresAt: () => active ? expiry() : undefined,
    profile: () => { active = false; return Promise.reject(new ApiError(401, "unauthenticated")); } });
  const view = await screen;
  await view.findByText(t("citizenProfile"));
  await act(() => { for (const listener of listeners) listener("background"); });
  expect(view.queryByText(t("citizenProfile"))).toBeNull();
  await act(() => { for (const listener of listeners) listener("active"); });
  await view.findByText(t("errors.unauthenticated"));
  expect(view.getByLabelText(t("citizenPhone"))).toBeTruthy();
});

test("invalid phone stays local and a failed SMS send leaves the phone editable", async () => {
  const request = jest.fn(() => Promise.reject(new ApiError(503, "otp_unavailable")));
  const { screen } = setup({ request });
  const view = await screen;
  const field = await view.findByLabelText(t("citizenPhone"));
  await fireEvent.changeText(field, "123");
  await fireEvent.press(view.getByText(t("citizenSend")));
  await view.findByText(t("invalidField"));
  expect(request).not.toHaveBeenCalled();
  await fireEvent.changeText(field, "+201000000001");
  await fireEvent.press(view.getByText(t("citizenSend")));
  await view.findByText(t("errors.otp_unavailable"));
  expect(view.getByDisplayValue("+201000000001")).toBeTruthy();
  expect(view.queryByLabelText(t("citizenCode"))).toBeNull();
});

test("pending help requires explicit discard and never purges another proof", async () => {
  const logout = jest.fn(() => Promise.resolve());
  const local = { proof: () => "first", pending: () => Promise.resolve(true), discard: jest.fn(() => Promise.resolve()) };
  const session: CitizenSession = {
    requests: jest.fn(), restore: () => Promise.resolve(profile), request: jest.fn(), logout, profile: jest.fn(), expiresAt: expiry, preference: jest.fn(),
  };
  const view = await render(<Citizen session={session} locale={locale} local={local} leave={jest.fn()} />);
  await fireEvent.press(await view.findByText(t("logout")));
  await view.findByText(t("helpPurgeWarning"));
  expect(logout).not.toHaveBeenCalled();
  await fireEvent.press(view.getByText(t("cancel")));
  expect(local.discard).not.toHaveBeenCalled();
  await fireEvent.press(await view.findByText(t("logout")));
  await fireEvent.press(await view.findByText(t("helpPurge")));
  expect(logout).toHaveBeenCalledTimes(1);
  expect(local.discard).toHaveBeenCalledWith("first");
});
