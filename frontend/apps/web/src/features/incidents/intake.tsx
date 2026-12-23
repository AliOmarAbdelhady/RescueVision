import { ArrowLeft, Columns2, Inbox, X, MessageSquareWarning } from "lucide-react";
import { useState } from "react";
import { useReview, type Review } from "./intake-actions";
import { CompareCases } from "./intake-cases";
import { Photos } from "./intake-photos";
import { cases, type Cases, intake, type Intake, type components } from "@rescuevision/api";
import { coordinates, requestStates } from "@rescuevision/i18n";
import { Bone, Action } from "@rescuevision/ui";
import { fill, Results } from "../common";
import { RecordRow } from "../record";
import type { Locale, Props } from "./manage";
import type { Navigation } from "./search";
import { FactsGhost, Lines, Tools } from "../ghosts";
import { RecordGhost } from "../record";

interface Panel { client: Props["client"]; api: Intake; locale: Locale }
type Report = components["schemas"]["Intake"];

function Summary({ row, locale }: { row: Report; locale: Locale }) {
  const { t } = locale;
  return <>
    <time dateTime={row.created_at}>{new Date(row.created_at).toLocaleString(locale.locale)}</time>
    <strong>{t(row.request_type)} · {t(requestStates[row.status])}</strong>
    {row.people_count !== null && <p>{fill(t("caseCount"), { count: row.people_count.toLocaleString(locale.locale) })}</p>}
  </>;
}

function Queue({ api, locale, choose }: Omit<Panel, "client"> & { choose: (id: string) => void }) {
  const query = api.useQueue();
  const rows = query.isSuccess ? query.data.pages.flatMap(page => page.items) : undefined;
  return <Results held={query.isSuccess && !query.isFetchedAfterMount} query={query} locale={locale} empty={!rows?.length} pending={<RecordGhost icon={MessageSquareWarning} code count={4} meta={["sm", "sm", "md"]} opens />}>
    {rows?.map(row => <RecordRow key={row.id} icon={MessageSquareWarning} code={row.id.slice(-6).toUpperCase()} label={locale.t(row.request_type)}
      toggle={() => { choose(row.id); }} meta={<>
        {row.people_count !== null && <span>{fill(locale.t("caseCount"), { count: row.people_count.toLocaleString(locale.locale) })}</span>}
        <strong data-status={row.status}>{locale.t(requestStates[row.status])}</strong>
        <time dateTime={row.created_at}>{new Date(row.created_at).toLocaleString(locale.locale)}</time>
      </>} />)}
  </Results>;
}

function Compare({ client, api, locale, row, records, writable }: Panel & { row: components["schemas"]["IntakeDetail"]; records?: Cases; writable: boolean }) {
  const review = useReview(api, locale, row, writable);
  const candidates = row.candidates.filter(candidate => candidate !== row.id);
  const { t } = locale;
  const [target, select] = useState<string>();
  return <section data-toolbar="" className="flex min-inline-0 flex-wrap items-center gap-2">
    {target ? <>
      <Action icon={X} variant="secondary" label={t("compareStop")} onPress={() => { select(undefined); }} />
      <div className="empty:hidden">
        {target === "cases" && records && <CompareCases review={review} api={records} locale={locale} />}
        {candidates.includes(target) && <Detail review={review} client={client} key={target} id={target} api={api} locale={locale} />}
      </div>
    </> : <>
      {records && <Action icon={Columns2} variant="secondary" label={t("compareCases")} onPress={() => { select("cases"); }} />}
      {candidates.map(id => <Action icon={Columns2} key={id} variant="secondary" label={fill(t("compareReport"), { ref: id.slice(-6).toUpperCase() })} onPress={() => { select(id); }} />)}
    </>}
    {review?.controls}
  </section>;
}

function Detail({ client, api, locale, id, primary, records, writable, review }: Panel & { id: string; primary?: boolean; records?: Cases; writable?: boolean; review?: Review }) {
  const { t } = locale;
  const query = api.useRequest(id);
  const row = query.isSuccess ? query.data : undefined;
  return <Results held={query.isSuccess && !query.isFetchedAfterMount} query={query} locale={locale} pending={<article className="grid gap-2 rounded-lg bg-surface-raised p-3"><h4><Bone size="lg" /></h4><Lines sizes={["xl", "xl"]} /><FactsGhost count={5} /><Tools sizes={["md", "lg"]} /></article>}>
    {row && <article className="grid gap-2 rounded-lg bg-surface-raised p-3 wrap-anywhere">
      <h4 className="flex flex-wrap items-baseline gap-2">{t(row.request_type)} <bdi title={row.id} className="font-mono text-xs font-normal text-fg-muted">{row.id.slice(-6).toUpperCase()}</bdi></h4>
      <p className="text-sm text-fg-muted">{t("citizenId")} · <bdi className="font-mono">{row.citizen_id}</bdi></p>
      {row.description && <bdi>{row.description}</bdi>}
      <div data-facts="" className="grid min-inline-0 gap-x-6 gap-y-2 text-sm @md:grid-cols-2 @3xl:grid-cols-3">
      <Summary row={row} locale={locale} />
      <p>{coordinates(locale, row.location)}</p>
      {row.location_accuracy_m !== null && <p>{fill(t("caseAccuracy"), { distance: row.location_accuracy_m.toLocaleString(locale.locale) })}</p>}
      {row.status === "REJECTED" && <bdi>{row.rejection_reason ?? t("citizenNoReason")}</bdi>}
      {!!row.media_ids.length && <p>{t("intakeMedia")} · {row.media_ids.length.toLocaleString(locale.locale)}</p>}
      {!!row.candidates.length && <p>{t("intakeCandidates")} · {row.candidates.length.toLocaleString(locale.locale)}</p>}
      </div>
      {!!row.media_ids.length && !query.isFetching && <Photos key={query.dataUpdatedAt} ids={row.media_ids}
        locale={locale} client={client} origin={import.meta.env.VITE_STORAGE_ORIGIN as unknown} />}
      {primary && !query.isFetching && <Compare key={"review-" + String(query.dataUpdatedAt)} client={client} api={api} locale={locale} records={records} writable={Boolean(writable)} row={row} />}
      {!primary && !query.isFetching && row.status !== "DUPLICATE" && row.status !== "REJECTED" && review?.duplicate?.(row.id)}
    </article>}
  </Results>;
}

export default function IntakePanel({ client, scope, incident, user, locale, navigation, writable }: Props & { writable?: boolean;
  incident: string; navigation: Navigation;
}) {
  const { t } = locale;
  const { selection, select } = navigation;
  const [api] = useState(() => intake(client, scope, incident));
  const [records] = useState(() => cases(client, scope, incident));
  const [open, toggle] = useState(Boolean(selection.intakeId));
  if (!user.permissions.includes("case.verify")) return null;
  return <section data-fold="" aria-label={t("intakeQueue")} className="grid min-inline-0 gap-3 border-bs border-border pbs-4">
    {selection.intakeId ? <>
      <Action icon={ArrowLeft} variant="secondary" label={t("intakeBack")} onPress={() => { toggle(true); select({ ...selection, intakeId: undefined }); }} />
      <Detail writable={writable} client={client} primary records={user.permissions.includes("incident.view") ? records : undefined} key={selection.intakeId} api={api} locale={locale} id={selection.intakeId} />
    </> : <>
      <Action icon={Inbox} variant="secondary" expanded={open} label={t(open ? "intakeHide" : "intakeQueue")} onPress={() => { toggle(!open); }} />
      {open && <Queue api={api} locale={locale} choose={intakeId => { select({ ...selection, intakeId }); }} />}
    </>}
  </section>;
}
