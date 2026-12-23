import { ClipboardList } from "lucide-react";
import { cases } from "@rescuevision/api";
import { Action } from "@rescuevision/ui";
import { Results } from "../common";
import type { Props } from "./manage";
import type { Navigation } from "./search";
import { Known } from "../ghosts";

type Input = Omit<Props, "user"> & { navigation: Navigation; incident: string; mission: string };

export default function Links({ navigation, client, scope, locale, incident, mission }: Input) {
  const { t } = locale;
  const query = cases(client, scope, incident).useCases(false);
  const matches = query.isSuccess && query.isFetchedAfterMount && query.fetchStatus === "idle" ?
    query.data.pages.flatMap(page => page.items.filter(row => row.assigned_mission_id === mission)) : undefined;
  return <Results locale={locale} query={query} pending={<Known icon={ClipboardList} name="md" />}>
    {query.fetchStatus === "paused" && <p role="status">{t("stale")}</p>}
    {matches && <>
      {query.hasNextPage && <p>{t("missionCasePages")}</p>}
      {!matches.length && <p>{t(query.hasNextPage ? "missionCaseEmpty" : "noRecords")}</p>}
      {matches.map(row => <article key={row.id}>
        <Action icon={ClipboardList} label={row.code} variant="secondary" onPress={() => {
          navigation.select({ ...navigation.selection, incident, mission, caseId: row.id });
        }} />
        <p>{t(row.status)}</p>
      </article>)}
    </>}
  </Results>;
}
