import { BellOff, BellRing, Check, CircleCheck, History, MapPinned, X, TriangleAlert } from "lucide-react";
import { Area } from "./area";
import { lazy, Suspense, useRef, useState } from "react";
import { z } from "zod";
import { ApiError, alerts, type Alerts, type components } from "@rescuevision/api";
import { Skeleton, Action, Command, RecoveryBoundary } from "@rescuevision/ui";
import { fill, Results, useCommand } from "../common";
import { RecordRow } from "../record";
import type { Locale, Props } from "./manage";
import { AlertsWait } from "./ghosts";
import { DetailWait } from "./shelf-ghosts";
import { MapGhost } from "../ghosts";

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
  return <div className="grid min-inline-0 gap-2">
    <div data-toolbar="" className="flex min-inline-0 flex-wrap items-center gap-2">
      {row.status === "ACTIVE" && <Command icon={Check} {...command} primary label={t("alertAcknowledge")} run={() =>
        decide(() => api.acknowledge(row.id), t("alertAcknowledged"))} />}
      {[false, true].map(false_alarm => <Command icon={false_alarm ? BellOff : CircleCheck} destructive={false_alarm} key={String(false_alarm)} {...command}
        label={t(false_alarm ? "alertDismiss" : "alertResolve")}
        inputs={[{ key: "resolution_note", label: t("alertNote"), schema: note, limit: 500 }]}
        run={values => decide(() => api.resolve(row.id, { false_alarm, resolution_note: note.parse(values.resolution_note) }),
          t("alertResolved"))} />)}
    </div>
    <p className="text-xs text-fg-muted">{t("alertOverlap")}</p>
  </div>;
}

function Detail(props: Group & { id: string }) {
  const { api, locale, id, writable, status } = props;
  const { t } = locale;
  const [zone, showZone] = useState(false);
  const query = api.useDetail(id);
  const row = query.data;
  return <Results locale={locale} query={query} pending={<DetailWait lines={["lg", "md", "lg"]} tools={["md", "md"]} />}>
    {row && <>
      {row.status !== status && <p role="status">{t("stale")}</p>}
      {writable && query.isSuccess && query.isFetchedAfterMount && row.status === status &&
        (status === "ACTIVE" || status === "ACKNOWLEDGED") && <Response {...props} row={row} />}
      <p className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-fg-muted">
        <span>{t(sections[row.status])}</span>
        <bdi className="font-mono text-xs wrap-anywhere">{row.rule_code}</bdi>
        {row.distance_m !== null && <span>{fill(t("alertDistance"), { distance: row.distance_m.toLocaleString(locale.locale) })}</span>}
      </p>
      {row.hazard_ids.length > 0 && <>
        <h5>{t("alertSources")}</h5>
        <ul data-chips="">{row.hazard_ids.map(hazard => <li key={hazard} title={hazard} className="font-mono">{hazard.slice(-6).toUpperCase()}</li>)}</ul>
      </>}
      {row.assets.length > 0 && <>
        <h5>{t("assets")}</h5>
        <ul className="grid gap-2 text-sm">{row.assets.map(asset => <li key={asset.asset_id} title={asset.asset_id} className="flex flex-wrap items-center gap-x-3">
          <span className="font-mono text-xs text-fg-muted">{asset.asset_id.slice(-6).toUpperCase()}</span>
          <p>{t(asset.power_state === "UNKNOWN" ? "powerUnknown" : asset.power_state)}</p>
          {asset.treated_as_energized && <strong>{t("alertTreatedLive")}</strong>}
        </li>)}</ul>
      </>}
      {query.isSuccess && query.isFetchedAfterMount && query.fetchStatus === "idle" && row.status === status && <>
        <Action icon={MapPinned} expanded={zone} label={t(zone ? "alertZoneHide" : "alertZone")} variant="secondary" onPress={() => { showZone(!zone); }} />
        {zone && <RecoveryBoundary locale={locale}>
          <Suspense fallback={<Skeleton label={t("loading")}><MapGhost /></Skeleton>}><DangerZone row={row} locale={locale} /></Suspense>
        </RecoveryBoundary>}
      </>}
      <h5>{t("alertSegments")}</h5>
      {!row.closed_segments.length && <p>{t("noRecords")}</p>}
      <ul data-chips="">{row.closed_segments.map(segment => <li key={segment}>{fill(t("roadId"), { id: String(segment) })}</li>)}</ul>
      {row.resolution_note && <bdi className="wrap-anywhere">{row.resolution_note}</bdi>}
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
    <Results locale={locale} query={query} empty={!rows?.length} pending={<AlertsWait />}>
      {rows?.map(row => <RecordRow key={row.id} icon={TriangleAlert} label={row.title} expanded={query.isSuccess && selected === row.id}
        toggle={() => { select(selected === row.id ? undefined : row.id); }} meta={<>
          <strong data-level={row.severity}>{t("severity")} {row.severity.toLocaleString(locale.locale)}</strong>
          <time dateTime={row.triggered_at}>{new Date(row.triggered_at).toLocaleString(locale.locale)}</time>
        </>}>
        <Detail {...props} id={row.id} />
      </RecordRow>)}
    </Results>
  </section>;
}

function Warning({ api, locale, review }: Pick<Panel, "api" | "locale"> & { review: () => void }) {
  const query = api.useAlerts("ACTIVE");
  const first = query.data?.pages[0]?.items[0];
  const denied = query.error instanceof ApiError && [401, 403, 404].includes(query.error.status);
  if (!first || denied || !query.isFetchedAfterMount) return null;
  const { t } = locale;
  return <aside className="rounded-lg flex min-inline-0 flex-wrap items-center gap-2 border border-severity-critical/50 bg-severity-critical/8 p-3 shadow-panel">
    <p role="alert" className="line-clamp-2 min-inline-0 flex-1 wrap-anywhere font-semibold text-severity-critical">
      {t("alertActive")} · {first.title}
    </p>
    {query.error && <p role="status">{t("stale")}</p>}
    <Action icon={BellRing} variant="secondary" label={t("reviewActiveAlerts")} onPress={review} />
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
      <div data-toolbar="" className="flex min-inline-0 flex-wrap items-center gap-2">
        <Area label={t("alertBounds")} locale={locale} apply={apply} />
        <Action icon={History} expanded={history} label={t(history ? "alertHideHistory" : "alertHistory")} variant="secondary" onPress={() => { show(!history); }} />
      </div>
      {bbox && <section key={bbox} aria-label={t("alertAreaResults")} className="grid gap-2">
        <h4>{t("alertAreaResults")}</h4>
        <p>{t("alertAreaNote")}</p>
        <bdi className="wrap-anywhere">{bbox}</bdi>
        <Action icon={X} label={t("removeBounds")} variant="secondary" onPress={() => { apply(undefined); }} />
        <Section {...props} writable={false} bbox={bbox} status="ACTIVE" />
        <Section {...props} writable={false} bbox={bbox} status="ACKNOWLEDGED" />
      </section>}
      {history && <div className="grid min-inline-0 items-start gap-5 @3xl:grid-cols-2">
        <Section {...props} status="RESOLVED" />
        <Section {...props} status="FALSE_ALARM" />
      </div>}
    </section>
  </>;
}
