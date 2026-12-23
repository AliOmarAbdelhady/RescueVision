// @vitest-environment jsdom
import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { language } from "@rescuevision/i18n";
import { Home } from "./home";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

test("the entry heading follows the browser language", async () => {
  vi.spyOn(navigator, "language", "get").mockReturnValue("ar-EG");
  const restore = vi.spyOn(window, "fetch").mockResolvedValue(new Response(null, { status: 401 }));
  const view = render(<Home />);
  expect(view.getByRole("heading", { level: 1 }).textContent).toBe("رؤية الإنقاذ");
  const toggle = view.getByRole("button", { name: language("ar").t("language") });
  expect(await view.findByRole("heading", { name: "تسجيل الدخول" })).toBeTruthy();
  fireEvent.click(toggle);
  expect(document.documentElement.dir).toBe("ltr");
  expect(document.title).toBe("RescueVision");
  expect(view.getByRole("heading", { level: 1 }).textContent).toBe("RescueVision");
  fireEvent.click(toggle);
  expect(document.documentElement.dir).toBe("rtl");
  expect(view.getByRole("heading", { level: 1 }).textContent).toBe("رؤية الإنقاذ");
  expect(restore).toHaveBeenCalledTimes(1);
  view.unmount();
  expect(view.container.childElementCount).toBe(0);
});
