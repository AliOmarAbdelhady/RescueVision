import { Ambulance, Building2, ChartNoAxesCombined, Flame, HeartPulse, HardHat, LifeBuoy, Shield, ShieldUser, Siren } from "lucide-react";
import { useState } from "react";
import { ApiError, demoCrew, demoDesk, demoRoot, demoSession, type DemoPerson } from "@rescuevision/api";
import type { language } from "@rescuevision/i18n";

const icons = {
  government: Building2, ems: HeartPulse, police: Shield, fire: Flame, analyst: ChartNoAxesCombined, admin: ShieldUser,
  ambulance: Ambulance, rescue: HardHat, patrol: Siren, citizen: LifeBuoy,
};

const groups = [["demoDeskGroup", demoDesk], ["demoCrewGroup", demoCrew]] as const;

// One tap signs the visitor in as a fictional person. A citizen's session lives only in
// the open page, so the citizen screen opens it itself.
export function People({ locale }: { locale: ReturnType<typeof language> }) {
  const { t } = locale;
  const [busy, choose] = useState<DemoPerson>();
  const [problem, report] = useState<ApiError>();
  async function enter(person: DemoPerson) {
    choose(person);
    report(undefined);
    try {
      if (person !== "citizen") await demoSession(window.location.origin + demoRoot, person, "WEB");
      const inside = window.location.pathname === demoRoot + "/";
      window.location.assign(demoRoot + "/" + (person === "citizen" ? "#citizen" : ""));
      // Inside the demo, adding a fragment alone does not load the page again.
      if (inside && person === "citizen") window.location.reload();
    } catch (error) {
      report(error instanceof ApiError ? error : new ApiError(0));
      choose(undefined);
    }
  }
  return <div className="grid gap-6">
    {problem && <p role="alert">{t(problem.key)}</p>}
    {groups.map(([title, people]) => <section key={title} className="grid gap-3">
      <h3 className="text-base font-semibold text-fg-muted">{t(title)}</h3>
      <ul className="grid gap-3 sm:grid-cols-2">
        {people.map(person => {
          const Icon = icons[person];
          return <li key={person} className="grid"><button type="button" data-person="" disabled={Boolean(busy)} aria-busy={busy === person || undefined}
            onClick={() => { enter(person).catch(() => { report(new ApiError(0)); }); }}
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
  </div>;
}
