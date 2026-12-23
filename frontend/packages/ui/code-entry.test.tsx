// @vitest-environment jsdom
import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { language } from "@rescuevision/i18n";
import { codeBits, codeTiming, editCode, type CodeAnswer } from "./code";
import { CodeEntry } from "./code-entry";

const locale = language("en");
const { t } = locale;
const label = t("mfaTotp");
beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { cleanup(); vi.useRealTimers(); });

function setup(check: (code: string) => Promise<CodeAnswer>) {
  const spy = vi.fn(check);
  const view = render(<CodeEntry label={label} locale={locale} check={spy} />);
  const field = view.getByLabelText(label) as HTMLInputElement;
  const entry = view.container.querySelector<HTMLElement>("[data-code]");
  return { view, spy, field, phase: () => entry?.dataset.code, put: (value: string) => fireEvent.change(field, { target: { value } }) };
}
function later() {
  let resolve: (answer: CodeAnswer) => void = () => undefined;
  const promise = new Promise<CodeAnswer>(done => { resolve = done; });
  return { promise, resolve: (answer: CodeAnswer) => { resolve(answer); } };
}
const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
const right = (next = () => undefined): CodeAnswer => ({ kind: "correct", next });
const wrong = (next?: () => void): CodeAnswer => ({ kind: "wrong", text: "wrong", next });

test("the sixth digit sends the code once, whatever happens around it", async () => {
  const { view, spy, field, put } = setup(() => new Promise(() => undefined));
  for (const value of ["1", "12", "123", "1234", "12345"]) put(value);
  expect(spy).not.toHaveBeenCalled();
  put("123456");
  put("1234567");
  put("654321");
  fireEvent.submit(field);
  view.rerender(<CodeEntry label={label} locale={locale} check={spy} />);
  await pass(5000);
  expect(spy.mock.calls).toEqual([["123456"]]);
  expect(field.value).toBe("123456");
});

test.each(["123456", "123 456", "123-456", "Your RescueVision code is 123456.", "١٢٣٤٥٦", "۱۲۳ ۴۵۶"])("%s pasted at once is the code", async text => {
  const { spy, put } = setup(() => Promise.resolve(right()));
  put(text);
  await pass(0);
  expect(spy.mock.calls).toEqual([["123456"]]);
});

test("a digit is replaced, removed or added at the chosen box", () => {
  expect(editCode("1234", "1934", 1)).toEqual({ code: "1934", slot: 2 });
  expect(editCode("1234", "124", 2)).toEqual({ code: "124", slot: 2 });
  expect(editCode("12", "12a", 2)).toEqual({ code: "12", slot: 2 });
  expect(editCode("12", "12٣", 2)).toEqual({ code: "123", slot: 3 });
  expect(editCode("111", "987654", 1)).toEqual({ code: "987654", slot: 5 });
  expect(codeBits("5")).toEqual([false, true, false, true]);
});

test("correct is shown only after the server says so, then the next page opens", async () => {
  const next = vi.fn();
  const answer = later();
  const { view, phase, put } = setup(() => answer.promise);
  put("123456");
  await pass(10_000);
  expect(phase()).toBe("checking");
  expect(view.getByRole("status").textContent).toBe(t("codeChecking"));
  answer.resolve(right(next));
  await pass(0);
  expect(phase()).toBe("correct");
  expect(view.getByRole("status").textContent).toBe(t("codeCorrect"));
  expect(next).not.toHaveBeenCalled();
  await pass(codeTiming.correct);
  expect(next).toHaveBeenCalledTimes(1);
});

test("a page that prepares to leave gets the next one a little earlier", async () => {
  const order: string[] = [];
  const { put } = setup(() => Promise.resolve({ kind: "correct", leave: () => { order.push("leave"); }, next: () => { order.push("next"); } }));
  put("123456");
  await pass(codeTiming.cycle);
  expect(order).toEqual(["leave"]);
  await pass(codeTiming.correct - codeTiming.depart);
  expect(order).toEqual(["leave", "next"]);
});

test("a wrong code empties the boxes, keeps its message and is never sent again", async () => {
  const { view, spy, phase, field, put } = setup(code => Promise.resolve(code === "222222" ? right() : wrong()));
  put("111111");
  await pass(codeTiming.cycle);
  expect(phase()).toBe("wrong");
  expect(field.value).toBe("");
  expect(view.getByRole("alert").textContent).toBe("wrong");
  await pass(codeTiming.wrong);
  expect(phase()).toBe("entry");
  expect(view.getByRole("alert").textContent).toBe("wrong");
  put("111111");
  await pass(codeTiming.cycle);
  expect(phase()).toBe("wrong");
  expect(spy).toHaveBeenCalledTimes(1);
  put("2");
  expect(view.getByRole("alert").textContent).toBe("");
  put("222222");
  await pass(codeTiming.cycle);
  expect(phase()).toBe("correct");
  expect(spy).toHaveBeenCalledTimes(2);
});

test("a code that cannot be tried again shows its message before the page changes", async () => {
  const next = vi.fn();
  const { view, spy, phase, put } = setup(() => Promise.resolve(wrong(next)));
  put("111111");
  await pass(codeTiming.cycle);
  expect(phase()).toBe("wrong");
  put("222222");
  await pass(codeTiming.leave - 1);
  expect(next).not.toHaveBeenCalled();
  expect(view.getByRole("alert").textContent).toBe("wrong");
  await pass(1);
  expect(next).toHaveBeenCalledTimes(1);
  expect(spy).toHaveBeenCalledTimes(1);
});

test("no answer is not a wrong code: the digits stay and can be sent again", async () => {
  let tries = 0;
  const { view, phase, field, spy, put } = setup(() => ++tries === 1 ? Promise.resolve({ kind: "stopped", text: "offline" }) : Promise.resolve(right()));
  put("123456");
  await pass(codeTiming.cycle);
  expect(phase()).toBe("stopped");
  expect(field.value).toBe("123456");
  expect(field.getAttribute("aria-invalid")).toBe("false");
  fireEvent.click(view.getByText(t("retry")));
  await pass(codeTiming.cycle);
  expect(phase()).toBe("correct");
  expect(spy.mock.calls).toEqual([["123456"], ["123456"]]);
});

test("too many requests wait before the code can be sent again", async () => {
  const { view, spy, put } = setup(() => Promise.resolve({ kind: "stopped", text: "later", wait: 5000 }));
  put("123456");
  await pass(codeTiming.cycle);
  expect(view.queryByText(t("retry"))).toBeNull();
  put("12345");
  put("123457");
  await pass(1000);
  expect(spy).toHaveBeenCalledTimes(1);
  await pass(4000);
  expect(view.getByText(t("retry"))).toBeTruthy();
});

test("leaving during a check ends it", async () => {
  const next = vi.fn();
  const answer = later();
  const { view, put } = setup(() => answer.promise);
  put("123456");
  view.unmount();
  answer.resolve(right(next));
  await pass(5000);
  expect(next).not.toHaveBeenCalled();
});

test("the check can be started by hand instead", async () => {
  const { view, spy, field, put } = setup(() => Promise.resolve(right()));
  fireEvent.click(view.getByText(t("codeManual")));
  put("123");
  fireEvent.submit(field);
  expect(view.getByRole("alert").textContent).toBe(t("codeIncomplete"));
  put("123456");
  await pass(1000);
  expect(spy).not.toHaveBeenCalled();
  fireEvent.click(view.getByText(t("mfaVerify")));
  await pass(0);
  expect(spy).toHaveBeenCalledTimes(1);
  await pass(5000);
  // The choice is remembered while the app is open; put it back for the next test.
  view.unmount();
  const again = render(<CodeEntry label={label} locale={locale} check={spy} />);
  fireEvent.click(again.getByText(t("codeAuto")));
});
