import { render } from "@testing-library/react-native";
import Home from "../app/index";

jest.mock("expo-localization", () => ({
  useLocales: () => [{ languageTag: "ar-EG" }],
}));

test("the native header uses the device language", () => {
  expect(render(<Home />).getByRole("header", { name: "رؤية الإنقاذ" })).toBeTruthy();
});
