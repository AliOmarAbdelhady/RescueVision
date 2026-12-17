import { expect, test } from "vitest";
import { language } from "./index";
import en from "./en.json";
import ar from "./ar.json";

test("catalogues match with identical placeholders", () => {
  expect(Object.keys(en).sort()).toEqual(Object.keys(ar).sort());
  const slots = (value: string) => value.match(/\{\w+\}/g)?.sort() ?? [];
  for (const key of Object.keys(en) as (keyof typeof en)[]) {
    expect(ar[key].trim()).toBeTruthy();
    expect(en[key].trim()).toBeTruthy();
    expect(slots(en[key])).toEqual(slots(ar[key]));
  }
});

test("regional Arabic mirrors and unsupported languages fall back", () => {
  expect(language("ar-EG").dir).toBe("rtl");
  expect(language("fr").t("appName")).toBe(en.appName);
});

test.each(["en", "ar"])("the jurisdiction map has a distinct landmark in %s", locale => {
  const { t } = language(locale);
  expect(t("jurisdictionMap")).not.toBe(t("jurisdiction"));
});
