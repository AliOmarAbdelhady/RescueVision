import { ChartNoAxesColumn } from "lucide-react";
import { Pdf } from "./pdf";
import { Draft, ReportActions } from "./report-actions";
import { useState } from "react";
import { z } from "zod";
import { reports, snapshot, useSharedReports, type Reports } from "@rescuevision/api/src/reports";
import { Action, Command, RecoveryBoundary } from "@rescuevision/ui";
import { describe, fill, Results } from "../common";
import type { Locale, Props } from "./manage";

interface Panel { actor?: Props["user"]; locale: Locale; api: Reports }
type Source = Omit<Props, "user">;
const grades = ["NO_DAMAGE", "MINOR", "MAJOR", "DESTROYED", "UNCLASSIFIED"] as const;
function Figures({ data, locale }: { data: z.infer<typeof snapshot>; locale: Locale }) {
  const { t } = locale;
  const number = (n: number) => n.toLocaleString(locale.locale);
  return <>
    <h4 className="border-bs border-border pbs-4"><ChartNoAxesColumn aria-hidden className="block-5 inline-5 text-fg-muted" />{t("reportFrozen")}</h4>
    <p>{t("buildings")} · {fill(t("damageCounts"), { total: number(data.buildings), confirmed: number(data.confirmed), pending: number(data.pending) })}</p>
    <dl className="grid gap-x-6 gap-y-2 rounded-lg bg-field p-4 text-sm empty:hidden @lg:grid-cols-2">
      {grades.map(key => data.grades[key] !== undefined && <div key={key} className="flex items-baseline justify-between gap-3">
        <dt>{t(key)}</dt>
        <dd className="text-base font-semibold tabular-nums">{number(data.grades[key])}</dd>
      </div>)}
    </dl>
    <div className="flex flex-wrap justify-between gap-2 text-sm font-medium tabular-nums">
      <p>{t("reportGaps")} · {number(data.coverage_gaps)}</p>
      <p>{t("cases")} · {number(data.cases)}</p>
    </div>
    {data.mission_id && <p>{t("reportMission")} · <bdi>{data.mission_id}</bdi> · {t(data.mission_status ?? "UNKNOWN")}</p>}
    <h4 className="border-bs border-border pbs-3">{t("reportCosts")}</h4>
    {!data.costs.length && <p>{t("noRecords")}</p>}
    {data.costs.map(cost => <bdi className="text-lg font-semibold tabular-nums" key={cost.currency}>{cost.low} – {cost.high} {cost.currency}</bdi>)}
    <h4>{t("reportModels")}</h4>
    {!data.models.length && <p>{t("noRecords")}</p>}
    {data.models.map(model => <bdi className="font-mono text-sm" key={JSON.stringify(model)}>{model.name} · {model.version}</bdi>)}
  </>;
}

function Detail({ actor, api, locale, id }: Panel & { id: string }) {
  const query = api.useDetail(id);
  const [refused, hide] = useState<{ at: number; reason: string }>();
  const failure = refused?.at === query.dataUpdatedAt && refused.reason;
  const row = !failure && query.isSuccess && query.isFetchedAfterMount && query.data;
  const { t } = locale;
  if (query.isSuccess && !query.isFetchedAfterMount) return <p role="status">{t("loading")}</p>;
  return <Results query={query} locale={locale}>
    {failure && <p role="alert">{failure} {t("reportRecheck")}</p>}
    {row && <>
      <h3><bdi>{row.title}</bdi></h3>
      <p>{t(row.report_type)} · {t(row.status)}</p>
      <bdi className="font-mono text-sm text-fg-muted">{row.id}</bdi>
      <time className="text-sm text-fg-muted tabular-nums" dateTime={row.created_at}>{new Date(row.created_at).toLocaleString(locale.locale)}</time>
      {row.scope_zone_id && <p>{t("reportScope")} · <bdi>{row.scope_zone_id}</bdi></p>}
      {row.period_from && <p>{t("reportStart")} · {new Date(row.period_from).toLocaleString(locale.locale)}</p>}
      {row.period_to && <p>{t("reportEnd")} · {new Date(row.period_to).toLocaleString(locale.locale)}</p>}
      <Figures data={snapshot.parse(row.stats_snapshot)} locale={locale} />
      <bdi className="border-s-2 border-field-edge ps-3 text-sm text-fg-muted">{row.disclaimer}</bdi>
      {row.commentary && <p>{t("reportCommentary")} · <bdi>{row.commentary}</bdi></p>}
      {row.review_note && <p>{t("reportReviewNote")} · <bdi>{row.review_note}</bdi></p>}
      {row.approved_at && <p>{t("APPROVED")} · {new Date(row.approved_at).toLocaleString(locale.locale)}</p>}
      {row.shares.length > 0 && <p>{t("reportRecipients")} · <bdi>{row.shares.join(", ")}</bdi></p>}
      <Pdf key={JSON.stringify([row.id, row.status, row.title, row.commentary, row.review_note])}
        api={api} actor={actor} locale={locale} row={row} busy={query.isFetching}
        rejectRead={reason => { hide({ at: query.dataUpdatedAt, reason }); }} />
      {actor && !query.isFetching && <ReportActions rejectRead={reason => { hide({ at: query.dataUpdatedAt, reason }); }} key={query.dataUpdatedAt} api={api} actor={actor} locale={locale} row={row} />}
    </>}
  </Results>;
}

function List({ actor, api, locale }: Panel) {
  const [id, select] = useState<string>();
  const query = api.useList();
  const rows = query.isSuccess && query.isFetchedAfterMount ? query.data.pages.flatMap(page => page.items) : undefined;
  return <>
    {rows && actor?.permissions.includes("report.generate") && <Draft api={api} locale={locale} />}
    <Results query={query} locale={locale} empty={rows?.length === 0}>
    {rows?.map(row => <article key={row.id} className="grid min-inline-0 gap-2 border-bs border-border py-3">
      <Action expanded={id === row.id} label={row.title} variant="secondary" onPress={() => { select(id === row.id ? undefined : row.id); }} />
      {id === row.id ? <Detail actor={actor} id={id} locale={locale} api={api} /> : <p>{locale.t(row.report_type)} · {locale.t(row.status)}</p>}
    </article>)}
  </Results></>;
}

function Received({ client, scope, locale }: Source) {
  const query = useSharedReports(client, scope);
  const [chosen, select] = useState<string>();
  const rows = query.isSuccess && query.isFetchedAfterMount ? query.data.pages.flatMap(page => page.items) : undefined;
  return <Results query={query} locale={locale} empty={rows?.length === 0}>
    {rows?.map(row => <article key={row.id} className="grid min-inline-0 gap-2 border-bs border-border py-3">
      <Action expanded={chosen === row.id && query.fetchStatus === "idle"} label={row.title} variant="secondary" disabled={query.fetchStatus !== "idle"}
        onPress={() => { select(chosen === row.id ? undefined : row.id); }} />
      <p>{locale.t(row.report_type)} · <time className="text-sm text-fg-muted tabular-nums" dateTime={row.created_at}>{new Date(row.created_at).toLocaleString(locale.locale)}</time></p>
      {chosen === row.id && query.fetchStatus === "idle" &&
        <Detail api={reports(client, scope, row.incident_id)} id={row.id} locale={locale} />}
    </article>)}
  </Results>;
}

function Shared({ client, scope, locale }: Source) {
  const [browse, toggle] = useState(false);
  const [reference, set] = useState<{ incident: string; id: string }>();
  const { t } = locale;
  if (browse) return <>
    <Action variant="secondary" label={t("back")} onPress={() => { toggle(false); }} />
    <Received client={client} scope={scope} locale={locale} />
  </>;
  return reference ? <>
    <Action variant="secondary" label={t("back")} onPress={() => { set(undefined); }} />
    <Detail api={reports(client, scope, reference.incident)} id={reference.id} locale={locale} />
  </> : <>
    <Action label={t("reportBrowse")} onPress={() => { toggle(true); }} />
    <Command locale={locale} label={t("reports")} inputs={[
    { key: "incident", label: t("reportIncident"), limit: 36, schema: z.uuid() },
    { key: "report", label: t("reportId"), limit: 36, schema: z.uuid() },
  ]} describe={error => describe(locale, error)} after={() => Promise.resolve()} run={values => {
    set({ incident: z.uuid().parse(values.incident), id: z.uuid().parse(values.report) });
    return Promise.resolve(t("done"));
  }} /></>;
}
export default function ReportPanel({ actor, incident, client, locale, scope }: Source & { incident?: string; actor?: Props["user"] }) {
  return <section className="grid min-inline-0 gap-2 wrap-anywhere" aria-label={locale.t("reports")}>
    <RecoveryBoundary locale={locale}>
      {incident ? <List actor={actor} api={reports(client, scope, incident)} locale={locale} /> : <Shared client={client} scope={scope} locale={locale} />}
    </RecoveryBoundary>
  </section>;
}
