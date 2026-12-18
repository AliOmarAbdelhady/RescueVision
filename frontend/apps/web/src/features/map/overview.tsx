import { useMemo, useState } from "react";
import { buildings } from "@rescuevision/api/src/buildings";
import { hazards, roads, viewport, zones, type useIncident } from "@rescuevision/api";
import { Action } from "@rescuevision/ui";
import type { Props } from "../incidents/manage";
import Canvas, { bounds, webgl } from "./canvas";
import { areaFeatures, collection, roadLines, type Collection } from "./features";

type Context = Pick<Props, "client" | "scope" | "locale"> & {
  item: { id: string; area: NonNullable<ReturnType<typeof useIncident>["data"]>["pages"][number]["area"] };
  selected?: string;
  select?: (id: string) => void;
};
const keys = ["incidentArea", "roads", "buildings", "hazards", "zones"] as const;
type Layer = typeof keys[number];
type Layers = Partial<Record<Layer, Collection>>;
const grades = ["NO_DAMAGE", "MINOR", "MAJOR", "DESTROYED", "UNCLASSIFIED"] as const;

function Display({ layers, partial, context: { locale, selected, select } }: { layers: Layers; partial: boolean; context: Context }) {
  const [hidden, hide] = useState<Layer[]>([]);
  const { t } = locale;
  const data = useMemo<Collection>(() => ({
    type: "FeatureCollection",
    features: keys.flatMap(key => hidden.includes(key) ? [] : (layers[key]?.features ?? []).map(feature => ({
      ...feature, properties: { ...feature.properties, layer: key },
    }))),
  }), [layers, hidden]);
  const [drawn] = useState(webgl);
  return <div data-cartography="" className="grid min-inline-0 gap-2">
    <div className="flex flex-wrap gap-1 rounded-lg border border-border bg-glass p-1 shadow-rim backdrop-blur-panel" role="group" aria-label={t("incidentLayers")}>
      {keys.map(key => <Action key={key} variant="secondary" label={t(key)} pressed={!hidden.includes(key)}
        disabled={!layers[key]?.features.length}
        onPress={() => { hide(current => current.includes(key) ? current.filter(value => value !== key) : [...current, key]); }} />)}
    </div>
    {partial && <p role="status" className="text-sm text-severity-high">{t("partialMap")}</p>}
    {drawn ? <Canvas data={data} select={id => {
      if (layers.zones?.features.some(row => row.properties.id === id)) select?.(id);
    }} selected={selected} locale={locale} label={t("incidentMap")} /> : <p role="status">{t("mapUnavailable")}</p>}
    {!data.features.length && <p role="status">{t("awaitingLocations")}</p>}
    {!hidden.includes("buildings") && !!layers.buildings?.features.length && <ul className="flex flex-wrap gap-x-3 gap-y-1 text-xs" aria-label={t("damageGrade")}>
      {grades.map(grade => <li key={grade} className="flex items-center gap-1"><span data-grade={grade} className="block-2 inline-2 rounded-sm" />{t(grade)}</li>)}
    </ul>}
    <p className="text-xs text-fg-muted">{t("loadedFeatures")}</p>
  </div>;
}

function WithRoads({ context, layers, bbox, partial }: { context: Context; layers: Layers; bbox: string; partial: boolean }) {
  const query = roads(context.client, context.scope, context.item.id).useSegments(bbox, false);
  const combined = useMemo(() => ({ ...layers, roads: query.isSuccess && query.isFetchedAfterMount ?
    roadLines(query.data.pages.flatMap(page => page.items)) : undefined }), [layers, query.isSuccess, query.isFetchedAfterMount, query.data]);
  return <Display context={context} layers={combined} partial={partial || query.isError || query.hasNextPage} />;
}

export function Overview(context: Context) {
  const { item, client, scope } = context;
  const incidentArea = useMemo(() => areaFeatures([{ id: item.id, geom: item.area }]), [item.id, item.area]);
  const extent = incidentArea && bounds(incidentArea);
  const bbox = viewport.safeParse(extent?.map(n => n.toFixed(7)).join(","));
  const structures = buildings(client, scope, item.id).useBuildings(bbox.data);
  const risks = hazards(client, scope, item.id).useHazards(bbox.data);
  const areas = zones(client, scope, item.id).useZones();
  const blocks = structures.isSuccess && structures.isFetchedAfterMount ? structures.data : undefined;
  const reports = risks.isSuccess && risks.isFetchedAfterMount ? risks.data : undefined;
  const places = areas.isSuccess && areas.isFetchedAfterMount ? areas.data : undefined;
  const layers = useMemo(() => {
    const rows = blocks?.pages.flatMap(page => page.items) ?? [];
    const damage = new Map(rows.map(row => [row.id, row.damage_grade ?? "UNCLASSIFIED"]));
    const footprints = areaFeatures(rows.map(row => ({ id: row.id, geom: row.footprint })));
    for (const feature of footprints?.features ?? []) feature.properties.grade = damage.get(feature.properties.id);
    return {
      incidentArea,
      buildings: footprints,
      hazards: areaFeatures(reports?.pages.flatMap(page => page.items) ?? []),
      zones: collection(places?.pages.flatMap(page => page.items) ?? []),
    };
  }, [incidentArea, reports, blocks, places]);
  const partial = [structures, risks, areas].some(query => query.isError || query.hasNextPage);
  return bbox.success ? <WithRoads context={context} layers={layers} bbox={bbox.data} partial={partial} /> :
    <Display context={context} layers={layers} partial />;
}
