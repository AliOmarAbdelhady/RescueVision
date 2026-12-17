// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { language } from "@rescuevision/i18n";
import { afterEach, expect, test, vi } from "vitest";
import { AreaMap } from "./area-map";
import type { Collection } from "./features";

vi.mock("./canvas", () => ({
  webgl: () => true,
  default: ({ data, raised, selected }: { data: Collection; raised?: boolean; selected?: string }) =>
    <output>{JSON.stringify([raised, selected, data.features.map(feature => feature.properties)])}</output>,
}));
const geom = { type: "Polygon" as const, coordinates: [[[31, 30], [31.1, 30], [31, 30.1], [31, 30]]] };
const rows = [{ id: "a", geom, height: 12.5 }, { id: "b", geom, height: null }];
afterEach(cleanup);

test.each(["ar", "en"])("3D keeps the selection and never invents missing heights (%s)", async code => {
  const locale = language(code);
  const props = { layer: "buildings" as const, locale, selected: "a", select: vi.fn() };
  const view = render(<AreaMap {...props} rows={rows} />);
  await userEvent.click(view.getByRole("button", { name: locale.t("buildings3D") }));
  expect(view.getByRole("status").textContent).toBe(JSON.stringify([true, "a", [{ id: "a", height: 12.5 }, { id: "b" }]]));
  await userEvent.click(view.getByRole("button", { name: locale.t("buildings2D") }));
  expect(view.getByRole("status").textContent).toBe(JSON.stringify([false, "a", [{ id: "a", height: 12.5 }, { id: "b" }]]));
  view.rerender(<AreaMap {...props} rows={rows.slice(1)} />);
  expect(view.queryByRole("button")).toBeNull();
  expect(view.getByText(locale.t("buildingHeightsMissing"))).toBeTruthy();
  view.rerender(<AreaMap {...props} rows={[]} />);
  expect(view.getByText(locale.t("mapUnavailable"))).toBeTruthy();
});
