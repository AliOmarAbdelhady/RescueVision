import { fireEvent, render } from "@testing-library/react-native";
import { language } from "@rescuevision/i18n";
import { AppearanceSettings, decodeAppearance, encodeAppearance } from "../src/appearance";
import Home from "../app/index";

// Jest has no native animation runtime. Render the real view without its entry animation.
jest.mock("react-native-reanimated", () => ({
  __esModule: true,
  Keyframe: class { duration() { return this; } },
  default: { View: jest.requireActual<typeof import("react-native")>("react-native").View },
}));

let mockLanguageTag = "ar-EG";
jest.mock("expo-localization", () => ({
  useLocales: () => [{ languageTag: mockLanguageTag }],
}));

test.each([
  ["ar-EG", "رؤية الإنقاذ"],
  ["en-US", "RescueVision"],
])("the native header uses %s", async (tag, name) => {
  mockLanguageTag = tag;
  const view = await render(<Home />);
  expect(view.getByRole("header", { name })).toBeTruthy();
});

test("appearance restores only light mode and ignores legacy wallpapers", () => {
  expect(decodeAppearance(null)).toEqual({ light: false });
  expect(decodeAppearance("light.drone")).toEqual({ light: true });
  expect(decodeAppearance("dark.unknown")).toEqual({ light: false });
});

test("field preferences round-trip independently and ignore unknown options", () => {
  const preferences = { light: true, plain: true, solid: true, still: true };
  expect(decodeAppearance(encodeAppearance(preferences))).toEqual(preferences);
  expect(decodeAppearance("dark.v2.still.unknown")).toEqual({ light: false, still: true });
  expect(decodeAppearance("light.still")).toEqual({ light: true });
});

test.each(["ar", "en"])("the %s settings sheet respects accessibility overrides", async tag => {
  const locale = language(tag);
  const { t } = locale;
  const select = jest.fn();
  const close = jest.fn();
  const props = { locale, select, close, visible: true, appearance: { light: false }, busy: false, failed: false,
    systemReduced: true, systemSolid: true, reduced: true, opaque: true, scenesOff: true };
  const view = await render(<AppearanceSettings {...props} />);
  expect(view.getByRole("radio", { name: t("darkMode"), checked: true })).toBeTruthy();
  await fireEvent.press(view.getByRole("radio", { name: t("lightMode"), checked: false }));
  expect(select).toHaveBeenCalledWith({ light: true });
  expect(view.getByText(t("fieldSystemPreference"))).toBeTruthy();
  for (const key of ["fieldGlass", "fieldMotion", "fieldScenes"] as const) {
    expect(view.getByLabelText(t(key))).toBeDisabled();
  }
  await view.rerender(<AppearanceSettings {...props} systemSolid={false} systemReduced={false}
    reduced={false} opaque={false} scenesOff={false} />);
  await fireEvent.press(view.getByText(t("fieldGlass")));
  expect(select).toHaveBeenLastCalledWith({ light: false, solid: true });
  await fireEvent(view.getByLabelText(t("fieldGlass")), "change", { nativeEvent: { value: false } });
  expect(select).toHaveBeenCalledWith({ light: false, solid: true });
  await fireEvent(view.getByLabelText(t("fieldMotion")), "change", { nativeEvent: { value: false } });
  expect(select).toHaveBeenCalledWith({ light: false, still: true });
  await fireEvent(view.getByLabelText(t("fieldScenes")), "change", { nativeEvent: { value: false } });
  expect(select).toHaveBeenCalledWith({ light: false, plain: true });
  await fireEvent.press(view.getByRole("button", { name: t("closeSettings") }));
  expect(close).toHaveBeenCalledTimes(1);
});
