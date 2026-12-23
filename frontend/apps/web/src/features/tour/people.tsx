import { useState } from "react";
import { ApiError, demoRoot, demoSession, type DemoPerson } from "@rescuevision/api";
import type { language } from "@rescuevision/i18n";
import { noteSigned } from "../signed";
import { PeopleCards } from "./cards";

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
      noteSigned(person !== "citizen");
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
    <PeopleCards locale={locale} busy={busy} enter={person => { enter(person).catch(() => { report(new ApiError(0)); }); }} />
  </div>;
}
