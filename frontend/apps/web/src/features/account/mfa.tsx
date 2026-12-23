import { KeyRound, ShieldCheck, X } from "lucide-react";
import { useLayoutEffect, useRef, useState } from "react";
import { ApiError, codeAnswer, profile, useEnrollment, validProof, type Challenge, type Gateway, type Profile } from "@rescuevision/api";
import type { language } from "@rescuevision/i18n";
import { Action, CodeEntry, Field, type CodeAnswer } from "@rescuevision/ui";
import { ascii } from "../common";

type Locale = ReturnType<typeof language>;
type Method = Parameters<Challenge["verify"]>[0];

// Recovery codes are 16 characters and are typed once in a while, so they keep a normal field.
function Recovery({ locale, verify, cancel, back }: {
  locale: Locale; verify: (code: string) => Promise<CodeAnswer>; cancel: () => void; back: () => void;
}) {
  const { t } = locale;
  const [code, set] = useState("");
  const [busy, lock] = useState(false);
  const [invalid, warn] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  useLayoutEffect(() => { form.current?.querySelector("input")?.focus({ preventScroll: true }); }, []);
  return <form ref={form} className="grid min-inline-0 gap-2" onSubmit={event => {
    event.preventDefault();
    if (busy) return;
    if (!validProof("RECOVERY", code)) { warn(true); return; }
    lock(true);
    // This screen is used once: whatever the server says, the answer is on the next one.
    verify(code).then(answer => { answer.next?.(); }).catch(() => { warn(true); }).finally(() => { lock(false); });
  }}>
    <div data-code-swap="" className="grid content-center">
      <Field label={t("mfaRecovery")} secret value={code} maxLength={16} readOnly={busy}
        onChange={value => { set(ascii(value)); warn(false); }} error={invalid ? t("invalidField") : undefined} />
    </div>
    <Action icon={ShieldCheck} label={t(busy ? "loading" : "mfaVerify")} disabled={busy} submit onPress={() => undefined} />
    <Action icon={KeyRound} label={t("mfaUseTotp")} disabled={busy} variant="secondary" onPress={back} />
    <Action icon={X} label={t("cancel")} variant="secondary" onPress={cancel} />
  </form>;
}

export function Proof({ locale, verify, cancel }: {
  locale: Locale; verify: (method: Method, code: string) => Promise<CodeAnswer>; cancel: () => void;
}) {
  const { t } = locale;
  const [method, select] = useState<Method>("TOTP");
  return <div data-proof="" className="grid min-inline-0">
    {method === "TOTP" ? <CodeEntry label={t("mfaTotp")} locale={locale} check={code => verify("TOTP", code)}>
      {code => <>
        <Action icon={KeyRound} label={t("mfaUseRecovery")} disabled={code.busy} variant="secondary" onPress={() => { select("RECOVERY"); }} />
        <Action icon={X} label={t("cancel")} disabled={code.phase === "correct"} variant="secondary" onPress={code.leaving ? code.skip : cancel} />
      </>}
    </CodeEntry> : <Recovery locale={locale} cancel={cancel} back={() => { select("TOTP"); }} verify={code => verify("RECOVERY", code)} />}
  </div>;
}

export function Setup({ client, actor, locale, finish, cancel }: {
  cancel?: () => void; client: Gateway; actor: string; locale: Locale; finish: (user: Profile | null) => void;
}) {
  const { t } = locale;
  const { stage, error, busy, advance, prove, restart, fail } = useEnrollment(client, actor, () => profile(client), finish);
  const next = () => { advance().catch(() => { fail(new ApiError(0)); }); };
  return <div data-proof="" className="grid min-inline-0 gap-4">
    {error && <p role="alert">{t(error.key)}</p>}
    {stage.step === "confirm" ? <>
      <p>{t("mfaManual")}</p>
      <bdi dir="ltr" className="wrap-anywhere">{stage.secret}</bdi>
      <CodeEntry label={t("mfaTotp")} locale={locale} check={code => codeAnswer(() => prove(code),
        { t, wrong: () => t("codeWrong") + " " + t("codeAgainApp"), after: restart })} />
    </> : <>
      {stage.step === "save" && <>
        <p>{t("mfaSave")}</p>
        <ul>{stage.codes.map((code, index) => <li key={index}><bdi dir="ltr">{code}</bdi></li>)}</ul>
      </>}
      <Action icon={ShieldCheck} disabled={busy} label={t(busy ? "loading" : stage.step === "save" ? "mfaSaved" :
        stage.step === "refresh" ? "mfaRefresh" : "mfaStart")} onPress={next} />
    </>}
    {cancel && (stage.step === "start" || stage.step === "confirm") &&
      <Action icon={X} label={t("cancel")} disabled={busy} variant="secondary" onPress={cancel} />}
  </div>;
}
