import { useState } from "react";
import { useReview, type Review } from "./intake-actions";
import { CompareCases } from "./intake-cases";
import { Photos } from "./intake-photos";
import { cases, type Cases, intake, type Intake, type components } from "@rescuevision/api";
import { requestStates } from "@rescuevision/i18n";
import { Action } from "@rescuevision/ui";
import { fill, Results } from "../common";
import type { Locale, Props } from "./manage";
import type { Navigation } from "./search";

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
  if (query.isSuccess && !query.isFetchedAfterMount) return <p role="status">{locale.t("loading")}</p>;
  const rows = query.isSuccess ? query.data.pages.flatMap(page => page.items) : undefined;
  return <Results query={query} locale={locale} empty={!rows?.length}>
    {rows?.map(row => <article key={row.id} className="grid gap-2 rounded-lg bg-surface-raised p-3 wrap-anywhere">
      <Summary row={row} locale={locale} />
      <Action variant="secondary" label={row.id} onPress={() => { choose(row.id); }} />
    </article>)}
  </Results>;
}

function Compare({ client, api, locale, row, records, writable }: Panel & { row: components["schemas"]["IntakeDetail"]; records?: Cases; writable: boolean }) {
  const review = useReview(api, locale, row, writable);
  const candidates = row.candidates.filter(candidate => candidate !== row.id);
  const { t } = locale;
  const [target, select] = useState<string>();
  return <section className="grid gap-2">
    {target ? <>
      <Action variant="secondary" label={t("compareStop")} onPress={() => { select(undefined); }} />
      {target === "cases" && records && <CompareCases review={review} api={records} locale={locale} />}
      {candidates.includes(target) && <Detail review={review} client={client} key={target} id={target} api={api} locale={locale} />}
    </> : <>
      {records && <Action variant="secondary" label={t("compareCases")} onPress={() => { select("cases"); }} />}
      {candidates.map(id => <Action key={id} variant="secondary" label={id} onPress={() => { select(id); }} />)}
    </>}
    {review?.controls}
  </section>;
}

function Detail({ client, api, locale, id, primary, records, writable, review }: Panel & { id: string; primary?: boolean; records?: Cases; writable?: boolean; review?: Review }) {
  const { t } = locale;
  const query = api.useRequest(id);
  if (query.isSuccess && !query.isFetchedAfterMount) return <p role="status">{t("loading")}</p>;
  const row = query.isSuccess ? query.data : undefined;
  return <Results query={query} locale={locale}>
    {row && <article className="grid gap-2 rounded-lg bg-surface-raised p-3 wrap-anywhere">
      <h4><bdi>{row.id}</bdi></h4>
      <Summary row={row} locale={locale} />
      {row.description && <bdi>{row.description}</bdi>}
      <p>{fill(t("zonePoint"), { lat: String(row.location.lat), lon: String(row.location.lon) })}</p>
      {row.location_accuracy_m !== null && <p>{fill(t("caseAccuracy"), { distance: row.location_accuracy_m.toLocaleString(locale.locale) })}</p>}
      {row.status === "REJECTED" && <bdi>{row.rejection_reason ?? t("citizenNoReason")}</bdi>}
      {!!row.media_ids.length && <p>{t("intakeMedia")} · {row.media_ids.length.toLocaleString(locale.locale)}</p>}
      {!!row.candidates.length && <p>{t("intakeCandidates")} · {row.candidates.length.toLocaleString(locale.locale)}</p>}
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
  return <section aria-label={t("intakeQueue")} className="grid gap-3">
    {selection.intakeId ? <>
      <Action variant="secondary" label={t("intakeBack")} onPress={() => { toggle(true); select({ ...selection, intakeId: undefined }); }} />
      <Detail writable={writable} client={client} primary records={user.permissions.includes("incident.view") ? records : undefined} key={selection.intakeId} api={api} locale={locale} id={selection.intakeId} />
    </> : <>
      <Action variant="secondary" label={t(open ? "intakeHide" : "intakeQueue")} onPress={() => { toggle(!open); }} />
      {open && user.role_code === "PLATFORM_ADMIN" && <>
        <p>{t("errors.unmatched_owner_required")}</p>
        <p>{t("errors.citizen_moderation_owner_required")}</p>
      </>}
      {open && <Queue api={api} locale={locale} choose={intakeId => { select({ ...selection, intakeId }); }} />}
    </>}
  </section>;
}
