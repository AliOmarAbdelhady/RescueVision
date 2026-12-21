import { KeyRound, ShieldCheck, X } from "lucide-react";
import { useState } from "react";
import { ApiError, profile, useEnrollment, validProof, type Challenge, type Gateway, type Profile } from "@rescuevision/api";
import type { language } from "@rescuevision/i18n";
import { Action, Field } from "@rescuevision/ui";
import { ascii } from "../common";

type Locale = ReturnType<typeof language>;
type Method = Parameters<Challenge["verify"]>[0];

export function Proof({ locale, verify, cancel }: {
  locale: Locale;
  verify: (method: Method, code: string) => Promise<void>;
  cancel?: () => void;
}) {
  const { t } = locale;
  const [method, select] = useState<Method>("TOTP");
  const [code, set] = useState("");
  const [busy, lock] = useState(false);
  const [invalid, warn] = useState(false);
  const totp = method === "TOTP";
  return <form data-proof="" className="grid min-inline-0 gap-4" onSubmit={event => {
    event.preventDefault();
    if (busy) return;
    if (!validProof(method, code)) { warn(true); return; }
    set("");
    lock(true);
    verify(method, code).catch(() => { warn(true); }).finally(() => { lock(false); });
  }}>
    <Field label={t(totp ? "mfaTotp" : "mfaRecovery")} secret value={code} maxLength={totp ? 6 : 16}
      onChange={value => { set(ascii(value)); warn(false); }} error={invalid ? t("invalidField") : undefined} />
    <Action icon={ShieldCheck} label={t(busy ? "loading" : "mfaVerify")} disabled={busy} submit onPress={() => undefined} />
    {cancel && <>
      <Action icon={KeyRound} label={t(totp ? "mfaUseRecovery" : "mfaUseTotp")} disabled={busy} variant="secondary"
        onPress={() => { set(""); warn(false); select(totp ? "RECOVERY" : "TOTP"); }} />
      <Action icon={X} label={t("cancel")} disabled={busy} variant="secondary" onPress={cancel} />
    </>}
  </form>;
}

export function Setup({ client, actor, locale, finish, cancel }: {
  cancel?: () => void; client: Gateway; actor: string; locale: Locale; finish: (user: Profile | null) => void;
}) {
  const { t } = locale;
  const { stage, error, busy, advance, fail } = useEnrollment(client, actor, () => profile(client), finish);
  const next = () => { advance().catch(() => { fail(new ApiError(0)); }); };
  return <div data-proof="" className="grid min-inline-0 gap-4">
    {error && <p role="alert">{t(error.key)}</p>}
    {stage.step === "confirm" ? <>
      <p>{t("mfaManual")}</p>
      <bdi dir="ltr" className="wrap-anywhere">{stage.secret}</bdi>
      <Proof locale={locale} verify={(_, code) => advance(code)} />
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
