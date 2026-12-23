import { KeyRound, ShieldCheck, X } from "lucide-react-native";
import { useState } from "react";
import { Text, View } from "react-native";
import { ApiError, codeAnswer, useEnrollment, validProof, type Challenge, type Profile, type StaffSession } from "@rescuevision/api";
import type { language } from "@rescuevision/i18n";
import { Action, Field, phoneDigits } from "@rescuevision/ui/native";
import { CodeEntry, Passage, type CodeAnswer } from "@rescuevision/ui/native-code";

type Locale = ReturnType<typeof language>;
type Method = Parameters<Challenge["verify"]>[0];

// Recovery codes are 16 characters and are typed once in a while, so they keep a normal field.
function Recovery({ locale, verify, cancel, back, hidden }: {
  locale: Locale; verify: (code: string) => Promise<CodeAnswer>; cancel: () => void; back: () => void; hidden: boolean;
}) {
  const { t } = locale;
  const [code, set] = useState("");
  const [busy, lock] = useState(false);
  const [invalid, warn] = useState(false);
  if (hidden) return null;
  return <View className="gap-4">
    <Field label={t("mfaRecovery")} secret value={code} maxLength={16} readOnly={busy}
      onChange={value => { set(phoneDigits(value)); warn(false); }} error={invalid ? t("invalidField") : undefined} />
    <Action icon={ShieldCheck} label={t(busy ? "loading" : "mfaVerify")} disabled={busy} onPress={() => {
      if (!validProof("RECOVERY", code)) { warn(true); return; }
      lock(true);
      // This screen is used once: whatever the server says, the answer is on the next one.
      verify(code).then(answer => { answer.next?.(); }).catch(() => { warn(true); }).finally(() => { lock(false); });
    }} />
    <Action icon={KeyRound} label={t("mfaUseTotp")} disabled={busy} variant="secondary" onPress={back} />
    <Action icon={X} label={t("cancel")} variant="secondary" onPress={cancel} />
  </View>;
}

export function Proof({ locale, verify, cancel, hidden }: {
  locale: Locale; verify: (method: Method, code: string) => Promise<CodeAnswer>; cancel: () => void; hidden: boolean;
}) {
  const { t } = locale;
  const [method, select] = useState<Method>("TOTP");
  if (method === "RECOVERY") return <Recovery locale={locale} hidden={hidden} cancel={cancel} back={() => { select("TOTP"); }} verify={code => verify("RECOVERY", code)} />;
  return <CodeEntry label={t("mfaTotp")} locale={locale} hidden={hidden} check={code => verify("TOTP", code)}>
    {code => <>
      <Action icon={KeyRound} label={t("mfaUseRecovery")} disabled={code.busy} variant="secondary" onPress={() => { select("RECOVERY"); }} />
      <Action icon={X} label={t("cancel")} disabled={code.phase === "correct"} variant="secondary" onPress={code.leaving ? code.skip : cancel} />
    </>}
  </CodeEntry>;
}

export function Setup({ session, actor, locale, finish, hidden, cancel }: {
  session: StaffSession; actor: string; locale: Locale; finish: (user: Profile | null) => void;
  hidden: boolean; cancel?: () => void;
}) {
  const { t } = locale;
  const { stage, error, busy, advance, prove, restart, fail } = useEnrollment(session.client, actor, session.refreshProfile, finish);
  // The code entry stays mounted, so a check that is running is not lost or sent again.
  if (hidden && stage.step !== "confirm") return null;
  const next = () => { advance().catch(() => { fail(new ApiError(0)); }); };
  return <View className="gap-4">
    {error && <Text accessibilityRole="alert" className="font-sans text-base font-medium text-severity-high">{t(error.key)}</Text>}
    {stage.step === "confirm" ? <>
      {!hidden && <Text className="font-sans text-base text-fg">{t("mfaManual")}</Text>}
      {!hidden && <Text className="font-mono text-sm text-fg">{stage.secret}</Text>}
      <CodeEntry label={t("mfaTotp")} locale={locale} hidden={hidden} check={code => codeAnswer(() => prove(code),
        { t, wrong: () => t("codeWrong") + " " + t("codeAgainApp"), after: restart })} />
    </> : <>
      {stage.step === "save" && <Passage to className="gap-4">
        <Text className="font-sans text-base text-fg">{t("mfaSave")}</Text>
        {stage.codes.map((code, index) => <Text key={index} className="font-mono text-sm text-fg">{code}</Text>)}
      </Passage>}
      <Action icon={ShieldCheck} disabled={busy} label={t(busy ? "loading" : stage.step === "save" ? "mfaSaved" :
        stage.step === "refresh" ? "mfaRefresh" : "mfaStart")} onPress={next} />
    </>}
    {!hidden && cancel && (stage.step === "start" || stage.step === "confirm") &&
      <Action icon={X} label={t("cancel")} disabled={busy} variant="secondary" onPress={cancel} />}
  </View>;
}
