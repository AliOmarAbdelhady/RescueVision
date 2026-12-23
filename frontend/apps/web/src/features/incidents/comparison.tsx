import { Box, Layers2, Route } from "lucide-react";
import { useMemo, useState } from "react";
import { viewport, type Routes } from "@rescuevision/api";
import { buildings } from "@rescuevision/api/src/buildings";
import { Action } from "@rescuevision/ui";
import { fill, Results } from "../common";
import Canvas, { bounds, webgl } from "../map/canvas";
import { areaFeatures, routeLine, type Collection } from "../map/features";
import type { Props } from "./manage";
import { MapGhost } from "../ghosts";

type Options = Awaited<ReturnType<Routes["plan"]>>["options"];
type Input = Omit<Props, "user"> & { incident: string; options: Options };
type Panel = Omit<Input, "options"> & { lines: Collection; selected: string; select: (id: string) => void };

function routes(options: Options): Collection | undefined {
  const lines: Collection = { type: "FeatureCollection", features: [] };
  for (const option of options) {
    const line = routeLine(String(option.rank), option.coordinates);
    if (!line) return;
    lines.features.push(...line.features);
  }
  return lines;
}

function Context({ lines, selected, select, client, scope, incident, locale, bbox }: Panel & { bbox: string }) {
  const { t } = locale;
  const query = buildings(client, scope, incident).useBuildings(bbox);
  const rows = query.isSuccess && query.isFetchedAfterMount && query.fetchStatus === "idle"
    ? query.data.pages.flatMap(page => page.items) : [];
  const shapes = areaFeatures(rows.map(row => ({ id: row.id, geom: row.footprint, height: row.height_m })));
  const raised = shapes?.features.some(feature => feature.properties.height !== undefined) ?? false;
  const data: Collection = { ...lines, features: [...(shapes?.features ?? []), ...lines.features] };
  return <Results query={query} locale={locale} pending={<MapGhost />}>
    {query.isSuccess && query.fetchStatus === "idle" && <>
      <p>{t(raised ? "compareExtent" : "buildingHeightsMissing")}</p>
      <Canvas data={data} raised={raised} selected={selected} select={select} locale={locale} label={t("compareRoutes")} />
      {rows.map(row => <p key={row.id}><bdi>{row.id}</bdi> · {t("buildingHeight")} · {row.height_m?.toLocaleString(locale.locale) ?? t("buildingHeightsMissing")}</p>)}
    </>}
  </Results>;
}

export default function Comparison({ options, ...props }: Input) {
  const { locale } = props;
  const { t } = locale;
  const [drawn] = useState(webgl);
  const [raised, toggle] = useState(false);
  const [rank, highlight] = useState(options[0]?.rank);
  const lines = useMemo(() => routes(options), [options]);
  const box = lines && bounds(lines);
  const chosen = options.find(option => option.rank === rank);
  if (!drawn || !lines || !box || !chosen) return <p role="status">{t("mapUnavailable")}</p>;
  const bbox = viewport.safeParse(box.map((v, i) => (v + (i < 2 ? -0.0001 : 0.0001)).toFixed(7)).join(","));
  const selected = String(chosen.rank);
  function select(id: string) {
    const row = options.find(option => String(option.rank) === id);
    if (row) highlight(row.rank);
  }
  return <>
    <p>{t("compareOnly")}</p>
    <div data-segments="" className="flex flex-wrap gap-1">{options.map(option =>
      <Action icon={Route} key={option.rank} label={fill(t("routeRank"), { rank: option.rank.toLocaleString(locale.locale) })}
        pressed={chosen.rank === option.rank} variant={chosen.rank === option.rank ? "primary" : "secondary"} onPress={() => { highlight(option.rank); }} />)}
    </div>
    {chosen.unverified.length > 0 && <strong>{t("routeMapUnknown")}</strong>}
    {bbox.success ? <Action icon={raised ? Layers2 : Box} variant="secondary" label={t(raised ? "buildings2D" : "compareHeights")} onPress={() => { toggle(!raised); }} /> :
      <p>{t("compareLarge")}</p>}
    {raised && bbox.success ? <Context {...props} lines={lines} selected={selected} select={select} bbox={bbox.data} /> :
      <Canvas data={lines} locale={locale} label={t("compareRoutes")} selected={selected} select={select} />}
  </>;
}
