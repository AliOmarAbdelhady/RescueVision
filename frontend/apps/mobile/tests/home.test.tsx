import { render } from "@testing-library/react-native";
import Home from "../app/index";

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
