import { Area } from "./area";
import { lazy, Suspense, useRef, useState } from "react";
import { z } from "zod";
import { ApiError, alerts, type Alerts, type components } from "@rescuevision/api";
import { Action, Command, RecoveryBoundary } from "@rescuevision/ui";
import { fill, Results, useCommand } from "../common";
import type { Locale, Props } from "./manage";

const DangerZone = lazy(() => import("./danger-zone"));

type Row = components["schemas"]["AlertDetail"];
const sections = { ACTIVE: "alertActive", ACKNOWLEDGED: "alertSeen", RESOLVED: "alertClosed", FALSE_ALARM: "alertFalse" } as const;
interface Panel { api: Alerts; locale: Locale; writable: boolean; notify: (message: string) => void }
interface Group extends Panel { status: Row["status"] }

function Response({ api, locale, notify, row }: Panel & { row: Pick<Row, "id" | "status" | "title"> }) {
  const { t } = locale;
  const command = useCommand({ api, locale });
  const deciding = useRef(false);
  async function decide(write: () => Promise<unknown>, message: string) {
    if (deciding.current) throw new ApiError(409, "alert_transition");
    deciding.current = true;
    notify("");
    try {
      await write();
      notify(row.title + " · " + message);
      return t("done");
    } catch (error) {
      deciding.current = false;
      throw error;
    }
  }
  const note = z.string().trim().min(3).max(500);
  return <>
    {row.status === "ACTIVE" && <Command {...command} label={t("alertAcknowledge")} run={() =>
      decide(() => api.acknowledge(row.id), t("alertAcknowledged"))} />}
    <p>{t("alertOverlap")}</p>
    {[false, true].map(false_alarm => <Command key={String(false_alarm)} {...command}
      label={t(false_alarm ? "alertDismiss" : "alertResolve")}
      inputs={[{ key: "resolution_note", label: t("alertNote"), schema: note, limit: 500 }]}
      run={values => decide(() => api.resolve(row.id, { false_alarm, resolution_note: note.parse(values.resolution_note) }),
        t("alertResolved"))} />)}
  </>;
}

function Detail(props: Group & { id: string }) {
  const { api, locale, id, writable, status } = props;
  const { t } = locale;
  const [zone, showZone] = useState(false);
  const query = api.useDetail(id);
  const row = query.data;
  return <Results locale={locale} query={query}>
    {row && <>
      <p>{t(sections[row.status])}</p>
      <bdi className="wrap-anywhere">{row.rule_code}</bdi>
      {row.distance_m !== null && <p>{fill(t("alertDistance"), { distance: row.distance_m.toLocaleString(locale.locale) })}</p>}
      {row.hazard_ids.length > 0 && <>
        <h5>{t("alertSources")}</h5>
        <ul>{row.hazard_ids.map(hazard => <li key={hazard} className="wrap-anywhere"><bdi>{hazard}</bdi></li>)}</ul>
      </>}
      {row.assets.length > 0 && <>
        <h5>{t("assets")}</h5>
        <ul>{row.assets.map(asset => <li key={asset.asset_id} className="wrap-anywhere">
          <bdi>{asset.asset_id}</bdi>
          <p>{t(asset.power_state === "UNKNOWN" ? "powerUnknown" : asset.power_state)}</p>
          {asset.treated_as_energized && <strong>{t("alertTreatedLive")}</strong>}
        </li>)}</ul>
      </>}
      {query.isSuccess && query.isFetchedAfterMount && query.fetchStatus === "idle" && row.status === status && <>
        <Action expanded={zone} label={t(zone ? "alertZoneHide" : "alertZone")} variant="secondary" onPress={() => { showZone(!zone); }} />
        {zone && <RecoveryBoundary locale={locale}>
          <Suspense fallback={<p role="status">{t("loading")}</p>}><DangerZone row={row} locale={locale} /></Suspense>
        </RecoveryBoundary>}
      </>}
      <h5>{t("alertSegments")}</h5>
      {!row.closed_segments.length && <p>{t("noRecords")}</p>}
      <ul>{row.closed_segments.map(segment => <li key={segment}>{fill(t("roadId"), { id: String(segment) })}</li>)}</ul>
      {row.resolution_note && <bdi className="wrap-anywhere">{row.resolution_note}</bdi>}
      {row.status !== status && <p role="status">{t("stale")}</p>}
      {writable && query.isSuccess && query.isFetchedAfterMount && row.status === status &&
        (status === "ACTIVE" || status === "ACKNOWLEDGED") && <Response {...props} row={row} />}
    </>}
  </Results>;
}

function Section(props: Group & { bbox?: string }) {
  const { api, locale, status } = props;
  const { t } = locale;
  const query = api.useAlerts(status, props.bbox);
  const title = props.bbox ? t(status === "ACTIVE" ? "alertAreaActive" : "alertAreaSeen") : t(sections[status]);
  const [selected, select] = useState<string>();
  const rows = query.data?.pages.flatMap(page => page.items);
  return <section data-alert-group="" className="grid min-inline-0 content-start gap-2" aria-label={title}>
    <h4>{title}</h4>
    <Results locale={locale} query={query} empty={!rows?.length}>
      {rows?.map(row => <article data-alert-row="" className="grid min-inline-0 gap-2 border-bs border-border pbs-3" key={row.id}>
        <strong className="justify-self-start rounded-md bg-field px-3 py-1 text-sm" data-level={row.severity}>{t("severity")} {row.severity.toLocaleString(locale.locale)}</strong>
        <time className="text-sm text-fg-muted" dateTime={row.triggered_at}>{new Date(row.triggered_at).toLocaleString(locale.locale)}</time>
        <Action expanded={query.isSuccess && selected === row.id} variant="secondary" label={row.title} onPress={() => { select(selected === row.id ? undefined : row.id); }} />
        {query.isSuccess && selected === row.id && <Detail {...props} id={row.id} />}
      </article>)}
    </Results>
  </section>;
}

function Warning({ api, locale, review }: Pick<Panel, "api" | "locale"> & { review: () => void }) {
  const query = api.useAlerts("ACTIVE");
  const first = query.data?.pages[0]?.items[0];
  const denied = query.error instanceof ApiError && [401, 403, 404].includes(query.error.status);
  if (!first || denied || !query.isFetchedAfterMount) return null;
  const { t } = locale;
  return <aside className="sticky inset-bs-0 z-10 flex min-inline-0 flex-wrap items-center gap-2 border-s-4 border-severity-critical bg-surface p-3 shadow-panel">
    <p role="alert" className="line-clamp-2 min-inline-0 flex-1 wrap-anywhere font-semibold text-severity-critical">
      {t("alertActive")} · {first.title}
    </p>
    {query.error && <p role="status">{t("stale")}</p>}
    <Action variant="secondary" label={t("reviewActiveAlerts")} onPress={review} />
  </aside>;
}

export function AlertBanner({ client, scope, user, locale, incident, writable }: Props & { incident: string; writable: boolean }) {
  const { t } = locale;
  const [api] = useState(() => alerts(client, scope, incident));
  const [message, notify] = useState("");
  const [bbox, apply] = useState<string>();
  const [history, show] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  if (!user.permissions.includes("incident.view")) return null;
  const props = { api, locale, notify, writable: writable && user.permissions.includes("alert.resolve") };
  return <>
    <Warning api={api} locale={locale} review={() => { heading.current?.focus(); }} />
    <section data-alerts="" className="grid min-inline-0 gap-4 border-bs border-border pbs-4" aria-label={t("compoundAlerts")}>
      <h3 ref={heading} tabIndex={-1} className="scroll-mbs-24 text-xl">{t("compoundAlerts")}</h3>
      {message && <p className="wrap-anywhere" role="status"><bdi>{message}</bdi></p>}
      <div className="grid min-inline-0 items-start gap-5 @3xl:grid-cols-2">
        <Section {...props} status="ACTIVE" />
        <Section {...props} status="ACKNOWLEDGED" />
      </div>
      <Area label={t("alertBounds")} locale={locale} apply={apply} />
      {bbox && <section key={bbox} aria-label={t("alertAreaResults")} className="grid gap-2">
        <h4>{t("alertAreaResults")}</h4>
        <p>{t("alertAreaNote")}</p>
        <bdi className="wrap-anywhere">{bbox}</bdi>
        <Action label={t("removeBounds")} variant="secondary" onPress={() => { apply(undefined); }} />
        <Section {...props} writable={false} bbox={bbox} status="ACTIVE" />
        <Section {...props} writable={false} bbox={bbox} status="ACKNOWLEDGED" />
      </section>}
      <Action expanded={history} label={t(history ? "alertHideHistory" : "alertHistory")} variant="secondary" onPress={() => { show(!history); }} />
      {history && <>
        <Section {...props} status="RESOLVED" />
        <Section {...props} status="FALSE_ALARM" />
      </>}
    </section>
  </>;
}
