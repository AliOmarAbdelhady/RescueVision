import contract from "../../../contracts/openapi.json";
import { expect, test } from "vitest";
import catalogue from "../../../contracts/notifications.json";
import { language, notificationText } from "./index";
import ar from "./ar.json";
import en from "./en.json";

test.each(["en", "ar"])("the inbox honours every published kind and field in %s", tag => {
  const { t } = language(tag);
  const messages = tag === "ar" ? ar : en;
  const keys = Object.keys(messages).filter(key => key.startsWith("notifications."));
  const published = Object.values(catalogue).flatMap(row => [row.title_key, row.body_key]).filter(Boolean);
  expect(keys.sort()).toEqual(published.sort());
  for (const [kind, spec] of Object.entries(catalogue)) {
    for (const field of ["title", "body"] as const) {
      const expected = spec[field === "title" ? "title_key" : "body_key"];
      for (const text of [...keys, "Warning"]) {
        const display = notificationText(t, { kind, title: text, body: text }, field);
        expect(display).toBe(text === expected ? messages[text as keyof typeof messages] : text);
      }
    }
  }
});

test.each([
  ["en", "Check the current route status before following it."],
  ["ar", "تحقق من حالة المسار الحالية قبل اتباعه."],
] as const)("route creation and invalidation share neutral guidance in %s", (tag, expected) => {
  const { title_key: title, body_key: body } = catalogue.ROUTE_CHANGED;
  expect(notificationText(language(tag).t, { kind: "ROUTE_CHANGED", title, body }, "body")).toBe(expected);
});

test("every notification kind in the REST contract has a catalogue entry", () => {
  expect(Object.keys(catalogue).sort()).toEqual([...contract.components.schemas.Notification.properties.kind.enum].sort());
});
