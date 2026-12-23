import { ArrowLeft, ChevronRight, ChevronsLeft, History } from "lucide-react";
import { useState } from "react";
import type { CitizenSession, components } from "@rescuevision/api";
import { requestStates, type language } from "@rescuevision/i18n";
import { Bone, Action } from "@rescuevision/ui";
import { Results } from "../common";
import { HistoryWait, OutcomeFrame } from "./ghost";

type RequestRow = components["schemas"]["HelpRequest"];
type Locale = ReturnType<typeof language>;
interface Props {
  api: ReturnType<CitizenSession["requests"]>;
  locale: Locale;
  close: () => void;
}

function Outcome({ row, locale }: { row: RequestRow; locale: Locale }) {
  return <OutcomeFrame>
    <p className="font-medium">{locale.t(requestStates[row.status])}</p>
    {row.status === "REJECTED" && <bdi>{row.rejection_reason ?? locale.t("citizenNoReason")}</bdi>}
  </OutcomeFrame>;
}

function Detail({ api, locale, id }: Omit<Props, "close"> & { id: string }) {
  const query = api.useRequest(id);
  return <Results locale={locale} query={query} pending={<OutcomeFrame><Bone size="md" /></OutcomeFrame>}>
    {query.data && <Outcome locale={locale} row={query.data} />}
  </Results>;
}

export function RequestHistory({ api, locale, close }: Props) {
  const { t } = locale;
  const [selected, select] = useState<string>();
  const [failed, fail] = useState(false);
  const query = api.useRequests();
  const rows = query.data?.pages.flatMap(page => page.items);
  return <section className="grid min-inline-0 gap-4" aria-label={t("citizenRequests")}>
    <h2 className="flex items-center gap-3 text-2xl font-semibold tracking-tight">
      <History aria-hidden className="block-6 inline-6 shrink-0 text-accent" />{t("citizenRequests")}
    </h2>
    <Action icon={ArrowLeft} label={t("citizenBack")} variant="secondary" onPress={close} />
    <Results query={query} locale={locale} empty={rows?.length === 0 && !query.shifted} pending={<HistoryWait locale={locale} />}>
      {query.shifted && <Action icon={ChevronsLeft} label={t("firstPage")} variant="secondary" disabled={query.isFetching} onPress={() => {
        select(undefined);
        fail(false);
        query.restart().catch(() => { fail(true); });
      }} />}
      {failed && <p role="alert">{t("errors.unknown")}</p>}
      <ul className="divide-y divide-border">
        {rows?.map(row => <li key={row.id} className="grid min-inline-0 gap-3 py-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h3 className="text-lg font-semibold">{t(row.request_type)}</h3>
            <time dateTime={row.created_at} className="text-sm text-fg-muted tabular-nums">
              {new Date(row.created_at).toLocaleString(locale.locale)}
            </time>
          </div>
          <bdi dir="ltr" className="font-mono text-xs text-fg-muted">{row.id}</bdi>
          <Action icon={ChevronRight} label={t("citizenDetails")} variant="secondary" disabled={query.isFetching}
            expanded={selected === row.id} onPress={() => { select(selected === row.id ? undefined : row.id); }} />
          {selected === row.id ? <Detail api={api} locale={locale} id={row.id} /> : <Outcome row={row} locale={locale} />}
        </li>)}
      </ul>
    </Results>
  </section>;
}
