import { cleanup, render } from "@testing-library/react-native";
import { language } from "@rescuevision/i18n";
import { Skeleton, SkeletonPreferences } from "@rescuevision/ui/native";
import { Status } from "../src/features/status";

afterEach(async () => { await cleanup(); });

test.each(["en", "ar"])("mission loading keeps one label, including in solid mode (%s)", async code => {
  const locale = language(code);
  const label = locale.t("loading");
  const query = { isPending: true, isFetching: true, error: null, dataUpdatedAt: 0, refetch: jest.fn() };
  const view = await render(<SkeletonPreferences.Provider value={{ rtl: locale.dir === "rtl", reduced: true, opaque: true }}>
    <Status locale={locale} shape="action" query={query} />
    <Skeleton silent label={label} shape="mission" />
  </SkeletonPreferences.Provider>);
  expect(view.getByLabelText(label).props.accessibilityLiveRegion).toBe("polite");
  await view.rerender(<Status locale={locale} query={{ ...query, isPending: false, dataUpdatedAt: 1000 }} />);
  expect(view.queryByLabelText(label)).toBeNull();
});

test("paused queries stay quiet and pagination keeps refresh controls", async () => {
  const locale = language("en");
  const label = locale.t("loading");
  const paused = { isPending: true, isFetching: false, error: null, dataUpdatedAt: 0, refetch: jest.fn() };
  const view = await render(<Status locale={locale} query={paused} />);
  expect(view.queryByLabelText(label)).toBeNull();
  const next = { ...paused, isPending: false, isFetching: true, isFetchingNextPage: true, dataUpdatedAt: 1000 };
  await view.rerender(<Status locale={locale} query={next} />);
  expect(view.getByLabelText(label)).toBeTruthy();
  expect(view.getByRole("button", { name: locale.t("refresh") })).toBeTruthy();
  await view.rerender(<Status locale={locale} query={{ ...next, error: new Error() }} />);
  expect(view.queryByLabelText(label)).toBeNull();
  expect(view.getByRole("alert")).toBeTruthy();
});
