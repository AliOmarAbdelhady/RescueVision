// @vitest-environment jsdom
import { fireEvent, render } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { Home } from "./home";

test("the entry heading follows the browser language", () => {
  vi.spyOn(navigator, "language", "get").mockReturnValue("ar-EG");
  const view = render(<Home />);
  expect(view.getByRole("heading").textContent).toBe("رؤية الإنقاذ");
  fireEvent.click(view.getByRole("button"));
  expect(document.documentElement.dir).toBe("ltr");
  expect(document.title).toBe("RescueVision");
  fireEvent.click(view.getByRole("button"));
  expect(document.documentElement.dir).toBe("rtl");
  vi.restoreAllMocks();
});
