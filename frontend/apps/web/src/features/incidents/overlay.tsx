import { ChevronLeft, ChevronRight, MapPin, Minus, Plus } from "lucide-react";
import { category } from "../map/category";
import { Location } from "./location";
import { useEffect, useMemo, useRef, useState } from "react";
import type { layers, mapProducts } from "@rescuevision/api/src/imagery";
import { Action } from "@rescuevision/ui";
import Canvas, { webgl } from "../map/canvas";
import { areaFeatures, type AreaGeometry } from "../map/features";
import { Results } from "../common";
import type { Locale } from "./manage";
import { MapGhost } from "../ghosts";

type Layer = typeof layers[number];
type Api = ReturnType<typeof mapProducts>;
type Rows = NonNullable<ReturnType<Api["useOverlay"]>["data"]>;
interface Props { api: Api; locale: Locale; names: Layer[]; area: string }
const key = (row: Rows[number]) => row.layer + "/" + row.id;

function shapes(rows: Rows) {
  const items: { id: string; geom: AreaGeometry }[] = [];
  for (const row of rows) {
    const id = key(row);
    const geom = row.geometry;
    if (!geom) continue;
    if (geom.type === "MultiPoint") {
      for (const coordinates of geom.coordinates) items.push({ id, geom: { type: "Point", coordinates } });
    } else if (geom.type === "MultiLineString") {
      for (const coordinates of geom.coordinates) items.push({ id, geom: { type: "LineString", coordinates } });
    } else items.push({ id, geom });
    if (items.length > 5000) return;
  }
  return areaFeatures(items);
}

function Places({ rows, locale }: { rows: Rows; locale: Locale }) {
  const { t } = locale;
  const [drawn] = useState(webgl);
  const [offset, move] = useState(0);
  const [selected, mark] = useState<string>();
  const focus = useRef<HTMLLIElement>(null);
  const data = useMemo(() => shapes(rows), [rows]);
  function select(id: string) {
    const index = rows.findIndex(row => key(row) === id);
    if (index < 0) return;
    move(Math.floor(index / 25) * 25);
    mark(id);
  }
  useEffect(() => { focus.current?.focus(); }, [selected, offset]);
  return <>
    {data && drawn ? <Canvas data={data} locale={locale} label={t("overlayTitle")} selected={selected} select={select} /> :
      <p role="status">{t("mapUnavailable")}</p>}
    <ol className="grid gap-2">
      {rows.slice(offset, offset + 25).map(row => {
        const id = key(row);
        const active = selected === id;
        return <li key={id} tabIndex={-1} ref={active ? focus : undefined} className="grid gap-1 wrap-anywhere">
          <Action icon={MapPin} label={t(row.layer) + " · " + row.id} variant={active ? "primary" : "secondary"} onPress={() => { select(id); }} />
          {active && <strong>{t("overlaySelected")}</strong>}
          {row.properties.category && <bdi>{category(t, row.properties.category)}</bdi>}
          {row.geometry ? <Location geom={row.geometry} locale={locale} /> : <p>{t("overlayMissing")}</p>}
        </li>;
      })}
    </ol>
    {offset > 0 && <Action icon={ChevronLeft} label={t("overlayPrevious")} onPress={() => { move(offset - 25); }} />}
    {offset + 25 < rows.length && <Action icon={ChevronRight} label={t("overlayNext")} onPress={() => { move(offset + 25); }} />}
  </>;
}

function Snapshot({ api, names, area, locale }: Props) {
  const query = api.useOverlay(names, area);
  return <Results query={query} locale={locale} empty={query.data?.length === 0} pending={<MapGhost />}>
    {query.fetchStatus === "paused" && <p role="status">{locale.t("stale")}</p>}
    {query.isSuccess && query.isFetchedAfterMount && query.fetchStatus === "idle" &&
      <Places rows={query.data} locale={locale} />}
  </Results>;
}

export default function Overlay(props: Props) {
  const [chosen, set] = useState<Layer[]>([]);
  const { locale, names } = props;
  const selected = names.filter(name => chosen.includes(name));
  return <fieldset className="grid gap-2">
    <legend>{locale.t("overlayTitle")}</legend>
    <p>{locale.t("overlayHint")}</p>
    {names.map(name => {
      const active = selected.includes(name);
      return <Action icon={active ? Minus : Plus} key={name} variant={active ? "primary" : "secondary"} disabled={!active && selected.length === 3}
        label={locale.t(active ? "overlayRemove" : "overlayAdd") + " · " + locale.t(name)}
        onPress={() => { set(active ? selected.filter(value => value !== name) : [...selected, name]); }} />;
    })}
    {selected.length > 0 && <Snapshot key={selected.join()} {...props} names={selected} />}
  </fieldset>;
}
