// @vitest-environment jsdom
import { cleanup, render, fireEvent } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { language } from "@rescuevision/i18n";
import { Bone, Picture, PreviewImage, Scene, Skeleton, Slab } from "./skeleton";

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

test("a single translated status owns the region and its layout stays silent", () => {
  const label = language("ar").t("loading");
  const view = render(<Skeleton label={label}>
    <h2>{language("ar").t("missions")}</h2><Bone size="lg" /><Slab className="block-10 inline-10" />
    <Skeleton label={label}><button type="button">{language("ar").t("refresh")}</button><Scene kind="map" /></Skeleton>
  </Skeleton>);
  const node = view.getByRole("status");
  expect(node.querySelector(".sr-only")?.textContent).toBe(label);
  expect(node.querySelectorAll(".sr-only")).toHaveLength(1);
  const layout = node.querySelector("[data-ghost]");
  expect(layout?.getAttribute("aria-hidden")).toBe("true");
  expect(layout?.hasAttribute("inert")).toBe(true);
  expect(view.queryByRole("heading")).toBeNull();
  expect(view.queryByRole("button")).toBeNull();
});

test("a missing sentence wraps like text and a known word keeps its own width", () => {
  const view = render(<p><Bone words={3} /><Bone>{language("en").t("missions")}</Bone></p>);
  const [sentence, word] = view.container.querySelectorAll('[data-bone="text"]');
  expect(sentence?.textContent.split(" ")).toHaveLength(3);
  expect(word?.textContent).toBe(language("en").t("missions"));
});

test("a skeleton that replaces a visible one does not fade in again", () => {
  // Well after the real clock, so the time left behind by an earlier test cannot count.
  const base = performance.now() + 60_000;
  const clock = vi.spyOn(performance, "now").mockReturnValue(base);
  const label = language("en").t("loading");
  const view = render(<Skeleton key="account" label={label}>{null}</Skeleton>);
  expect(view.getByRole("status").hasAttribute("data-continued")).toBe(false);
  clock.mockReturnValue(base + 1_000);
  view.rerender(<Skeleton key="data" label={label}>{null}</Skeleton>);
  expect(view.getByRole("status").hasAttribute("data-continued")).toBe(true);
  clock.mockReturnValue(base + 1_010);
  view.unmount();
  clock.mockReturnValue(base + 8_000);
  expect(render(<Skeleton label={label}>{null}</Skeleton>).getByRole("status").hasAttribute("data-continued")).toBe(false);
  clock.mockRestore();
});

test("the sweep pauses outside the viewport and releases the observer on unmount", () => {
  let notify: (entries: { isIntersecting: boolean }[]) => void = () => undefined;
  const disconnect = vi.fn();
  vi.stubGlobal("IntersectionObserver", class {
    constructor(callback: typeof notify) { notify = callback; }
    observe = vi.fn();
    disconnect = disconnect;
  });
  const view = render(<Skeleton label={language("en").t("loading")}>{null}</Skeleton>);
  const region = view.getByRole("status");
  notify([{ isIntersecting: false }]);
  expect(region.hasAttribute("data-away")).toBe(true);
  notify([{ isIntersecting: true }]);
  expect(region.hasAttribute("data-away")).toBe(false);
  view.unmount();
  expect(disconnect).toHaveBeenCalledOnce();
});

test("a fixed image settles on error and a signed photo waits for decoding", () => {
  const { t } = language("en");
  const label = t("loading");
  const alt = t("intakePhotoAlt");
  const view = render(<Picture src="/iris.webp" alt={alt} />);
  const mark = view.getByRole("img");
  expect(mark.hasAttribute("data-decoding")).toBe(true);
  fireEvent.error(mark);
  expect(mark.hasAttribute("data-decoding")).toBe(false);
  view.rerender(<PreviewImage label={label} alt={alt} onError={vi.fn()} />);
  expect(view.getByRole("status").textContent).toBe(label);
  view.rerender(<PreviewImage src="/iris.webp" label={label} alt={alt} onError={vi.fn()} />);
  expect(view.getByRole("status")).toBeTruthy();
  fireEvent.load(view.getByRole("img"));
  expect(view.queryByRole("status")).toBeNull();
});
