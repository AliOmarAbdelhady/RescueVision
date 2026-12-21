import type { language } from "@rescuevision/i18n";

type Translate = ReturnType<typeof language>["t"];

// Map properties are strings rather than OpenAPI enums. Only resolve category
// codes, never a free-text field, an unrelated message key or a prototype member.
export function category(t: Translate, code: string) {
  const key = /^[A-Z][A-Z0-9_]*$/.test(code) ? code : "UNKNOWN";
  const label = t(key as Parameters<Translate>[0]) as string | undefined;
  return label ?? t("UNKNOWN");
}
