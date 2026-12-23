// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { ApiError } from "@rescuevision/api";
import { language } from "@rescuevision/i18n";
import { Results } from "./common";

afterEach(cleanup);
const locale = language("ar");
const cold = { isFetching: true, isPending: true, dataUpdatedAt: 0, error: null, refetch: vi.fn() };
const cached = { ...cold, isPending: false, dataUpdatedAt: 1000 };
const row = locale.t("incidents");

test("only an active first request replaces the records", () => {
  const view = render(<Results pending={null} locale={locale} query={cold}>{row}</Results>);
  expect(view.getByRole("status").textContent).toBe(locale.t("loading"));
  expect(view.queryByText(row)).toBeNull();
  view.rerender(<Results pending={null} locale={locale} query={{ ...cold, isFetching: false }}>{row}</Results>);
  expect(view.queryByRole("status")).toBeNull();
  view.rerender(<Results pending={null} locale={locale} query={cached}>{row}</Results>);
  expect(view.getByText(row)).toBeTruthy();
  expect(view.queryByRole("status")).toBeNull();
  view.rerender(<Results pending={null} locale={locale} query={{ ...cached, isFetchingNextPage: true }}>{row}</Results>);
  expect(view.getByText(row)).toBeTruthy();
  expect(view.getByRole("status").textContent).toBe(locale.t("loading"));
});

test("empty, failed, stale and denied results take precedence", () => {
  const view = render(<Results pending={null} locale={locale} query={cached} empty>{row}</Results>);
  expect(view.getByText(locale.t("noRecords"))).toBeTruthy();
  for (const status of [500, 403]) {
    view.rerender(<Results pending={null} locale={locale} query={{ ...cached, error: new ApiError(status) }}>{row}</Results>);
    expect(view.getByRole("alert")).toBeTruthy();
    expect(Boolean(view.queryByText(row))).toBe(status === 500);
    expect(view.queryByText(locale.t("loading"))).toBeNull();
  }
});
