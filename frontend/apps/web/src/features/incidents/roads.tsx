import { RoadImport } from "./road-import";
import { Observation } from "./observation";
import { MapContent } from "../map/slot";
import { RoadMap } from "../map/road-map";
import { useMemo, useState } from "react";
import { roads, type Roads } from "@rescuevision/api";
import { Action } from "@rescuevision/ui";
import { fill, Results } from "../common";
import { Area } from "./area";
import type { Locale, Props } from "./manage";

interface Panel { api: Roads; locale: Locale }
interface Selection extends Panel { id: number }

function Depth({ locale, depth }: { locale: Locale; depth: number | null }) {
  return depth !== null && <p>{fill(locale.t("roadWater"), { depth: depth.toLocaleString(locale.locale) })}</p>;
}

function History({ api, locale, id }: Selection) {
  const query = api.useHistory(id);
  const rows = query.data?.pages.flatMap(page => page.items);
  return <section className="grid gap-2" aria-label={locale.t("roadHistory")}>
    <h4>{locale.t("roadHistory")}</h4>
    <Results locale={locale} query={query} empty={!rows?.length}>
      <ol className="grid gap-2">{rows?.map(row => <li key={row.id}>
        <p>{locale.t(row.condition)}</p>
        <Depth locale={locale} depth={row.water_depth_cm} />
        <time dateTime={row.observed_at}>{new Date(row.observed_at).toLocaleString(locale.locale)}</time>
      </li>)}</ol>
    </Results>
  </section>;
}

function Detail({ api, locale, id, reporter }: Selection & { reporter?: Props["user"] }) {
  const query = api.useDetail(id);
  const row = query.data;
  const { t } = locale;
  return <Results locale={locale} query={query}>
    {row && <>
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
    </>}
  </Results>;
}

function Segments({ api, locale, bbox, reporter }: Panel & { bbox: string; reporter?: Props["user"] }) {
  const { t } = locale;
  const [closed, filter] = useState(false);
  const [selected, select] = useState<number>();
  const query = api.useSegments(bbox, closed);
  const rows = useMemo(() => query.data?.pages.flatMap(page => page.items), [query.data]);
  return <>
    <Action variant="secondary" label={t(closed ? "roadAll" : "roadClosed")}
      onPress={() => { select(undefined); filter(!closed); }} />
    <Results locale={locale} query={query} empty={!rows?.length}>
      {query.isSuccess && rows && <MapContent layer="roads">
        <RoadMap locale={locale} rows={rows} selected={selected} select={select} updated={query.dataUpdatedAt} />
      </MapContent>}
      {rows?.map(row => <article key={row.id} className="grid gap-2 rounded-lg bg-surface-raised p-3">
        <Action variant="secondary" label={fill(t("roadId"), { id: String(row.id) })}
          onPress={() => { select(selected === row.id ? undefined : row.id); }} />
        {row.name && <bdi className="wrap-anywhere">{row.name}</bdi>}
        {selected === row.id && query.isSuccess ? <Detail reporter={reporter} api={api} locale={locale} id={row.id} /> : <strong>{t(row.condition)}</strong>}
      </article>)}
    </Results>
  </>;
}

export function RoadPanel({ client, scope, incident, locale, user, writable }: Props & { incident: string; writable: boolean }) {
  const [api] = useState(() => roads(client, scope, incident));
  const [bbox, apply] = useState<string>();
  if (!user.permissions.includes("incident.view")) return null;
  return <section className="grid gap-2" aria-label={locale.t("roads")}>
    <h3 className="text-xl">{locale.t("roads")}</h3>
    {writable && user.permissions.includes("analysis.run") && <RoadImport client={client} scope={scope}
      locale={locale} incident={incident} origin={import.meta.env.VITE_STORAGE_ORIGIN as unknown} />}
    <Area locale={locale} label={locale.t("roadArea")} apply={apply} />
    {bbox && <>
      <bdi>{bbox}</bdi>
      <Segments reporter={writable && user.permissions.includes("hazard.report") ? user : undefined} key={bbox} bbox={bbox} api={api} locale={locale} />
    </>}
  </section>;
}
