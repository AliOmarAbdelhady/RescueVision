// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test, vi } from "vitest";
import { language } from "@rescuevision/i18n";
import { Action, Field, RecoveryBoundary } from "./web";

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
