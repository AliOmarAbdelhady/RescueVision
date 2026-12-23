import { Fingerprint, KeyRound } from "lucide-react-native";
import { useEffect, useState, type ReactNode } from "react";
import { Text, View } from "react-native";
import * as Local from "expo-local-authentication";
import { Action, FieldPanel } from "@rescuevision/ui/native";
import type { language } from "@rescuevision/i18n";
import type { Credentials } from "../services";
import { CitizenGhost, StaffGhost, useSigned } from "./entry";

interface Props { store: Credentials; locale: ReturnType<typeof language> }

export function BiometricSetting({ store, paused, locale: { t } }: Props & { paused?: boolean }) {
  const [visible, show] = useState(store.enabled);
  const [busy, wait] = useState(false);
  const [error, fail] = useState(false);
  useEffect(() => {
    if (!store.enabled()) store.available().then(show).catch(() => { show(false); });
  }, [store]);
  function change() {
    wait(true);
    fail(false);
    const task = store.enabled() ? store.disable().then(() => true) : store.enable(t("bioPrompt"));
    task.then(ok => { fail(!ok); }).catch(() => { fail(true); }).finally(() => { wait(false); });
  }
  return visible ? <>
    <Action icon={Fingerprint} variant="secondary" disabled={busy || paused} label={t(store.enabled() ? "bioOff" : "bioOn")} onPress={change} />
    {error && <Text accessibilityRole="alert" className="font-sans text-base text-severity-high">{t("bioFailed")}</Text>}
  </> : null;
}

export function Unlock({ store, locale, children, citizen, start }: Props & {
  children: ReactNode; citizen?: boolean; start?: () => Promise<boolean>;
}) {
  const { t } = locale;
  const signed = useSigned(store);
  const [state, set] = useState<"busy" | "ready" | "retry">("busy");
  useEffect(() => {
    let active = true;
    const current = () => active;
    async function restore() {
      if (await start?.() || !current()) return;
      await store.unlock(t("bioPrompt"));
      if (active) set("ready");
    }
    restore().catch(() => { if (active) set("retry"); });
    return () => { active = false; };
  }, [store, start, t]);
  function run(operation: () => Promise<void>) {
    set("busy");
    operation().then(() => { set("ready"); }).catch(() => { set("retry"); });
  }
  if (state === "ready") return children;
  if (state === "busy") return citizen ? <CitizenGhost locale={locale} signed={signed} /> : <StaffGhost locale={locale} signed={signed} />;
  return <View className="mx-5 my-10"><FieldPanel tone="identity">
      <Text accessibilityRole="alert" className="font-sans text-base text-fg">{t("bioLocked")}</Text>
      <Action icon={Fingerprint} label={t("bioPrompt")} onPress={() => { run(() => store.unlock(t("bioPrompt"))); }} />
      <Action icon={Fingerprint} variant="secondary" label={t("bioDevice")} onPress={() => { run(async () => {
        const result = await Local.authenticateAsync({ promptMessage: t("bioDevice"), disableDeviceFallback: false });
        if (!result.success) throw new Error("Device locked");
        await store.unlock(t("bioPrompt"));
      }); }} />
      <Action icon={KeyRound} variant="secondary" label={t(citizen ? "bioCode" : "bioPassword")} onPress={() => { run(store.usePassword); }} />
  </FieldPanel></View>;
}
