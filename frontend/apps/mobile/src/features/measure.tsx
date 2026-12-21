import { LocateFixed } from "lucide-react-native";
import { useState } from "react";
import { Text } from "react-native";
export { decimal, locationFields } from "@rescuevision/ui/native";
import { Action } from "@rescuevision/ui/native";
import type { language } from "@rescuevision/i18n";
import { foregroundFix } from "./services";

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
    <Action icon={LocateFixed} variant="secondary" label={t(finding ? "loading" : "sosLocate")} disabled={finding || busy}
      onPress={() => { locate().catch(() => { fail(true); }); }} />
    {failed && <Text accessibilityRole="alert" className="font-sans text-base font-medium text-severity-high">{t("sosManual")}</Text>}
    {measured && <Text className="font-mono text-sm text-fg">{measured}</Text>}
  </>;
}
