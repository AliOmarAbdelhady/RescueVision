import { ArrowLeft, ClipboardList } from "lucide-react";
import type { Review } from "./intake-actions";
import { useState } from "react";
import type { Cases } from "@rescuevision/api";
import { Action } from "@rescuevision/ui";
import { Results, fill } from "../common";
import { CaseSummary } from "./cases";
import type { Locale } from "./manage";

interface Props { review?: Review; api: Cases; locale: Locale }

function Match({ api, locale, id, review }: Props & { id: string }) {
  const query = api.useCase(id);
  const { t } = locale;
  if (query.isSuccess && !query.isFetchedAfterMount) return <p role="status">{t("loading")}</p>;
  const row = query.isSuccess ? query.data : undefined;
  return <Results query={query} locale={locale}>
    {row && <>
      <h5><bdi>{row.code}</bdi></h5>
      <CaseSummary row={row} locale={locale} />
      <p>{fill(t("zonePoint"), { lat: String(row.location.lat), lon: String(row.location.lon) })}</p>
      {row.citizen_request_id && <strong>{t("compareLinked")}</strong>}
      {!query.isFetching && !row.closed_at && !row.citizen_request_id && review?.link?.(row.id)}
      {row.closed_at && <strong>{t("CLOSED")}</strong>}
    </>}
  </Results>;
}

export function CompareCases({ api, locale, review }: Props) {
  const { t } = locale;
  const [selected, select] = useState<string>();
  const query = api.useCases(true);
  if (query.isSuccess && !query.isFetchedAfterMount) return <p role="status">{t("loading")}</p>;
  const rows = query.isSuccess ? query.data.pages.flatMap(page => page.items).filter(item => !item.closed_at) : [];
  const match = rows.find(item => item.id === selected);
  return <section className="grid gap-2" aria-label={t("compareCases")}>
    <Results query={query} locale={locale} empty={!rows.length}>
      {match ? <>
        <Action icon={ArrowLeft} variant="secondary" label={t("caseBack")} onPress={() => { select(undefined); }} />
        <Match review={!query.isFetching && !match.citizen_request_id ? review : undefined} key={match.id} api={api} locale={locale} id={match.id} />
      </> : rows.map(row => <div key={row.id} className="grid gap-1">
        <Action icon={ClipboardList} variant="secondary" label={row.code} onPress={() => { select(row.id); }} />
        <CaseSummary row={row} locale={locale} />
        <p>{fill(t("zonePoint"), { lat: String(row.location.lat), lon: String(row.location.lon) })}</p>
      </div>)}
    </Results>
  </section>;
}
