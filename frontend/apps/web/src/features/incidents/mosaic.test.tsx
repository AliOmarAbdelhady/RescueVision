// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { language } from "@rescuevision/i18n";
import { ApiError } from "@rescuevision/api";
import { afterEach, expect, test, vi } from "vitest";
import Mosaic from "./mosaic";

vi.mock("./mosaic-data", () => ({
  decodeMosaic: () => Promise.resolve({ w: 1, h: 1, data: new Uint8ClampedArray(4) }),
}));
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

test.each(["en", "ar"])("unplaced preview, abort and access loss (%s)", async code => {
  const locale = language(code);
  const put = vi.fn();
  vi.stubGlobal("ImageData", class {});
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(vi.fn().mockReturnValue({ putImageData: put }));
  const open = vi.fn((signal: AbortSignal) => { signal.throwIfAborted(); return Promise.resolve({ size: 1, read: () => Promise.resolve(new ArrayBuffer(1)) }); });
  const view = render(<Mosaic locale={locale} open={open} />);
  expect(view.getByRole("status").textContent).toBe(locale.t("loading"));
  await view.findByText(locale.t("mosaicOnly"));
  expect(put).toHaveBeenCalledTimes(1);
  expect(view.getByRole("img").getAttribute("aria-label")).toBe(locale.t("mosaicTitle"));
  view.unmount();
  expect(open.mock.calls[0]?.[0].aborted).toBe(true);
  const denied = render(<Mosaic locale={locale} open={() => Promise.reject(new ApiError(403))} />);
  await denied.findByRole("alert");
  expect(denied.queryByRole("img")).toBeNull();
});
