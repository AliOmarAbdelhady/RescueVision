import { BellOff, BellRing } from "lucide-react-native";
import { useEffect, useRef, useState } from "react";
import { Text } from "react-native";
import type { StaffSession } from "@rescuevision/api";
import type { language } from "@rescuevision/i18n";
import { FieldPanel, Action } from "@rescuevision/ui/native";
import { requestDevice } from "../services";
import { message } from "../status";

interface Props {
  session: StaffSession;
  actor: string;
  locale: ReturnType<typeof language>;
  lock: (busy: boolean) => void;
}

export function Device({ session, actor, locale, lock }: Props) {
  const { t } = locale;
  const active = useRef(true);
  const [busy, wait] = useState(false);
  const [error, report] = useState<string>();
  useEffect(() => {
    active.current = true;
    return () => { active.current = false; };
  }, []);
  const [registered, show] = useState(session.registered);
  if (!registered && process.env.EXPO_PUBLIC_PUSH_ENABLED === "false") return null;
  async function change() {
    if (busy) return;
    wait(true);
    report(undefined);
    try {
      const input = registered ? undefined : await requestDevice(t("deviceChannel"));
      if (!active.current) return;
      if (input === null) {
        report(t("deviceDenied"));
        return;
      }
      lock(true);
      await session.setDevice(actor, input);
    } finally {
      if (active.current) { show(session.registered()); lock(false); wait(false); }
    }
  }
  return <FieldPanel motif="reports">
    <Text className="font-sans text-sm text-fg-muted">{t(registered ? "deviceSaved" : "deviceOff")}</Text>
    {error && <Text accessibilityRole="alert" className="font-sans text-base font-medium text-severity-high">{error}</Text>}
    <Action icon={registered ? BellOff : BellRing} variant="secondary" disabled={busy} label={t(busy ? "loading" : registered ? "deviceRemove" : "deviceAdd")}
      onPress={() => { change().catch((cause: unknown) => { report(message(locale, cause)); }); }} />
  </FieldPanel>;
}
