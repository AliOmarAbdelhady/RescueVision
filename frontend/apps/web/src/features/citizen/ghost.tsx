import { ChevronRight, ClipboardList, LifeBuoy, LogOut, ShieldCheck } from "lucide-react";
import type { ReactNode } from "react";
import { Action, Bearing, Bone, Field, Skeleton, times } from "@rescuevision/ui";
import { type Locale } from "../common";
import { cycle, Known } from "../ghosts";

const nothing = () => undefined;

export function ServicesFrame({ locale, state, busy, logout, children }: {
  locale: Locale; state: ReactNode; busy: boolean; logout: () => void; children: ReactNode;
}) {
  const { t } = locale;
  return <section data-services="" className="grid min-inline-0 gap-5">
    <div data-identity="" className="flex flex-wrap items-center gap-3">
      <Bearing />
      <div className="me-auto grid gap-2">
        <h2 className="text-2xl font-semibold">{t("citizenProfile")}</h2>
        <p className="flex items-center gap-2 text-sm text-fg-muted">{state}</p>
      </div>
      <Action icon={LogOut} variant="secondary" label={t("logout")} disabled={busy} onPress={logout} />
    </div>
    {children}
  </section>;
}

export function ServiceChoices({ locale, busy, choose }: { locale: Locale; busy: boolean; choose: (screen: "help" | "history") => void }) {
  return <div data-panel="" className="grid gap-3 sm:grid-cols-2">
    <Action icon={LifeBuoy} label={locale.t("helpStart")} disabled={busy} onPress={() => { choose("help"); }} />
    <Action icon={ClipboardList} variant="secondary" disabled={busy} label={locale.t("citizenRequests")} onPress={() => { choose("history"); }} />
  </div>;
}

export function CitizenTitle({ locale }: { locale: Locale }) {
  return <h2 className="flex items-center gap-3 text-3xl font-semibold tracking-tight">
    <LifeBuoy aria-hidden className="block-6 inline-6 shrink-0 text-gold" />{locale.t("citizenEntry")}
  </h2>;
}

// In the demo the visitor goes straight to the citizen's own page. Elsewhere the phone number comes first.
export function CitizenGhost({ demo, locale }: { demo: boolean; locale: Locale }) {
  const { t } = locale;
  return <Skeleton label={t("loading")}>{demo ?
    <ServicesFrame locale={locale} busy={false} logout={nothing} state={<><ShieldCheck aria-hidden className="block-4 inline-4 text-accent" /><Bone>{t("citizenVerified")}</Bone></>}>
      <ServiceChoices locale={locale} busy={false} choose={nothing} />
    </ServicesFrame> :
    <section data-access="" className="grid min-inline-0 gap-5">
      <CitizenTitle locale={locale} />
      <Field label={t("citizenPhone")} value="" maxLength={20} onChange={nothing} />
      <Known primary icon={ShieldCheck} label={t("citizenSend")} />
      <Known icon={ShieldCheck} label={t("staffEntry")} />
    </section>}</Skeleton>;
}

export function OutcomeFrame({ children }: { children: ReactNode }) {
  return <div className="grid gap-1 border-s-2 border-accent ps-3">{children}</div>;
}
export function HistoryWait({ locale }: { locale: Locale }) {
  return <ul className="divide-y divide-border">{times(2, index => <li key={index} className="grid min-inline-0 gap-3 py-4">
    <div className="flex flex-wrap items-baseline justify-between gap-2">
      <h3 className="text-lg font-semibold"><Bone size={cycle(index)} /></h3><span className="text-sm text-fg-muted"><Bone size="md" /></span>
    </div>
    <span className="font-mono text-xs"><Bone size="xl" /></span>
    <Known icon={ChevronRight} label={locale.t("citizenDetails")} expanded={false} />
    <OutcomeFrame><p className="font-medium"><Bone size="md" /></p></OutcomeFrame>
  </li>)}</ul>;
}
