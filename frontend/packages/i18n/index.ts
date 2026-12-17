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
// Only the expected catalogue key for this notification kind and field is translated.
const kinds = { SOS: "sos", ASSIGNMENT: "assignment", INVITATION: "invitation", ROUTE_CHANGED: "route_changed" } as const;
export function notificationText(t: Locale["t"], row: { kind: string; title: string; body: string }, field: "title" | "body") {
  if (!Object.hasOwn(kinds, row.kind)) return row[field];
  const expected = `notifications.${kinds[row.kind as keyof typeof kinds]}.${field}` as const;
  return row[field] === expected ? t(expected) : row[field];
}

export const requestStates = {
  RECEIVED: "citizenReceived", VERIFYING: "citizenVerifying", VERIFIED: "citizenVerifiedRequest",
  DUPLICATE: "citizenDuplicate", REJECTED: "citizenRejected", CONVERTED: "citizenConverted",
} as const;
