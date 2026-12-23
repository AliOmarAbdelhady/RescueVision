import { ArrowLeft, ListFilter, Milestone } from "lucide-react";
import type { Navigation } from "./search";
import { MapImport } from "./road-import";
import { Observation } from "./observation";
import { MapContent } from "../map/slot";
import { RoadMap } from "../map/road-map";
import { useMemo, useState } from "react";
import { roads, type Roads } from "@rescuevision/api";
import { Bone, times, Action } from "@rescuevision/ui";
import { fill, Heading, Results } from "../common";
import { Area } from "./area";
import type { Locale, Props } from "./manage";
import { Known, cycle, slip } from "../ghosts";
import { DetailWait } from "./shelf-ghosts";

interface Panel { api: Roads; locale: Locale }
interface Selection extends Panel { id: number }

function Depth({ locale, depth }: { locale: Locale; depth: number | null }) {
  return depth !== null && <p>{fill(locale.t("roadWater"), { depth: depth.toLocaleString(locale.locale) })}</p>;
}

function History({ api, locale, id }: Selection) {
  const query = api.useHistory(id);
  const rows = query.data?.pages.flatMap(page => page.items);
  return <section className="grid min-inline-0 gap-3 border-bs border-border pbs-4" aria-label={locale.t("roadHistory")}>
    <h4>{locale.t("roadHistory")}</h4>
    <Results locale={locale} query={query} empty={!rows?.length} pending={<DetailWait lines={["md", "md", "md"]} />}>
      <ol className="grid gap-2">{rows?.map(row => <li key={row.id}>
        <p>{locale.t(row.condition)}</p>
        <Depth locale={locale} depth={row.water_depth_cm} />
        <time dateTime={row.observed_at}>{new Date(row.observed_at).toLocaleString(locale.locale)}</time>
      </li>)}</ol>
    </Results>
  </section>;
}

function Detail({ api, locale, id, reporter, closed }: Selection & { reporter?: Props["user"]; closed: boolean }) {
  const query = api.useDetail(id);
  const row = query.isSuccess && query.isFetchedAfterMount ? query.data : undefined;
  const { t } = locale;
  return <Results held={query.isSuccess && !query.isFetchedAfterMount} locale={locale} query={query} pending={<DetailWait lines={["md", "lg", "md"]} tools={["md"]} />}>
    {row && (closed && !(row.cost < 0 && row.reverse_cost < 0) ? <p role="alert">{t("noAccess")}</p> : <>
      <strong>{t(row.condition)}</strong>
      <p>{t(row.road_class)} · {fill(t("roadLength"), { length: row.length_m.toLocaleString(locale.locale) })}</p>
      <Depth locale={locale} depth={row.water_depth_cm} />
      {row.closing_alerts.length > 0 && <>
        <h4>{t("roadClosures")}</h4>
        <ul>{row.closing_alerts.map(alert => <li key={alert} className="wrap-anywhere"><bdi>{alert}</bdi></li>)}</ul>
      </>}
      {query.isSuccess && reporter && <Observation api={api} id={id} user={reporter} locale={locale}
        closed={row.condition === "HAZARD_CLOSED"} />}
      {query.isSuccess && <History id={id} api={api} locale={locale} />}
    </>)}
  </Results>;
}

function Segments({ api, locale, bbox, closed, selected, select }: Panel & {
  bbox: string; closed: boolean; selected?: number; select: (id?: number) => void;
}) {
  const { t } = locale;
  const query = api.useSegments(bbox, closed);
  const rows = useMemo(() => query.data?.pages.flatMap(page => page.items), [query.data]);
  return <>
    <Results locale={locale} query={query} empty={!rows?.length} pending={times(4, index => <article key={index} className={slip}><Known icon={Milestone} name="md" /><Bone size={cycle(index)} /><Bone size="sm" /></article>)}>
      {query.isSuccess && rows && <MapContent layer="roads">
        <RoadMap locale={locale} rows={rows} selected={selected} select={select} updated={query.dataUpdatedAt} />
      </MapContent>}
      {rows?.map(row => <article key={row.id} className="grid gap-2 rounded-lg bg-surface-raised p-3">
        <Action icon={Milestone} variant="secondary" label={fill(t("roadId"), { id: String(row.id) })}
          onPress={() => { select(selected === row.id ? undefined : row.id); }} />
        {row.name && <bdi className="wrap-anywhere">{row.name}</bdi>}
        {selected !== row.id && <strong>{t(row.condition)}</strong>}
      </article>)}
    </Results>
  </>;
}

export function RoadPanel({ client, scope, incident, locale, user, writable, navigation }: Props & { incident: string; writable: boolean; navigation?: Navigation }) {
  const [api] = useState(() => roads(client, scope, incident));
  const [bbox, apply] = useState<string>();
  const [local, setLocal] = useState<{ segment?: number; closed?: boolean }>({});
  const { segment, closed = false } = navigation?.selection ?? local;
  function choose(segment?: number, filter = closed) {
    const next = { segment, closed: filter || undefined };
    if (navigation) navigation.select({ ...navigation.selection, ...next });
    else setLocal(next);
  }
  if (!user.permissions.includes("incident.view")) return null;
  return <section className="grid min-inline-0 gap-3 border-bs border-border pbs-4" aria-label={locale.t("roads")}>
    <Heading title={locale.t("roads")}>
    <Area locale={locale} label={locale.t("roadArea")} apply={box => { apply(box); if (segment) choose(); }} />
    <Action icon={ListFilter} variant="secondary" label={locale.t(closed ? "roadAll" : "roadClosed")}
      onPress={() => { choose(undefined, !closed); }} />
    </Heading>
    {writable && user.permissions.includes("analysis.run") && <MapImport client={client} scope={scope}
      locale={locale} incident={incident} origin={import.meta.env.VITE_STORAGE_ORIGIN as unknown} />}
    {bbox && <>
      <bdi>{bbox}</bdi>
      <Segments closed={closed} selected={segment} select={choose} key={bbox} bbox={bbox} api={api} locale={locale} />
    </>}
    {segment !== undefined && <>
      <Action icon={ArrowLeft} variant="secondary" label={locale.t("back")} onPress={() => { choose(); }} />
      <bdi>{fill(locale.t("roadId"), { id: String(segment) })}</bdi>
      <Detail key={segment} id={segment} closed={closed} api={api} locale={locale}
        reporter={writable && user.permissions.includes("hazard.report") ? user : undefined} />
    </>}
  </section>;
}
