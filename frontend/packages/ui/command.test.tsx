// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test, vi } from "vitest";
import { z } from "zod";
import { language } from "@rescuevision/i18n";
import { Command, Invalid } from "./web";

afterEach(cleanup);
const locale = language("ar");
const name = { key: "name", label: "الاسم", limit: 5, schema: z.string().trim().min(1).max(5) };
function setup(run: (values: Record<string, string>) => Promise<string>, fields?: Record<string, string>) {
  const after = vi.fn(() => Promise.resolve());
  const view = render(<Command locale={locale} label="تعديل" inputs={[name]} run={run} after={after}
    describe={() => ({ message: "رفض الخادم", fields })} />);
  return { after, view };
}

test("bounds are checked before sending and the input is kept", async () => {
  const user = userEvent.setup();
  const run = vi.fn(() => Promise.resolve("تم"));
  const { view } = setup(run);
  await user.click(view.getByRole("button", { name: "تعديل" }));
  expect(document.activeElement?.textContent).toBe("تعديل");
  await user.click(view.getByRole("button", { name: locale.t("continueAction") }));
  expect(view.getByRole("alert").textContent).toBe(locale.t("invalidField"));
  await user.type(view.getByRole("textbox", { name: "الاسم" }), "abcdefg");
  expect(view.getByRole("textbox")).toHaveProperty("value", "abcde");
  expect(run).not.toHaveBeenCalled();
});

test("a mismatch found locally marks the field, keeps the form open and sends nothing", async () => {
  const user = userEvent.setup();
  const { view, after } = setup(() => Promise.reject(new Invalid({ name: "لا يتطابق" })));
  await user.click(view.getByRole("button", { name: "تعديل" }));
  await user.type(view.getByRole("textbox"), "س");
  await user.click(view.getByRole("button", { name: locale.t("continueAction") }));
  const field = view.getByRole("textbox");
  expect(field).toHaveProperty("value", "س");
  expect(field.getAttribute("aria-invalid")).toBe("true");
  expect(view.getByText("لا يتطابق")).toBeTruthy();
  expect(after).not.toHaveBeenCalled();
  await user.type(field, "ص");
  expect(view.queryByText("لا يتطابق")).toBeNull();
});

test("server field errors map to the field and input survives the failure", async () => {
  const user = userEvent.setup();
  const { view, after } = setup(() => Promise.reject(new Error("refused")), { name: "قيمة مرفوضة" });
  await user.click(view.getByRole("button", { name: "تعديل" }));
  await user.type(view.getByRole("textbox"), "سين");
  await user.click(view.getByRole("button", { name: locale.t("continueAction") }));
  expect(await view.findByText("رفض الخادم")).toBeTruthy();
  expect(view.getByText("قيمة مرفوضة")).toBeTruthy();
  expect(view.getByRole("textbox")).toHaveProperty("value", "سين");
  expect(after).not.toHaveBeenCalled();
});

test("a second submit while sending is ignored and success refreshes once", async () => {
  const user = userEvent.setup();
  const pending: ((value: string) => void)[] = [];
  const run = vi.fn(() => new Promise<string>(resolve => { pending.push(resolve); }));
  const { view, after } = setup(run);
  await user.click(view.getByRole("button", { name: "تعديل" }));
  await user.type(view.getByRole("textbox"), "س");
  const confirm = view.getByRole("button", { name: locale.t("continueAction") });
  await user.click(confirm);
  await user.keyboard("{Enter}");
  expect(run).toHaveBeenCalledTimes(1);
  expect(view.getByRole("button", { name: locale.t("loading") }).hasAttribute("disabled")).toBe(true);
  pending[0]?.("تم الحفظ");
  expect(await view.findByText("تم الحفظ")).toBeTruthy();
  expect(view.queryByRole("textbox")).toBeNull();
  expect(after).toHaveBeenCalledTimes(1);
});

test.each(["en", "ar"])("switches keep explicit answers and never choose an unanswered field (%s)", async code => {
  const active = language(code);
  const { t } = active;
  const user = userEvent.setup();
  const run = vi.fn(() => Promise.resolve(t("done")));
  const choice = { limit: 3, schema: z.enum(["yes", "no"]),
    choices: (["no", "yes"] as const).map(value => ({ value, label: t(value) })) };
  const view = render(<Command locale={active} label={t("addMember")} run={run} after={() => Promise.resolve()}
    describe={() => ({ message: t("invalidField") })} inputs={[
      { ...choice, key: "leader", label: t("leader"), initial: "no" },
      { ...choice, key: "review", label: t("modelConfirm") },
    ]} />);
  await user.click(view.getByRole("button", { name: t("addMember") }));
  const toggle = view.getByRole("switch", { name: t("leader"), checked: false });
  await user.tab();
  expect(document.activeElement).toBe(toggle);
  await user.keyboard(" ");
  expect(toggle).toHaveProperty("checked", true);
  const confirm = view.getByRole("button", { name: t("continueAction") });
  await user.click(confirm);
  const review = view.getByRole("combobox", { name: t("modelConfirm") });
  expect(review).toHaveProperty("value", "");
  expect(run).not.toHaveBeenCalled();
  await user.selectOptions(review, "no");
  await user.click(confirm);
  expect(await view.findByText(t("done"))).toBeTruthy();
  expect(run).toHaveBeenCalledWith({ leader: "yes", review: "no" });
});

test("cancel returns keyboard focus to the command that opened the form", async () => {
  const user = userEvent.setup();
  const { view } = setup(() => Promise.resolve("تم"));
  await user.click(view.getByRole("button", { name: "تعديل" }));
  await user.click(view.getByRole("button", { name: locale.t("cancel") }));
  expect(document.activeElement).toBe(view.getByRole("button", { name: "تعديل" }));
});
