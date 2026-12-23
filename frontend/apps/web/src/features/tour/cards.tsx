import { Ambulance, Building2, ChartNoAxesCombined, Flame, HardHat, HeartPulse, LifeBuoy, Shield, ShieldUser, Siren } from "lucide-react";
import { demoCrew, demoDesk, type DemoPerson } from "@rescuevision/api";
import type { language } from "@rescuevision/i18n";

type Locale = ReturnType<typeof language>;
const icons = {
  government: Building2, ems: HeartPulse, police: Shield, fire: Flame, analyst: ChartNoAxesCombined, admin: ShieldUser,
  ambulance: Ambulance, rescue: HardHat, patrol: Siren, citizen: LifeBuoy,
};
const groups = [["demoDeskGroup", demoDesk], ["demoCrewGroup", demoCrew]] as const;

export function PeopleCards({ locale, busy, enter }: { locale: Locale; busy?: DemoPerson; enter: (person: DemoPerson) => void }) {
  const { t } = locale;
  return <>
    {groups.map(([title, people]) => <section key={title} className="grid gap-3">
      <h3 className="text-base font-semibold text-fg-muted">{t(title)}</h3>
      <ul className="grid gap-3 sm:grid-cols-2">
        {people.map(person => {
          const Icon = icons[person];
          return <li key={person} className="grid"><button type="button" data-person="" disabled={Boolean(busy)} aria-busy={busy === person || undefined}
            onClick={() => { enter(person); }}
            className="flex items-start gap-3 rounded-xl border border-border bg-field/70 p-4 text-start hover:border-accent disabled:opacity-60">
            <Icon aria-hidden className="mbs-0.5 block-6 inline-6 shrink-0 text-accent" />
            <span className="grid gap-1">
              <span className="font-semibold">{t(busy === person ? "loading" : `demo.${person}`)}</span>
              <span className="text-sm text-fg-muted">{t(`demoTry.${person}`)}</span>
            </span>
          </button></li>;
        })}
      </ul>
    </section>)}
    <p className="text-sm text-fg-muted">{t("demoReset")}</p>
  </>;
}

// Every word on these cards is known, so they show at once. They answer when their code is here.
export function PeopleGhost({ locale }: { locale: Locale }) {
  return <div role="status" data-skeleton="">
    <span className="sr-only">{locale.t("loading")}</span>
    <div aria-hidden inert className="grid gap-6"><PeopleCards locale={locale} enter={() => undefined} /></div>
  </div>;
}
