import { render } from "@testing-library/react-native";
import { decodeAppearance } from "../src/appearance";
import Home from "../app/index";

// Jest has no native animation runtime. Render the real image without its entry animation.
jest.mock("react-native-reanimated", () => ({
  __esModule: true,
  default: { Image: jest.requireActual<typeof import("react-native")>("react-native").Image },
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
