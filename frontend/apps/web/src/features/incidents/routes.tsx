import { Route, TriangleAlert } from "lucide-react";
import { RouteMap } from "../map/route-map";
import { MapContent } from "../map/slot";
import { useRef, useState } from "react";
import { routes, type Routes } from "@rescuevision/api";
import { times, Action } from "@rescuevision/ui";
import { fill, Results } from "../common";
import type { Locale, Props } from "./manage";
import { Known, Lines } from "../ghosts";
import { sheet } from "./ghosts";
import { RouteWait } from "./shelf-ghosts";

interface Authority { live: boolean; current: string | null }
interface Panel { api: Routes; locale: Locale }
interface Path { reversed_edges?: boolean[]; segment_ids: number[]; unverified: number[]; length_m: number; est_travel_s: number }

export function RoutePath({ row, locale }: { row: Path; locale: Locale }) {
  const { t } = locale;
  const unknown = new Set(row.unverified);
  return <>
    <p className="flex items-center gap-2 text-lg font-semibold tabular-nums">
      <Route aria-hidden className="block-5 inline-5 shrink-0 text-fg-muted" />
      {fill(t("routeEstimate"), { length: row.length_m.toLocaleString(locale.locale),
      seconds: row.est_travel_s.toLocaleString(locale.locale) })}</p>
    <h5 className="mbs-2 text-sm font-medium text-fg-muted">{t("routeSegments")}</h5>
    <ol className="grid list-decimal gap-1 ps-8 text-sm tabular-nums">{row.segment_ids.map((id, index) => <li className="rounded-lg px-2 py-1 marker:text-fg-muted odd:bg-field" key={String(index) + "/" + String(id)}>
      {fill(t("roadId"), { id: String(id) })} {unknown.has(id) && <strong className="inline-flex items-center gap-1"><TriangleAlert aria-hidden className="block-4 inline-4 shrink-0" />{t("routeUnknown")}</strong>}
      {row.reversed_edges?.[index] && <span className="ms-2 font-medium">{t("planReverse")}</span>}
    </li>)}</ol>
  </>;
}

function Detail({ api, locale, id, active }: Panel & { id: string; active: boolean }) {
  const query = api.useDetail(id);
  const list = useRef<HTMLDivElement>(null);
  const row = query.data;
  return <Results locale={locale} query={query} pending={<RouteWait locale={locale} />}>
    {query.fetchStatus === "paused" && <p role="status">{locale.t("routeUnavailable")}</p>}
    {query.isSuccess && query.isFetchedAfterMount && query.fetchStatus === "idle" && row && <>
      {active && row.status === "ACTIVE" && !row.invalidated_by_alert_id ?
        <>
          <MapContent layer="routes">
            <RouteMap locale={locale} id={row.id} coordinates={row.coordinates} unknown={row.unverified.length > 0}
              inspect={() => { list.current?.focus(); }} />
          </MapContent>
          <div tabIndex={-1} ref={list}><RoutePath row={row} locale={locale} /></div>
        </> : <strong role="alert" className="flex items-center gap-2 border-s-2 border-severity-critical ps-3"><TriangleAlert aria-hidden className="block-5 inline-5 shrink-0 text-severity-critical" />{locale.t("routeStop")}</strong>}
      {row.alert_title && <bdi className="wrap-anywhere">{row.alert_title}</bdi>}
      {row.invalidated_by_alert_id && <bdi className="wrap-anywhere">{row.invalidated_by_alert_id}</bdi>}
    </>}
  </Results>;
}

function History({ api, locale, live, current }: Panel & Authority) {
  const { t } = locale;
  const [selected, select] = useState<string>();
  const query = api.useRoutes();
  const rows = query.data?.pages.flatMap(page => page.items);
  return <Results locale={locale} query={query} empty={!rows?.length} pending={times(2, index => <article key={index} className={sheet + " text-sm"}><Lines sizes={["sm", "lg", "md"]} /><Known icon={Route} label={t("routeInspect")} expanded={false} /></article>)}>
    {query.fetchStatus === "paused" && <p role="status">{t("routeUnavailable")}</p>}
    {rows?.map(row => <article className="grid content-start gap-1.5 rounded-xl border border-border bg-field/40 p-4 text-sm" key={row.id}>
      {(selected !== row.id || row.status !== "ACTIVE") && <strong>{t(row.status)}</strong>}
      <p>{t(row.algorithm)} · {fill(t("routeRank"), { rank: row.rank.toLocaleString(locale.locale) })}</p>
      <time className="text-sm text-fg-muted tabular-nums" dateTime={row.computed_at}>{new Date(row.computed_at).toLocaleString(locale.locale)}</time>
      <Action icon={Route} expanded={query.isSuccess && query.fetchStatus === "idle" && selected === row.id} variant="secondary" label={t("routeInspect")} disabled={!query.isSuccess || query.fetchStatus !== "idle"}
        onPress={() => { select(selected === row.id ? undefined : row.id); }} />
      {query.isSuccess && query.fetchStatus === "idle" && selected === row.id &&
        <Detail api={api} id={row.id} locale={locale} active={live && row.id === current && row.status === "ACTIVE" && !row.invalidated_by_alert_id} />}
    </article>)}
  </Results>;
}

export function MissionRoutes({ client, scope, locale, incident, mission, live, current }: Omit<Props, "user"> & Authority & { incident: string; mission: string }) {
  const [api] = useState(() => routes(client, scope, incident, mission));
  const [shown, toggle] = useState(false);
  return <section className="grid gap-2" aria-label={locale.t("missionRoutes")}>
    <Action icon={Route} expanded={shown} variant="secondary" label={locale.t(shown ? "hideRoutes" : "missionRoutes")} onPress={() => { toggle(!shown); }} />
    {shown && !live && <p role="status">{locale.t("routeUnavailable")}</p>}
    {shown && <History current={current} live={live} api={api} locale={locale} />}
  </section>;
}
