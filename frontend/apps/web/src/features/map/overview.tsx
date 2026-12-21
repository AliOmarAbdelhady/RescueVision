import { Building2, ChevronLeft, ChevronRight, Milestone, Scan, TriangleAlert, VectorSquare, X } from "lucide-react";
import { useMemo, useState } from "react";
import { buildings } from "@rescuevision/api/src/buildings";
import { hazards, roads, viewport, zones, type useIncident } from "@rescuevision/api";
import { Action } from "@rescuevision/ui";
import type { Props } from "../incidents/manage";
import { inspect, keys, type Layer, type Layers } from "./inspection";
import { HeightControl } from "./area-map";
import Canvas, { bounds, webgl } from "./canvas";
import { areaFeatures, collection, roadLines } from "./features";

type Context = Pick<Props, "client" | "scope" | "locale"> & {
  item: { id: string; area: NonNullable<ReturnType<typeof useIncident>["data"]>["pages"][number]["area"] };
  selected?: string;
  select?: (id: string | undefined) => void;
};
type Details = Partial<Record<Layer, Map<string, string>>>;
const layerIcons = { incidentArea: Scan, roads: Milestone, buildings: Building2, hazards: TriangleAlert, zones: VectorSquare };
const grades = ["NO_DAMAGE", "MINOR", "MAJOR", "DESTROYED", "UNCLASSIFIED"] as const;

function Display({ layers, details, partial, context: { locale, selected, select } }: { layers: Layers; details: Details; partial: boolean; context: Context }) {
  const [hidden, hide] = useState<Layer[]>([]);
  const { t } = locale;
  const [open, expand] = useState(false);
  const [focus, highlight] = useState<{ key: string; zone?: string }>();
  const [raised, raise] = useState(false);
  const [offset, move] = useState(0);
  const { data, rows } = useMemo(() => inspect(layers, hidden, (layer, id) => {
    if (layer === "roads") return t("roadId").replace("{id}", id) + (details.roads?.get(id) ?? "");
    return details[layer]?.get(id) ?? t(layer);
  }), [layers, hidden, details, t]);
  const active = rows.find(row => row.key === (focus && focus.zone === selected ? focus.key : selected && "zones:" + selected));
  const available = !!data?.features.some(feature => feature.properties.height !== undefined);
  const start = offset < rows.length ? offset : 0;
  function choose(key: string) {
    const index = rows.findIndex(row => row.key === key);
    const row = rows[index];
    if (!row) return;
    if (row.layer === "zones" && select) {
      highlight(undefined);
      select(row.id);
    } else highlight({ key, zone: selected });
    move(Math.floor(index / 10) * 10);
  }
  const [drawn] = useState(webgl);
  return <div data-cartography="" className="grid min-inline-0 gap-2">
    <div className="flex flex-wrap gap-1 rounded-lg border border-border/70 bg-surface-raised p-1 backdrop-blur-panel" role="group" aria-label={t("incidentLayers")}>
      {keys.map(key => <Action icon={layerIcons[key]} key={key} variant="secondary" label={t(key)} pressed={!hidden.includes(key)}
        disabled={!layers[key]?.features.length}
        onPress={() => { hide(current => current.includes(key) ? current.filter(value => value !== key) : [...current, key]); }} />)}
    </div>
    {partial && <p role="status" className="text-sm text-severity-high">{t("partialMap")}</p>}
    {drawn && data ? <Canvas data={data} select={choose} raised={available && raised}
      selected={active?.key} locale={locale} label={t("incidentMap")} /> : <p role="status">{t("mapUnavailable")}</p>}
    {!rows.length && <p role="status">{t("awaitingLocations")}</p>}
    {active && <div className="flex min-inline-0 items-center justify-between gap-2 border-s-2 border-gold ps-2">
      <p role="status" className="min-inline-0 wrap-anywhere text-sm"><bdi>{active.label}</bdi></p>
      <Action icon={X} variant="secondary" label={t("clearHighlight")} onPress={() => {
        if (active.layer === "zones" && select) select(undefined);
        highlight({ key: "", zone: selected });
      }} />
    </div>}
    {!hidden.includes("buildings") && !!layers.buildings?.features.length && <ul className="flex flex-wrap gap-x-3 gap-y-1 text-xs" aria-label={t("damageGrade")}>
      {grades.map(grade => <li key={grade} className="flex items-center gap-1"><span data-grade={grade} className="block-2 inline-2 rounded-sm" />{t(grade)}</li>)}
    </ul>}
    <div className="flex flex-wrap items-center gap-2">
      <Action icon={Scan} variant="secondary" label={t("inspectFeatures")} expanded={open} disabled={!rows.length}
        onPress={() => { expand(!open); }} />
      {drawn && available && <HeightControl locale={locale} available={available} raised={raised} raise={raise} />}
    </div>
    {open && !!rows.length && <div data-inspection="" className="grid min-inline-0 gap-2">
      <p className="text-xs text-fg-muted">{t("hazardMapNote")}</p>
      <ul className="grid gap-1" aria-label={t("loadedFeatures")}>
        {rows.slice(start, start + 10).map(row => <li key={row.key} className="grid gap-1">
          <Action icon={layerIcons[row.layer]} variant={active?.key === row.key ? "primary" : "secondary"} pressed={active?.key === row.key} label={row.label} onPress={() => { choose(row.key); }} />
        </li>)}
      </ul>
      <div className="flex flex-wrap gap-2">
        {start > 0 && <Action icon={ChevronLeft} variant="secondary" label={t("overlayPrevious")} onPress={() => { move(start - 10); }} />}
        {start + 10 < rows.length && <Action icon={ChevronRight} variant="secondary" label={t("overlayNext")} onPress={() => { move(start + 10); }} />}
      </div>
    </div>}
  </div>;
}

function WithRoads({ context, layers, details, bbox, partial }: { context: Context; layers: Layers; details: Details; bbox: string; partial: boolean }) {
  const query = roads(context.client, context.scope, context.item.id).useSegments(bbox, false);
  const combined = useMemo(() => ({ ...layers, roads: query.isSuccess && query.isFetchedAfterMount ?
    roadLines(query.data.pages.flatMap(page => page.items)) : undefined }), [layers, query.isSuccess, query.isFetchedAfterMount, query.data]);
  const labels = useMemo(() => ({ ...details, roads: new Map(combined.roads?.features.map(({ properties }) =>
    [properties.id, properties.closed ? " · " + context.locale.t("closedBothWays") : ""])) }), [details, combined, context.locale]);
  return <Display context={context} details={labels} layers={combined} partial={partial || query.isError || query.hasNextPage} />;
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
    const footprints = areaFeatures(rows.map(row => ({ id: row.id, geom: row.footprint, height: row.height_m })));
    for (const feature of footprints?.features ?? []) feature.properties.grade = damage.get(feature.properties.id);
    return {
      incidentArea,
      buildings: footprints,
      hazards: areaFeatures(reports?.pages.flatMap(page => page.items) ?? []),
      zones: collection(places?.pages.flatMap(page => page.items) ?? []),
    };
  }, [incidentArea, reports, blocks, places]);
  const { t } = context.locale;
  const details = useMemo<Details>(() => ({
    incidentArea: new Map([[item.id, t("incidentArea")]]),
    zones: new Map(places?.pages.flatMap(page => page.items.map(row => [row.id, row.name + " · " + t(row.zone_type)] as const))),
    hazards: new Map(reports?.pages.flatMap(page => page.items.map(row => [row.id,
      [t(row.hazard_type), t(row.status), t(row.origin)].join(" · ")] as const))),
    buildings: new Map(blocks?.pages.flatMap(page => page.items.map(row => [row.id,
      [t("buildings"), row.id, t(row.damage_grade ?? "UNCLASSIFIED"),
        ...(row.height_m ? [t("buildingHeight") + " " + row.height_m.toLocaleString(context.locale.locale)] : [])].join(" · ")] as const))),
  }), [item.id, t, places, reports, blocks, context.locale.locale]);
  const partial = [structures, risks, areas].some(query => query.isError || query.hasNextPage);
  return bbox.success ? <WithRoads context={context} details={details} layers={layers} bbox={bbox.data} partial={partial} /> :
    <Display context={context} details={details} layers={layers} partial />;
}
