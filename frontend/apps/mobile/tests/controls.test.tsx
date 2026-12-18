import { language } from "@rescuevision/i18n";
import { fireEvent, render } from "@testing-library/react-native";
import { Action, Field } from "@rescuevision/ui/native";

test("native controls expose Arabic labels and respect disabled actions", async () => {
  const press = jest.fn();
  const change = jest.fn();
  const view = await render(<>
    <Field label="الاسم" value="" maxLength={20} onChange={change} error="مطلوب" />
    <Action label="إرسال" disabled onPress={press} />
  </>);
  await fireEvent.changeText(view.getByLabelText("الاسم"), "علي");
  expect(change).toHaveBeenCalledWith("علي");
  await fireEvent.press(view.getByRole("button", { name: "إرسال" }));
  expect(press).not.toHaveBeenCalled();
});

test("native text keeps its accessible name through focus, entry and blur", async () => {
  const label = "الاسم";
  const view = await render(<Field label={label} value="" maxLength={20} onChange={jest.fn()} />);
  await fireEvent(view.getByLabelText(label), "focus");
  await view.rerender(<Field label={label} value="علي" maxLength={20} onChange={jest.fn()} />);
  await fireEvent(view.getByLabelText(label), "blur");
  expect(view.getByLabelText(label).props.value).toBe("علي");
});

test("native password visibility can be restored without changing the text", async () => {
  const locale = language("ar");
  const view = await render(<Field label={locale.t("password")} value="abc" secret passwordLocale={locale}
    maxLength={64} onChange={jest.fn()} />);
  await fireEvent.press(view.getByLabelText(locale.t("showPassword")));
  expect(view.getByLabelText(locale.t("password")).props.secureTextEntry).toBe(false);
  await fireEvent.press(view.getByLabelText(locale.t("hidePassword")));
  expect(view.getByLabelText(locale.t("password")).props.secureTextEntry).toBe(true);
  expect(view.getByLabelText(locale.t("password")).props.value).toBe("abc");
});
