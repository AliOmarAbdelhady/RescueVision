import { fireEvent, render } from "@testing-library/react-native";
import { language } from "@rescuevision/i18n";
import { FieldNavigation } from "../src/features/auth/field-navigation";

it.each(["ar", "en"])("routes the permitted field shortcuts in %s", async code => {
  const locale = language(code);
  const { t } = locale;
  const jump = jest.fn();
  const view = await render(<FieldNavigation locale={locale} sos cases jump={jump} />);
  for (const key of ["backToSos", "cases", "missions", "fieldInbox"] as const) {
    await fireEvent.press(view.getByRole("button", { name: t(key) }));
  }
  expect(jump.mock.calls).toEqual([["start"], ["cases"], ["missions"], ["inbox"]]);
  await view.rerender(<FieldNavigation locale={locale} sos={false} cases={false} jump={jump} />);
  expect(view.queryByText(t("backToSos"))).toBeNull();
  expect(view.queryByText(t("cases"))).toBeNull();
  await fireEvent.press(view.getByRole("button", { name: t("account") }));
  expect(jump).toHaveBeenLastCalledWith("start");
});

it.each(["ar", "en"])("keeps the %s SOS jump distinct from sending an alert", async code => {
  const locale = language(code);
  const { t } = locale;
  const view = await render(<FieldNavigation locale={locale} sos cases jump={jest.fn()} />);
  const shortcut = view.getByRole("button", { name: t("backToSos") });
  expect(shortcut.props.accessibilityHint).toBe(t("fieldTabSos"));
  expect(view.getByText(t("fieldTabCases"))).toBeTruthy();
  expect(view.queryByRole("button", { name: t("sosSend") })).toBeNull();
});
