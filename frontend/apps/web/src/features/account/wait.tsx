import { ArrowLeft, Camera, KeyRound, ShieldCheck, X } from "lucide-react";
import type { Profile } from "@rescuevision/api";
import { Action, Bone, Skeleton, Slab, times } from "@rescuevision/ui";
import { roleLabel, type Locale } from "../common";
import { Avatar } from "./avatar";

// The head of the profile page. The person is known; only the code of the photo tools is on the way.
export function ProfileWait({ user, locale }: { user: Profile; locale: Locale }) {
  const { t } = locale;
  return <div className="col-span-full grid min-inline-0 gap-5">
    <span className="inline-flex min-block-11 items-center justify-self-start gap-2 text-sm font-semibold text-accent"><ArrowLeft aria-hidden className="block-4 inline-4 rtl:rotate-180" />{t("profileReturn")}</span>
    <div className="flex min-inline-0 flex-col items-start gap-5 sm:flex-row sm:flex-wrap sm:items-center">
      <Avatar user={user} large />
      <div className="grid min-inline-0 gap-2 sm:flex-1">
        <bdi className="text-2xl font-semibold tracking-tight">{user.full_name}</bdi>
        <span className="text-sm font-semibold text-gold">{roleLabel(t, user.role_code)}</span>
        <p className="text-sm"><Bone size="md" /></p>
      </div>
      <div className="grid gap-2"><Action icon={Camera} variant="secondary" label={t("profileChoose")} onPress={() => undefined} /><p className="text-sm text-fg-muted">{t("profileSessionWeb")}</p></div>
    </div>
  </div>;
}

// The second step of the sign-in, seen only when its code arrives later than the answer to the password.
export function ProofWait({ locale, setup }: { locale: Locale; setup?: boolean }) {
  const { t } = locale;
  return <Skeleton label={t("loading")}><div data-proof="" className="grid min-inline-0">
    {setup ? <Action pending icon={ShieldCheck} label={t("mfaStart")} onPress={() => undefined} /> : <>
      <p className="text-center text-lg font-semibold">{t("mfaTotp")}</p>
      <div className="mbs-5 grid grid-cols-6 gap-2 px-1">{times(6, index => <Slab key={index} className="block-16 rounded-lg" />)}</div>
      <div className="min-block-18 pbs-4 text-center text-sm"><Bone>{t("codeHint")}</Bone></div>
      <div className="grid gap-2">
        <span className="min-block-11 py-3 text-center text-sm"><Bone>{t("codeManual")}</Bone></span>
        <Action pending icon={KeyRound} variant="secondary" label={t("mfaUseRecovery")} onPress={() => undefined} />
        <Action pending icon={X} variant="secondary" label={t("cancel")} onPress={() => undefined} />
      </div>
    </>}
  </div></Skeleton>;
}
