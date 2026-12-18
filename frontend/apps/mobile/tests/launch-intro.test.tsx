import { fireEvent, render, waitFor } from "@testing-library/react-native";
import { language } from "@rescuevision/i18n";
import { introTiming, LaunchIntro, wordmarkPieces } from "../src/launch-intro";

// Jest has no native animation runtime. Render the real views without their motion.
let mockReduced = false;
jest.mock("react-native-reanimated", () => {
  const native = jest.requireActual<typeof import("react-native")>("react-native");
  class Keyframe {
    duration() { return this; }
    delay() { return this; }
  }
  return {
    __esModule: true,
    default: { View: native.View, Text: native.Text },
    Easing: { bezier: () => () => 0 },
    Keyframe,
    useReducedMotion: () => mockReduced,
  };
});

const mockHide = jest.fn(() => Promise.resolve());
jest.mock("expo-splash-screen", () => ({ hideAsync: () => mockHide() }));

afterEach(() => {
  mockReduced = false;
  mockHide.mockClear();
});

test("the Latin wordmark rises letter by letter in the brand tones", () => {
  const pieces = wordmarkPieces(language("en"));
  expect(pieces.map(piece => piece.text).join("")).toBe("RescueVision");
  expect(pieces.filter(piece => piece.tone === "fg").map(piece => piece.text).join("")).toBe("Rescue");
  expect(pieces.filter(piece => piece.tone === "wordmark").map(piece => piece.text).join("")).toBe("Vision");
});

test("the Arabic wordmark keeps whole words so its letters stay joined", () => {
  expect(wordmarkPieces(language("ar"))).toEqual([
    { text: "رؤية", tone: "fg" },
    { text: "الإنقاذ", tone: "wordmark" },
  ]);
});

test.each(["en", "ar"])("the %s intro hides the native splash and a tap ends it once", async tag => {
  const locale = language(tag);
  const done = jest.fn();
  const view = await render(<LaunchIntro locale={locale} done={done} />);
  const intro = view.getByRole("button", { name: locale.t("appName") });
  expect(intro.props.accessibilityHint).toBe(locale.t("skipIntro"));
  await fireEvent(intro, "layout", { nativeEvent: { layout: { x: 0, y: 0, width: 390, height: 844 } } });
  expect(mockHide).toHaveBeenCalledTimes(1);
  await fireEvent.press(intro);
  await fireEvent.press(intro);
  expect(done).toHaveBeenCalledTimes(1);
});

test.each([
  [false, introTiming.full.exit],
  [true, introTiming.reduced.exit],
])("with reduced motion %s the intro hands over to the app on its own", async (reduced, exit) => {
  mockReduced = reduced;
  const done = jest.fn();
  const started = Date.now();
  await render(<LaunchIntro locale={language("en")} done={done} />);
  expect(done).not.toHaveBeenCalled();
  await waitFor(() => { expect(done).toHaveBeenCalledTimes(1); }, { timeout: exit + 1000 });
  expect(Date.now() - started).toBeGreaterThanOrEqual(exit - 50);
});
