// @vitest-environment jsdom
import { cleanup, fireEvent, render, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { language } from "@rescuevision/i18n";
import { Home } from "./home";
import Tour from "./tour";

const { t } = language("en");
const updated = "2026-12-22";
const scene = (x: number, w: number) => ({ ms: 1600, layers: [{ id: "!!iris", src: "/get/slides/b/layer-1.webp", x, y: 0.2, w, h: w }] });
const files = {
  film: { stream: "/get/film/a/film.m3u8", url: "/get/film/a/RescueVision-Film.mp4", best: "/get/film/a/RescueVision-Film-2K.mp4", best_bytes: 245e6, poster: "/get/film/a/poster.webp", tiles: { url: "/get/film/a/tiles.webp", every: 2, columns: 10, count: 66 }, bytes: 63e6, seconds: 132, updated },
  slides: { count: 3, base: "/get/slides/b", scenes: [scene(0.59, 0.3), scene(0.9, 0.045), scene(0.63, 0.24)], url: "/get/slides/b/RescueVision-Presentation.pptx", bytes: 35e6,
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
  expect(view.getAllByRole("heading", { level: 2 }).map(row => row.textContent)).toEqual(
    [t("filmTitle"), t("slidesTitle"), t("scanTitle"), t("demoPeople"), t("appTitle"), t("filesTitle")]);
  expect(view.getByText("Slide 1 of 3")).toBeTruthy();
  expect(view.getByRole("img", { name: /rescuevision\.app\/start/ }).getAttribute("src")).toBe("/start-qr.svg");
});

test("a slide plays the deck's own transition: the named picture travels and the rest fades", async () => {
  vi.spyOn(window, "fetch").mockResolvedValue(Response.json(files));
  const played: { on: string; frames: Keyframe[]; ms: number }[] = [];
  const play = vi.fn();
  vi.stubGlobal("matchMedia", (query: string) => ({ matches: false, media: query, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
  Object.assign(HTMLImageElement.prototype, {
    decode: () => Promise.resolve(),
    animate(this: HTMLImageElement, frames: Keyframe[], { duration }: { duration: number }) {
      played.push({ on: this.alt || "layer", frames, ms: duration });
      return { play, pause: vi.fn(), cancel: vi.fn() };
    },
  });
  try {
    const view = render(<Tour page="about" />);
    const deck = await view.findByRole("group", { name: t("slidesTitle") });
    expect(played.every(({ ms }) => ms === 0)).toBe(true);
    played.length = 0;
    fireEvent.keyDown(deck, { key: "ArrowRight" });
    expect(view.getByText("Slide 2 of 3")).toBeTruthy();
    expect(played.map(({ on, ms }) => [on, ms])).toEqual([["layer", 1600], ["Slide 2 of 3", 1200]]);
    expect(played[0]?.frames.map(({ transform }) => String(transform))).toEqual([
      expect.stringContaining("translate(59cqw"), expect.stringContaining("scale(0.045)")]);
    await waitFor(() => { expect(play).toHaveBeenCalledTimes(2); });
    fireEvent.touchStart(deck, { touches: [{ clientX: 50, clientY: 50 }] });
    fireEvent.touchEnd(deck, { changedTouches: [{ clientX: 200, clientY: 55 }] });
    expect(view.getByText("Slide 1 of 3")).toBeTruthy();
    fireEvent.keyDown(deck, { key: "End" });
    fireEvent.click(deck);
    expect(view.getByText("Slide 3 of 3")).toBeTruthy();
  } finally {
    vi.unstubAllGlobals();
    Reflect.deleteProperty(HTMLImageElement.prototype, "animate");
    Reflect.deleteProperty(HTMLImageElement.prototype, "decode");
  }
});

test("the arrow keys go from the film through every slide to the code and back", async () => {
  vi.spyOn(window, "fetch").mockResolvedValue(Response.json(files));
  const play = vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue();
  const pause = vi.spyOn(HTMLMediaElement.prototype, "pause").mockReturnValue();
  Element.prototype.scrollIntoView = vi.fn();
  const view = render(<Tour page="about" />);
  await view.findByLabelText(t("filmTitle"), { selector: "video" });
  const part = () => view.container.querySelector("[data-show]")?.getAttribute("data-show");
  const press = (key: string) => fireEvent.keyDown(document.body, { key });
  expect(part()).toBe("film");
  press("ArrowRight");
  expect([part(), pause.mock.calls.length]).toEqual(["slides", 1]);
  press("ArrowRight");
  press("PageDown");
  expect([part(), view.getByText("Slide 3 of 3").tagName]).toEqual(["slides", "P"]);
  for (const next of ["scan", "people", "app", "files", "files"]) {
    press("ArrowRight");
    expect(part()).toBe(next);
  }
  for (let i = 0; i < 4; i++) press("ArrowLeft");
  expect([part(), Boolean(view.getByText("Slide 3 of 3"))]).toEqual(["slides", true]);
  for (let i = 0; i < 3; i++) press("ArrowLeft");
  expect([part(), play.mock.calls.length]).toEqual(["film", 1]);
});

test("the film has the usual shortcuts and leaves the arrows to the show", async () => {
  vi.spyOn(window, "fetch").mockResolvedValue(Response.json(files));
  const play = vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue();
  const view = render(<Tour page="about" />);
  const video = await view.findByLabelText(t("filmTitle"), { selector: "video" });
  if (!(video instanceof HTMLVideoElement)) throw new Error("no video");
  fireEvent.keyDown(document.body, { key: "k" });
  expect(play).toHaveBeenCalledOnce();
  fireEvent.play(video);
  fireEvent.keyDown(document.body, { key: "l" });
  expect(video.currentTime).toBe(10);
  fireEvent.keyDown(document.body, { key: "5" });
  expect(video.currentTime).toBe(66);
  fireEvent.keyDown(document.body, { key: "m" });
  expect(video.muted).toBe(true);
  fireEvent.click(view.getByRole("button", { name: t("filmSettings") }));
  fireEvent.click(view.getByRole("menuitemradio", { name: "1.5×" }));
  expect(video.playbackRate).toBe(1.5);
  fireEvent.ended(video);
  expect(view.getAllByRole("button", { name: t("filmNext") })).toHaveLength(2);
});

test("the start page offers every person and every file", async () => {
  vi.spyOn(window, "fetch").mockResolvedValue(Response.json(files));
  const view = render(<Tour page="start" />);
  expect((await view.findByRole("link", { name: t("appAndroid") })).getAttribute("href")).toBe(files.android.url);
  const saved = [...view.container.querySelectorAll("[data-save]")].map(link => link.getAttribute("href"));
  expect(saved).toEqual([files.film.best, files.film.url, files.slides.url, files.slides.pdf, files.report.url, files.report.pdf]);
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
  let refused = true;
  vi.spyOn(window, "fetch").mockImplementation(input => {
    if (!(input as Request).url.endsWith("/demo/enter")) return Promise.resolve(Response.json({ preferred_language: "en", phone_verified_at: updated + "T00:00:00Z" }));
    if (!refused) return Promise.resolve(Response.json({ session: { access_token: "a", expires_at: later } }));
    refused = false;
    return Promise.resolve(new Response(null, { status: 503 }));
  });
  const view = render(<Home />);
  expect(view.queryByRole("button", { name: t("demoCitizenStart") })).toBeNull();
  fireEvent.click(await view.findByRole("button", { name: t("demoCitizenStart") }));
  expect(await view.findByRole("heading", { name: t("citizenProfile") })).toBeTruthy();
});

test.each(["about", "start"] as const)("holds %s media space until the manifest arrives", async page => {
  let release: (response: Response) => void = () => undefined;
  const pending = new Promise<Response>(resolve => { release = resolve; });
  vi.spyOn(window, "fetch").mockReturnValue(pending);
  const view = render(<Tour page={page} />);
  expect(view.container.querySelector("[data-skeleton] [data-film]")).toBeTruthy();
  expect(view.container.querySelector("[data-skeleton] [data-slides]")).toBeTruthy();
  expect(view.queryByText(t("filesMissing"))).toBeNull();
  release(Response.json({}));
  await waitFor(() => { expect(view.container.querySelector("[data-skeleton]")).toBeNull(); });
  expect(view.getAllByText(t("filesMissing")).length).toBeGreaterThan(0);
});

test("poster, playback stalls and slide images settle independently", async () => {
  vi.spyOn(window, "fetch").mockResolvedValue(Response.json(files));
  const view = render(<Tour page="about" />);
  const video = await view.findByLabelText(t("filmTitle"), { selector: "video" });
  const frame = video.closest("[data-film]");
  const picture = view.container.querySelector<HTMLImageElement>("[data-slides] img");
  expect(frame?.querySelector("[data-skeleton]")).toBeTruthy();
  fireEvent.loadedData(video);
  expect(frame?.querySelector("[data-skeleton]")).toBeNull();
  fireEvent.play(video);
  fireEvent.waiting(video);
  expect(frame?.querySelector("[data-skeleton]")).toBeTruthy();
  fireEvent.playing(video);
  expect(frame?.querySelector("[data-skeleton]")).toBeNull();
  expect(view.container.querySelector("[data-slides] [data-skeleton]")).toBeTruthy();
  if (!picture) throw new Error("Missing slide");
  fireEvent.load(picture);
  expect(view.container.querySelector("[data-slides] [data-skeleton]")).toBeNull();
});
