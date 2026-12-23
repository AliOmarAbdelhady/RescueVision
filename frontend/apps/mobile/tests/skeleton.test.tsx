import { cleanup, render } from "@testing-library/react-native";
import { language } from "@rescuevision/i18n";
import { Action, Skeleton, SkeletonPreferences } from "@rescuevision/ui/native";
import { CitizenGhost, StaffGhost } from "../src/features/auth/entry";
import { Status } from "../src/features/status";

afterEach(async () => { await cleanup(); });

test.each(["en", "ar"])("a wait says one label and keeps the known words of the screen (%s)", async code => {
  const locale = language(code);
  const label = locale.t("loading");
  const query = { isPending: true, isFetching: true, error: null, dataUpdatedAt: 0, refetch: jest.fn() };
  const view = await render(<SkeletonPreferences.Provider value={{ rtl: locale.dir === "rtl", reduced: true, opaque: true }}>
    <Status locale={locale} query={query} pending={<Action label={locale.t("fieldShowRoute")} onPress={jest.fn()} />} />
    <Skeleton silent label={label}><Action bone="lg" label="" onPress={jest.fn()} /></Skeleton>
  </SkeletonPreferences.Provider>);
  expect(view.getByLabelText(label).props.accessibilityLiveRegion).toBe("polite");
  // The refresh control and a known button are drawn, but nobody can reach them yet.
  expect(view.queryByRole("button")).toBeNull();
  expect(view.getByText(locale.t("refresh"), { includeHiddenElements: true })).toBeTruthy();
  expect(view.getByText(locale.t("fieldShowRoute"), { includeHiddenElements: true })).toBeTruthy();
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

test("the entry wait shows the form or the work of the person who is signed in, and nothing before that is known", async () => {
  const locale = language("en");
  const { t } = locale;
  const hidden = { includeHiddenElements: true };
  const view = await render(<StaffGhost locale={locale} />);
  expect(view.queryByText(t("staffEntry"), hidden)).toBeNull();
  await view.rerender(<StaffGhost locale={locale} signed={false} />);
  expect(view.getByText(t("staffEntry"), hidden)).toBeTruthy();
  await view.rerender(<StaffGhost locale={locale} signed />);
  expect(view.queryByText(t("staffEntry"), hidden)).toBeNull();
  expect(view.getByText(t("sosAlerts"), hidden)).toBeTruthy();
  await view.rerender(<CitizenGhost locale={locale} signed={false} />);
  expect(view.getByText(t("citizenEntry"), hidden)).toBeTruthy();
  await view.rerender(<CitizenGhost locale={locale} signed />);
  expect(view.getByText(t("helpStart"), hidden)).toBeTruthy();
  expect(view.queryByRole("button")).toBeNull();
});
