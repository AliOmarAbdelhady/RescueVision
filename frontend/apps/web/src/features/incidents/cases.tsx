import { coordinates } from "@rescuevision/i18n";
import { ArrowLeft, ClipboardList, Clock3, ListFilter, Route, X, ClockAlert, TriangleAlert, UsersRound } from "lucide-react";
import { Planner } from "./planner";
import { AreaMap } from "../map/area-map";
import { MapContent } from "../map/slot";
import { RecordRow } from "../record";
import { Correction } from "./case-correction";
import { Decisions } from "./case-decisions";
import { useEffect, useMemo, useRef, useState } from "react";
import { cases, intent, missions, type AssistanceCase, type Cases } from "@rescuevision/api";
import { Bone, Action, RecoveryBoundary } from "@rescuevision/ui";
import { fill, Results } from "../common";
import { Area } from "./area";
import type { Locale, Props } from "./manage";
import type { Navigation } from "./search";
import { FactsGhost, Knob, TimelineGhost, Tools } from "../ghosts";
import { RecordGhost } from "../record";

interface Panel { locale: Locale; api: Cases }
export function CaseSummary({ row, locale }: { row: AssistanceCase; locale: Locale }) {
  const { t } = locale;
  return <>
    {row.inside_danger_zone && <strong className="flex items-center gap-2 text-severity-critical"><TriangleAlert aria-hidden className="block-5 inline-5 shrink-0" />{t("caseDanger")}</strong>}
    {row.is_outdated && <strong className="flex items-center gap-2"><ClockAlert aria-hidden className="block-5 inline-5 shrink-0" />{t("caseOld")}</strong>}
    <span className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
      <span className="font-medium">{t(row.status)} · {t(row.triage)} · {t(row.source)}</span>
      <span className="flex items-center gap-2 tabular-nums">
        <UsersRound aria-hidden className="block-4 inline-4 shrink-0 text-fg-muted" />
        {fill(t("caseCount"), { count: row.people_count.toLocaleString(locale.locale) })}
      </span>
    </span>
  </>;
}

function Timeline({ api, id, locale }: Panel & { id: string }) {
  const { t } = locale;
  const query = api.useTimeline(id);
  const rows = query.isSuccess ? query.data.pages.flatMap(page => page.items) : undefined;
  return <Results held={query.isSuccess && !query.isFetchedAfterMount} query={query} locale={locale} empty={!rows?.length} pending={<TimelineGhost />}>
    <ol className="grid gap-2">
      {rows?.map(row => <li key={row.id} className="grid gap-1 border-s-2 border-field-edge ps-4 py-2 wrap-anywhere first:border-gold">
        <time className="text-sm text-fg-muted tabular-nums" dateTime={row.created_at}>{new Date(row.created_at).toLocaleString(locale.locale)}</time>
        <strong>{t(row.event_type)}</strong>
        {row.from_status && <span>{t(row.from_status)}</span>}
        {row.to_status && <span>{t(row.to_status)}</span>}
        {row.triage && <span>{t(row.triage)}</span>}
        {row.note && <bdi>{row.note}</bdi>}
        {row.media_id && <bdi>{row.media_id}</bdi>}
        {row.location && <p className="text-sm text-fg-muted tabular-nums">{coordinates(locale, row.location)}</p>}
      </li>)}
    </ol>
  </Results>;
}

function CasePlanner(props: Props & { caseId: string; incident: string; mission: string }) {
  const { client, scope, incident, mission, user, locale } = props;
  const query = missions(client, scope, incident).useMission(mission);
  const current = query.isSuccess && query.isFetchedAfterMount && query.fetchStatus === "idle" ? query.data : undefined;
  return <Results locale={locale} query={query} pending={<Knob size="md" />}>
    {current && (current.agency_id === user.agency?.id && ["PLANNED", "ASSIGNED", "IN_PROGRESS"].includes(current.status)
      ? <Planner {...props} /> : <p role="alert">{locale.t("routeUnavailable")}</p>)}
  </Results>;
}

function Detail({ api, id, locale, writer, planner }: Panel & { id: string; writer?: Props["user"]; planner?: Props }) {
  const [target, plan] = useState<string>();
  const { t } = locale;
  const [attempt] = useState(() => intent());
  const [history, toggle] = useState(false);
  const query = api.useCase(id);
  const row = query.isSuccess ? query.data : undefined;
  return <section aria-label={t("caseDetail")} className="grid gap-2 rounded-lg bg-surface-raised p-3 wrap-anywhere">
    <Results held={query.isSuccess && !query.isFetchedAfterMount} query={query} locale={locale} pending={<><h4 className="font-mono"><Bone size="md" /></h4><FactsGhost /><Tools sizes={["lg", "md", "md"]} /></>}>
      {row && <>
        <h4 className="font-mono"><bdi>{row.code}</bdi></h4>
        <div data-facts="" className="grid min-inline-0 gap-x-6 gap-y-2 text-sm @md:grid-cols-2 @3xl:grid-cols-3">
        <CaseSummary row={row} locale={locale} />
        <p className="tabular-nums">{coordinates(locale, row.location)}</p>
        {row.location_error_m !== null && <p>{fill(t("caseAccuracy"), { distance: row.location_error_m.toLocaleString(locale.locale) })}</p>}
        {row.last_seen_at && <p>{fill(t("caseSeen"), { time: new Date(row.last_seen_at).toLocaleString(locale.locale) })}</p>}
        {row.verified_at && <p>{fill(t("caseVerified"), { time: new Date(row.verified_at).toLocaleString(locale.locale) })}</p>}
        {row.assigned_mission_id && <p>{t("caseMission")} <bdi>{row.assigned_mission_id}</bdi></p>}
        {row.building_id && <p>{t("caseBuilding")} <bdi>{row.building_id}</bdi></p>}
        {row.transported_to_facility_id && <p>{t("planFacility")} <bdi>{row.transported_to_facility_id}</bdi></p>}
        </div>
        <div data-toolbar="" className="flex min-inline-0 flex-wrap items-center gap-2 empty:hidden">
        {planner && row.assigned_mission_id && !row.closed_at && query.fetchStatus === "idle" &&
          (target === row.assigned_mission_id ?
            <div><CasePlanner {...planner} caseId={id} incident={row.incident_id} mission={target} /></div> :
            <Action icon={Route} variant="secondary" label={t("casePlanRoute")} onPress={() => { plan(row.assigned_mission_id ?? undefined); }} />)}
        {writer && !query.isFetching && !row.closed_at && writer.permissions.includes("case.verify") &&
          <>
            <Decisions key={query.dataUpdatedAt} api={api} locale={locale} row={row} assign={writer.permissions.includes("mission.assign")} />
            <Correction attempt={attempt} api={api} row={row} locale={locale} />
          </>}
        {query.isSuccess && <>
          <Action icon={Clock3} expanded={history} variant="secondary" label={t(history ? "caseTimelineHide" : "caseTimeline")} onPress={() => { toggle(!history); }} />
          {history && <div><Timeline api={api} locale={locale} id={id} /></div>}
        </>}
        </div>
      </>}
    </Results>
  </section>;
}

function Locations({ rows, locale }: { rows: AssistanceCase[]; locale: Locale }) {
  const [selected, select] = useState<string>();
  const points = useMemo(() => rows.map(({ id, location }) => ({
    id, geom: { type: "Point" as const, coordinates: [location.lon, location.lat] },
  })), [rows]);
  return <AreaMap locale={locale} rows={points} selected={selected} select={select} layer="cases" />;
}

function Queue({ api, locale, select, open, filter, bbox, apply }: Panel & {
  select: (id: string) => void; open: boolean; filter: (value: boolean) => void;
  bbox?: string; apply: (value?: string) => void;
}) {
  const { t } = locale;
  const query = api.useCases(open, bbox);
  const rows = query.isSuccess ? query.data.pages.flatMap(page => page.items) : undefined;
  return <>
    <div data-toolbar="" className="flex min-inline-0 flex-wrap items-center gap-2">
      <Action icon={ListFilter} label={t(open ? "caseAll" : "caseOpen")} variant="secondary" onPress={() => { filter(!open); }} />
      <Area locale={locale} label={t("positionArea")} apply={apply} />
    </div>
    {bbox && <><bdi className="wrap-anywhere">{bbox}</bdi>
      <Action icon={X} label={t("removeBounds")} variant="secondary" onPress={() => { apply(undefined); }} /></>}
    <Results held={query.isSuccess && !query.isFetchedAfterMount} query={query} locale={locale} empty={!rows?.length} pending={<RecordGhost icon={UsersRound} count={6} meta={["lg", "sm"]} opens />}>
      {rows && <MapContent layer="cases">
        <RecoveryBoundary locale={locale}><Locations rows={rows} locale={locale} /></RecoveryBoundary>
      </MapContent>}
      {rows?.map(row => <RecordRow key={row.id} id={"cases-" + row.id} icon={UsersRound} label={row.code} toggle={() => { select(row.id); }}
        meta={<CaseSummary row={row} locale={locale} />} />)}
    </Results>
  </>;
}

export function CasePanel({ client, scope, user, incident, locale, navigation, connected, writable }: Props & { connected?: boolean; writable?: boolean; incident: string; navigation: Navigation }) {
  const { selection, select } = navigation;
  const { t } = locale;
  const [api] = useState(() => cases(client, scope, incident));
  const panel = useRef<HTMLElement>(null);
  useEffect(() => {
    if (selection.caseId) panel.current?.focus();
  }, [selection.caseId]);
  const [openOnly, filter] = useState(true);
  const [bbox, apply] = useState<string>();
  const [open, toggle] = useState(Boolean(selection.caseId));
  if (!user.permissions.includes("incident.view")) return null;
  return <section ref={panel} tabIndex={-1} data-fold="" aria-label={t("cases")} className="grid min-inline-0 gap-3 border-bs border-border pbs-4">
    {selection.caseId ? <>
      <Action icon={ArrowLeft} label={t("caseBack")} variant="secondary" onPress={() => { toggle(true); select({ ...selection, caseId: undefined }); }} />
      <RecoveryBoundary locale={locale}>
        <Detail planner={connected && writable && user.permissions.includes("route.plan") ? { user, scope, client, locale } : undefined}
          writer={writable ? user : undefined} key={selection.caseId} api={api} locale={locale} id={selection.caseId} />
      </RecoveryBoundary>
    </> : <>
      <Action icon={ClipboardList} expanded={open} label={t(open ? "caseHide" : "cases")} variant="secondary" onPress={() => { toggle(!open); }} />
      {open && <Queue api={api} locale={locale} open={openOnly} filter={filter} bbox={bbox} apply={apply}
        select={caseId => { select({ ...selection, caseId }); }} />}
    </>}
  </section>;
}
