// @vitest-environment jsdom
import { cleanup, render, fireEvent } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { language } from "@rescuevision/i18n";
import { Picture, PreviewImage, Skeleton } from "./skeleton";

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

test("a single translated status owns the region and geometry stays decorative", () => {
  const label = language("ar").t("loading");
  const view = render(<Skeleton label={label} shape="dashboard" />);
  const node = view.getByRole("status");
  expect(node.textContent).toBe(label);
  expect(node.querySelectorAll('[aria-hidden="true"] [data-metrics] > div')).toHaveLength(5);
  expect(node.querySelector("button")).toBeNull();
});

test("the sweep pauses outside the viewport and releases the observer on unmount", () => {
  let notify: (entries: { isIntersecting: boolean }[]) => void = () => undefined;
  const disconnect = vi.fn();
  vi.stubGlobal("IntersectionObserver", class {
    constructor(callback: typeof notify) { notify = callback; }
    observe = vi.fn();
    disconnect = disconnect;
  });
  const view = render(<Skeleton label={language("en").t("loading")} />);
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
