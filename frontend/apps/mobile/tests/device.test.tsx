import { act, fireEvent, render } from "@testing-library/react-native";
import { ApiError, gateway, type Registration, type StaffSession } from "@rescuevision/api";
import { language } from "@rescuevision/i18n";
import { Device } from "../src/features/inbox/device";

const mockPermission = jest.fn<Promise<Registration | null>, []>();
jest.mock("../src/features/services", () => ({ requestDevice: () => mockPermission() }));
const locale = language("ar");
const { t } = locale;
const input = { platform: "IOS", token: "native", key: "01939a00-0000-7000-8000-000000000003" } as const;

async function setup() {
  let saved = false;
  const setDevice = jest.fn((_owner: string, value?: Registration) => {
    saved = Boolean(value);
    return Promise.resolve();
  });
  const session: StaffSession = {
    adopt: jest.fn(), begin: jest.fn(), login: jest.fn(), restore: jest.fn(), logout: jest.fn(), refreshProfile: jest.fn(), queueActor: jest.fn(),
    registered: () => saved, setDevice, client: gateway({ baseUrl: "https://api.example", send: jest.fn() }),
  };
  const view = await render(<Device session={session} actor="actor" locale={locale} lock={jest.fn()} />);
  return { view, setDevice };
}

test("registration needs consent and can be removed without another permission request", async () => {
  mockPermission.mockResolvedValueOnce(null).mockResolvedValueOnce(input);
  const { view, setDevice } = await setup();
  expect(mockPermission).not.toHaveBeenCalled();
  await fireEvent.press(view.getByText(t("deviceAdd")));
  expect(await view.findByText(t("deviceDenied"))).toBeTruthy();
  expect(setDevice).not.toHaveBeenCalled();
  await fireEvent.press(view.getByText(t("deviceAdd")));
  expect(await view.findByText(t("deviceSaved"))).toBeTruthy();
  expect(setDevice).toHaveBeenCalledWith("actor", input);
  await fireEvent.press(view.getByText(t("deviceRemove")));
  expect(await view.findByText(t("deviceOff"))).toBeTruthy();
  expect(mockPermission).toHaveBeenCalledTimes(2);
});

test("a late native token cannot register after leaving the account", async () => {
  const token = Promise.withResolvers<Registration>();
  mockPermission.mockReturnValueOnce(token.promise);
  const { view, setDevice } = await setup();
  await fireEvent.press(view.getByText(t("deviceAdd")));
  await view.unmount();
  await act(async () => { token.resolve(input); await token.promise; });
  expect(setDevice).not.toHaveBeenCalled();
});

test("the catalogued device conflict stays visible without claiming registration", async () => {
  mockPermission.mockResolvedValueOnce(input);
  const { view, setDevice } = await setup();
  setDevice.mockRejectedValueOnce(new ApiError(409, "device_unavailable"));
  await fireEvent.press(view.getByText(t("deviceAdd")));
  expect(await view.findByText(t("errors.device_unavailable"))).toBeTruthy();
  expect(view.queryByText(t("deviceSaved"))).toBeNull();
});

test("a release without push credentials has no registration prompt", async () => {
  const previous: unknown = process.env.EXPO_PUBLIC_PUSH_ENABLED;
  process.env.EXPO_PUBLIC_PUSH_ENABLED = "false";
  try {
    const { view } = await setup();
    expect(view.queryByText(t("deviceAdd"))).toBeNull();
  } finally {
    if (typeof previous !== "string") delete process.env.EXPO_PUBLIC_PUSH_ENABLED;
    else process.env.EXPO_PUBLIC_PUSH_ENABLED = previous;
  }
});
