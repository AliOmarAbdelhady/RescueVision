import { KeyRound, ShieldCheck, X } from "lucide-react-native";
import { useState } from "react";
import { Text, View } from "react-native";
import { ApiError, useEnrollment, validProof, type Challenge, type Profile, type StaffSession } from "@rescuevision/api";
import type { language } from "@rescuevision/i18n";
import { Action, Field } from "@rescuevision/ui/native";

type Locale = ReturnType<typeof language>;
type Method = Parameters<Challenge["verify"]>[0];

export function Proof({ locale, verify, cancel }: {
  locale: Locale; verify: (method: Method, code: string) => Promise<void>; cancel?: () => void;
}) {
  const { t } = locale;
  const [method, select] = useState<Method>("TOTP");
  const [code, set] = useState("");
  const [busy, lock] = useState(false);
  const [invalid, warn] = useState(false);
  const totp = method === "TOTP";
  return <View className="gap-4">
    <Field label={t(totp ? "mfaTotp" : "mfaRecovery")} secret value={code} maxLength={totp ? 6 : 16}
      onChange={value => { set(value.replace(/[٠-٩]/g, digit => String(digit.charCodeAt(0) - 1632))); warn(false); }}
      error={invalid ? t("invalidField") : undefined} />
    <Action icon={ShieldCheck} label={t(busy ? "loading" : "mfaVerify")} disabled={busy} onPress={() => {
      if (!validProof(method, code)) { warn(true); return; }
      set("");
      lock(true);
      verify(method, code).catch(() => { warn(true); }).finally(() => { lock(false); });
    }} />
    {cancel && <>
      <Action icon={KeyRound} label={t(totp ? "mfaUseRecovery" : "mfaUseTotp")} disabled={busy} variant="secondary"
        onPress={() => { set(""); warn(false); select(totp ? "RECOVERY" : "TOTP"); }} />
      <Action icon={X} label={t("cancel")} disabled={busy} variant="secondary" onPress={cancel} />
    </>}
  </View>;
}

export function Setup({ session, actor, locale, finish, hidden, cancel }: {
  session: StaffSession; actor: string; locale: Locale; finish: (user: Profile | null) => void;
  hidden: boolean; cancel?: () => void;
}) {
  const { t } = locale;
  const { stage, error, busy, advance, fail } = useEnrollment(session.client, actor, session.refreshProfile, finish);
  if (hidden) return null;
  const next = () => { advance().catch(() => { fail(new ApiError(0)); }); };
  return <View className="gap-4">
    {error && <Text accessibilityRole="alert" className="font-sans text-base font-medium text-severity-high">{t(error.key)}</Text>}
    {stage.step === "confirm" ? <>
      <Text className="font-sans text-base text-fg">{t("mfaManual")}</Text>
      <Text className="font-mono text-sm text-fg">{stage.secret}</Text>
      <Proof locale={locale} verify={(_, code) => advance(code)} />
    </> : <>
      {stage.step === "save" && <>
        <Text className="font-sans text-base text-fg">{t("mfaSave")}</Text>
        {stage.codes.map((code, index) => <Text key={index} className="font-mono text-sm text-fg">{code}</Text>)}
      </>}
      <Action icon={ShieldCheck} disabled={busy} label={t(busy ? "loading" : stage.step === "save" ? "mfaSaved" :
        stage.step === "refresh" ? "mfaRefresh" : "mfaStart")} onPress={next} />
    </>}
    {cancel && (stage.step === "start" || stage.step === "confirm") &&
      <Action icon={X} label={t("cancel")} disabled={busy} variant="secondary" onPress={cancel} />}
  </View>;
}
