// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test, vi } from "vitest";
import { language } from "@rescuevision/i18n";
import { UserRoundPlus } from "lucide-react";
import { Action, Field, RecoveryBoundary, Toggle } from "./web";

afterEach(cleanup);

test("label, error and disabled action are accessible", async () => {
  const user = userEvent.setup();
  const change = vi.fn();
  const submit = vi.fn();
  const view = render(<>
    <Field label="الاسم" value="" maxLength={10} onChange={change} error="مطلوب" />
    <Action disabled label="إرسال" onPress={submit} />
  </>);
  const input = view.getByRole("textbox", { name: "الاسم" });
  expect(input.getAttribute("aria-describedby")).toBe(view.getByRole("alert").id);
  await user.tab();
  expect(document.activeElement).toBe(input);
  await user.keyboard("س");
  expect(change).toHaveBeenCalledWith("س");
  await user.click(view.getByRole("button"));
  expect(submit).not.toHaveBeenCalled();
});

test("a failed widget retries by keyboard without replacing its sibling", async () => {
  const user = userEvent.setup();
  let failed = true;
  function Widget() {
    if (failed) throw new Error("private");
    return <p>ready</p>;
  }
  const view = render(<>
    <p>outside</p>
    <RecoveryBoundary locale={language("ar")} updatedAt={0}><Widget /></RecoveryBoundary>
  </>, { onCaughtError: vi.fn() });
  expect(view.getByText("outside")).toBeTruthy();
  expect(view.queryByText("private")).toBeNull();
  expect(view.getByText(/آخر تحديث/)).toBeTruthy();
  failed = false;
  await user.tab();
  await user.keyboard("{Enter}");
  expect(view.getByText("ready")).toBeTruthy();
});

test("the floating caption focuses a password and remains its accessible label after blur", async () => {
  const user = userEvent.setup();
  const label = "كلمة المرور";
  const props = { label, maxLength: 64, secret: true, onChange: vi.fn() };
  const view = render(<Field {...props} value="" />);
  await user.click(view.getByText(label));
  expect(document.activeElement).toBe(view.getByLabelText(label));
  view.rerender(<Field {...props} value="abc" />);
  await user.tab();
  expect(view.getByLabelText(label).getAttribute("type")).toBe("password");
  expect(view.getByLabelText(label).matches(":placeholder-shown")).toBe(false);
});

test.each(["en", "ar"])("password visibility toggles without submitting (%s)", async code => {
  const locale = language(code);
  const user = userEvent.setup();
  const submit = vi.fn();
  const view = render(<form onSubmit={submit}>
    <Field label={locale.t("password")} value="abc" secret passwordLocale={locale} maxLength={64} onChange={vi.fn()} />
  </form>);
  const field = view.getByLabelText(locale.t("password"));
  await user.click(view.getByRole("button", { name: locale.t("showPassword") }));
  expect(field.getAttribute("type")).toBe("text");
  await user.click(view.getByRole("button", { name: locale.t("hidePassword") }));
  expect(field.getAttribute("type")).toBe("password");
  expect(submit).not.toHaveBeenCalled();
});

test.each(["en", "ar"])("icon actions expose one translated name and separate expansion state (%s)", async tag => {
  const label = language(tag).t("addMember");
  const onPress = vi.fn();
  const user = userEvent.setup();
  const view = render(<Action icon={UserRoundPlus} compact label={label} onPress={onPress} />);
  const trigger = view.getByRole("button", { name: label });
  expect(trigger.title).toBe(label);
  expect(trigger.querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");
  await user.tab();
  await user.keyboard("{Enter}");
  expect(onPress).toHaveBeenCalledOnce();
  view.rerender(<Action icon={UserRoundPlus} label={label} expanded onPress={onPress} />);
  const disclosure = view.getByRole("button", { name: label, expanded: true });
  expect(disclosure.querySelectorAll("svg[aria-hidden=true]")).toHaveLength(2);
  expect(disclosure.querySelector("[data-chevron]")).toBeTruthy();
});

test("a disabled switch keeps its name, value and error", async () => {
  const user = userEvent.setup();
  const onChange = vi.fn();
  const view = render(<Toggle label="قائد" state="نعم" checked disabled error="تعذّر التغيير" onChange={onChange} />);
  const control = view.getByRole("switch", { name: "قائد", checked: true });
  expect(control.getAttribute("aria-describedby")).toBe(view.getByRole("alert").id);
  await user.click(view.getByText("قائد"));
  expect(onChange).not.toHaveBeenCalled();
});
