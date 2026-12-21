// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { language } from "@rescuevision/i18n";
import { beforeEach, afterEach, expect, test, vi } from "vitest";
import { Appearance } from "./appearance";

beforeEach(() => {
  const values = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value); },
  });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  delete document.documentElement.dataset.wallpaper;
  delete document.documentElement.dataset.theme;
});

function setup(code: string) {
  const locale = language(code);
  const { t } = locale;
  const view = render(<Appearance locale={locale} />);
  const person = userEvent.setup();
  const dialog = view.getByRole("dialog", { hidden: true });
  // jsdom doesn't implement the browser's native modal methods.
  Object.assign(dialog, {
    showModal: () => { dialog.setAttribute("open", ""); },
    close: () => { dialog.removeAttribute("open"); },
  });
  const open = () => person.click(view.getByRole("button", { name: t("appearanceSettings") }));
  return { view, person, t, open };
}

test.each(["en", "ar"])("appearance updates the document and survives reopening (%s)", async code => {
  const { view, person, t, open } = setup(code);
  expect(view.queryByRole("dialog")).toBeNull();
  await open();
  expect(view.getByRole("dialog", { name: t("appearanceSettings") })).toBeTruthy();
  expect(view.getByRole("radio", { name: t("darkMode"), checked: true })).toBeTruthy();
  await person.click(view.getByRole("radio", { name: t("lightMode") }));
  expect(document.documentElement.dataset.theme).toBe("light");
  await person.click(view.getByRole("button", { name: t("closeSettings") }));
  expect(view.queryByRole("dialog")).toBeNull();
  view.unmount();
  delete document.documentElement.dataset.theme;
  const next = setup(code);
  expect(document.documentElement.dataset.theme).toBe("light");
  await next.open();
  expect(next.view.getByRole("radio", { name: t("lightMode"), checked: true })).toBeTruthy();
  await next.person.click(next.view.getByRole("radio", { name: t("darkMode") }));
  expect(document.documentElement.dataset.theme).toBe("dark");
});

test("blocked storage does not prevent appearance changes", async () => {
  const blocked = () => { throw new DOMException("Blocked", "SecurityError"); };
  vi.stubGlobal("localStorage", { getItem: blocked, setItem: blocked });
  const { view, person, t, open } = setup("en");
  await open();
  await person.click(view.getByRole("radio", { name: t("lightMode") }));
  expect(document.documentElement.dataset.theme).toBe("light");
});

test("stored backgrounds cannot override an agency preset", async () => {
  localStorage.setItem("rescuevision.wallpaper", "police");
  const { view, open } = setup("ar");
  await open();
  expect(view.getAllByRole("radio")).toHaveLength(2);
  expect(document.documentElement.dataset.wallpaper).toBeUndefined();
});

test.each(["ar", "en"])("display preferences survive a reload and can be reset (%s)", async code => {
  const first = setup(code);
  await first.open();
  const prefs = [["fieldScenes", "scenes"], ["fieldMotion", "motion"], ["fieldGlass", "glass"], ["deskCompact", "compact"]] as const;
  for (const [label, key] of prefs) {
    await first.person.click(first.view.getByRole("switch", { name: first.t(label) }));
    expect(document.documentElement.dataset[key]).toBe(key === "compact" ? "on" : "off");
  }
  first.view.unmount();
  const next = setup(code);
  await next.open();
  for (const [label, key] of prefs) {
    expect(next.view.getByRole("switch", { name: next.t(label), checked: key === "compact" })).toBeTruthy();
  }
  await next.person.click(next.view.getByRole("button", { name: next.t("deskReset") }));
  expect(next.view.getAllByRole("switch", { checked: true })).toHaveLength(3);
  expect(document.documentElement.dataset.compact).toBe("off");
});
