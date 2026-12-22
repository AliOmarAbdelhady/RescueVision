// @vitest-environment jsdom
import { cleanup, fireEvent, render, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { language } from "@rescuevision/i18n";
import { Home } from "./home";
import Tour from "./tour";

const { t } = language("en");
const updated = "2026-12-22";
const files = {
  film: { stream: "/get/film/a/film.m3u8", url: "/get/film/a/RescueVision-Film.mp4", poster: "/get/film/a/poster.webp", bytes: 63e6, seconds: 132, updated },
  slides: { count: 77, base: "/get/slides/b", url: "/get/slides/b/RescueVision-Presentation.pptx", bytes: 98e6,
    pdf: "/get/slides/b/RescueVision-Presentation.pdf", pdf_bytes: 2e7, updated },
  report: { url: "/get/report/c/RescueVision-Report.docx", bytes: 21e6, pdf: "/get/report/c/RescueVision-Report.pdf", pdf_bytes: 9e6, updated },
  android: { url: "/get/android/d/RescueVision.apk", bytes: 6e7, version: "0.1.0.812", updated },
};
beforeEach(() => { vi.spyOn(navigator, "language", "get").mockReturnValue("en-GB"); });
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  history.replaceState(null, "", "/");
});

test("the hall page shows the film, then the slides, then the code", async () => {
  vi.spyOn(window, "fetch").mockResolvedValue(Response.json(files));
  const view = render(<Tour page="about" />);
  expect(await view.findByLabelText(t("filmTitle"), { selector: "video" })).toBeTruthy();
  expect(view.getAllByRole("heading", { level: 2 }).map(row => row.textContent)).toEqual([t("filmTitle"), t("slidesTitle"), t("scanTitle")]);
  expect(view.getByText("Slide 1 of 77")).toBeTruthy();
  expect(view.getAllByRole("img", { name: /^Slide/ })).toHaveLength(3);
  expect(view.getByRole("img", { name: /rescuevision\.app\/start/ }).getAttribute("src")).toBe("/start-qr.svg");
});

test("the start page offers every person and every file", async () => {
  vi.spyOn(window, "fetch").mockResolvedValue(Response.json(files));
  const view = render(<Tour page="start" />);
  expect((await view.findByRole("link", { name: t("appAndroid") })).getAttribute("href")).toBe(files.android.url);
  const saved = [...view.container.querySelectorAll("[data-save]")].map(link => link.getAttribute("href"));
  expect(saved).toEqual([files.film.url, files.slides.url, files.slides.pdf, files.report.url, files.report.pdf]);
  expect(view.container.querySelectorAll("[data-person]")).toHaveLength(10);
});

test("missing files are said plainly and do not hide the demo", async () => {
  vi.spyOn(window, "fetch").mockResolvedValue(Response.json({ film: files.film }));
  const view = render(<Tour page="start" />);
  await waitFor(() => { expect(view.getAllByText(t("filesMissing"))).toHaveLength(3); });
  expect(view.getByRole("button", { name: new RegExp(t("demo.ems")) })).toBeTruthy();
});

test("a demo that cannot be reached is reported", async () => {
  vi.spyOn(window, "fetch").mockImplementation(input => input instanceof Request
    ? Promise.reject(new TypeError("offline")) : Promise.resolve(Response.json(files)));
  const view = render(<Tour page="start" />);
  fireEvent.click(view.getByRole("button", { name: new RegExp(t("demo.police")) }));
  expect((await view.findByRole("alert")).textContent).toBe(t("errors.unknown"));
});

test("the demo shows its people instead of a password, and the real site does not", async () => {
  const send = vi.spyOn(window, "fetch").mockResolvedValue(new Response(null, { status: 401 }));
  history.replaceState(null, "", "/demo/");
  const demo = render(<Home />);
  expect(await demo.findByRole("button", { name: new RegExp(t("demo.government")) })).toBeTruthy();
  expect(demo.getByText(t("demoBanner"))).toBeTruthy();
  expect(demo.queryByLabelText(t("password"))).toBeNull();
  expect((send.mock.calls[0]?.[0] as Request).url).toContain("/demo/api/v1/me");
  demo.unmount();
  history.replaceState(null, "", "/");
  const real = render(<Home />);
  expect(await real.findByRole("heading", { name: t("login") })).toBeTruthy();
  expect(real.queryByText(t("demoBanner"))).toBeNull();
  expect(within(real.getByRole("banner")).getByRole("link", { name: t("aboutLink") }).getAttribute("href")).toBe("/about");
});

test("a demo citizen needs no phone", async () => {
  history.replaceState(null, "", "/demo/#citizen");
  const later = new Date(Date.now() + 3600_000).toISOString();
  vi.spyOn(window, "fetch").mockImplementation(input => Promise.resolve(Response.json(
    (input as Request).url.endsWith("/demo/enter") ? { session: { access_token: "a", expires_at: later } }
      : { preferred_language: "en", phone_verified_at: updated + "T00:00:00Z" })));
  const view = render(<Home />);
  fireEvent.click(await view.findByRole("button", { name: t("demoCitizenStart") }));
  expect(await view.findByRole("heading", { name: t("citizenProfile") })).toBeTruthy();
});
