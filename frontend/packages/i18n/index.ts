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

type Locale = ReturnType<typeof language>;
type Key = keyof typeof en;
// Server notifications carry catalogue keys; hazard rules carry their own authored text, shown as written.
const keys: readonly string[] = ["sos", "assignment", "invitation", "route_changed"]
  .flatMap(kind => ["notifications." + kind + ".title", "notifications." + kind + ".body"]);
export function notificationText(t: Locale["t"], value: string) {
  return keys.includes(value) ? t(value as Key) : value;
}
