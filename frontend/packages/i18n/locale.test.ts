import { expect, test } from "vitest";
import { jobFailure, language, rejection } from "./index";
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

test("refused uploads and failed jobs never show a raw code", () => {
  for (const tag of ["en", "ar"]) {
    const { t } = language(tag);
    expect(rejection(t, "duplicate")).toBe(t("rejectDuplicate"));
    for (const code of ["scanner_v9", "constructor", null]) expect(rejection(t, code)).toBe(t("rejectOther"));
    expect(jobFailure(t, "ai_unavailable")).toBe(t("failureModel"));
    expect(jobFailure(t, "toString")).toBe(t("failureOther"));
  }
});
