import en from "./en.json";
import ar from "./ar.json";

export function language(tag: string) {
  const locale = /^ar(?:-|$)/i.test(tag) ? "ar" : "en";
  const messages = locale === "ar" ? ar : en;
  return {
    locale,
    dir: locale === "ar" ? "rtl" : "ltr",
    t: (key: keyof typeof en) => messages[key],
  } as const;
}
