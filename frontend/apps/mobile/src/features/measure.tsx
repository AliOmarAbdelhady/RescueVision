import { useState } from "react";
import { Text } from "react-native";
import { z } from "zod";
import { Action } from "@rescuevision/ui/native";
import type { language } from "@rescuevision/i18n";
import { foregroundFix } from "./services";

export const decimal = z.string().trim().transform(value => value.replace(/[٠-٩]/g, digit => String(digit.charCodeAt(0) - 1632))
  .replace(/[۰-۹]/g, digit => String(digit.charCodeAt(0) - 1776)).replace("٫", "."))
  .pipe(z.string().regex(/^-?\d+(?:\.\d+)?$/)).transform(Number);
export const locationFields = z.object({
  latitude: decimal.pipe(z.number().min(-90).max(90)),
  longitude: decimal.pipe(z.number().min(-180).max(180)),
  sosAccuracy: decimal.pipe(z.number().min(0.01).max(10000)),
});

export function Measure({ locale, stamp, apply, busy }: {
  locale: ReturnType<typeof language>; stamp?: number; busy: boolean;
  apply: (fix: { lat: number; lon: number; accuracy: number; timestamp: number }) => void;
}) {
  const { t } = locale;
  const [finding, wait] = useState(false);
  const [failed, fail] = useState(false);
  async function locate() {
    wait(true);
    fail(false);
    try {
      const fix = await foregroundFix();
      if (typeof fix?.accuracy !== "number") { fail(true); return; }
      apply({ ...fix, accuracy: fix.accuracy });
    } finally { wait(false); }
  }
  const measured = stamp === undefined ? undefined : t("sosFix").replace("{time}", new Date(stamp).toLocaleString(locale.locale));
  return <>
    <Action variant="secondary" label={t(finding ? "loading" : "sosLocate")} disabled={finding || busy}
      onPress={() => { locate().catch(() => { fail(true); }); }} />
    {failed && <Text accessibilityRole="alert" className="font-sans text-base font-medium text-severity-high">{t("sosManual")}</Text>}
    {measured && <Text className="font-mono text-sm text-fg">{measured}</Text>}
  </>;
}
