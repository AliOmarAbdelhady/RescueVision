// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { language } from "@rescuevision/i18n";
import { ApiError } from "@rescuevision/api";
import { afterEach, expect, test, vi } from "vitest";
import Mesh from "./mesh";

const controls = vi.hoisted(() => ({ rotate: vi.fn(), zoom: vi.fn(), dispose: vi.fn() }));
vi.mock("./mesh-render", () => ({ drawTile: () => Promise.resolve(controls) }));
vi.mock("./tiles", () => ({ selectedTile: (_source: unknown, index: number) =>
  Promise.resolve({ name: String(index) + ".glb", count: 2, bytes: new ArrayBuffer(8) }) }));
afterEach(() => { cleanup(); vi.clearAllMocks(); });

test.each(["en", "ar"])("inspect a selected tile, renew per selection and release on denial (%s)", async code => {
  const locale = language(code);
  const signals: AbortSignal[] = [];
  const open = (signal: AbortSignal) => {
    signals.push(signal);
    if (signals.length === 3) return Promise.reject(new ApiError(403));
    return Promise.resolve({ size: 9, read: () => Promise.resolve(new ArrayBuffer(9)) });
  };
  const view = render(<Mesh open={open} locale={locale} />);
  expect(view.getByRole("status").textContent).toBe(locale.t("loading"));
  await view.findByText("0.glb");
  await userEvent.click(view.getByText(locale.t("meshRotate")));
  expect(controls.rotate).toHaveBeenCalledTimes(1);
  await userEvent.click(view.getByText(locale.t("meshNext")));
  await view.findByText("1.glb");
  expect(signals[0]?.aborted).toBe(true);
  expect(controls.dispose).toHaveBeenCalledTimes(1);
  await userEvent.click(view.getByText(locale.t("meshPrevious")));
  await view.findByRole("alert");
  expect(controls.dispose).toHaveBeenCalledTimes(2);
  expect(view.queryByRole("img")).toBeNull();
  expect(view.queryByText("1.glb")).toBeNull();
});
