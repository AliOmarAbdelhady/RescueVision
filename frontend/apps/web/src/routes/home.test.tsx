// @vitest-environment jsdom
import { render } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { Home } from "./home";

test("the entry heading follows the browser language", () => {
  vi.spyOn(navigator, "language", "get").mockReturnValue("ar-EG");
  const view = render(<Home />);
  expect(view.getByRole("heading").textContent).toBe("رؤية الإنقاذ");
  vi.restoreAllMocks();
});
