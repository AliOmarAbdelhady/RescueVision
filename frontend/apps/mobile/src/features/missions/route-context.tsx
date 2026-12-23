import { AlertTriangle, ChevronDown, ChevronUp, Layers, Map, Minus, Route } from "lucide-react-native";
import { Suspense, useState } from "react";
import { Text, View } from "react-native";
import { hazards, roads, viewport, zones, type Gateway, type Scope } from "@rescuevision/api";
import { Action, Bone, RecoveryBoundary, Skeleton, times } from "@rescuevision/ui/native";
import type { language } from "@rescuevision/i18n";
import { MapGhost } from "../ghosts";
import { report, Status } from "../status";
import { routeBounds } from "./route-bounds";
import FieldMap from "./field-map";

export type Shape = { type: "Point"; coordinates: number[] } | { type: "LineString"; coordinates: number[][] } |
  { type: "Polygon"; coordinates: number[][][] } | { type: "MultiPolygon"; coordinates: number[][][][] };
interface Input { client: Gateway; scope: Scope; incident: string; locale: ReturnType<typeof language>; points: [number, number][] }
type Query = Parameters<typeof Status>[0]["query"] & {
  shifted: boolean; hasNextPage: boolean; restart: () => Promise<void>; fetchNextPage: () => Promise<unknown>;
  isSuccess: boolean; isFetchedAfterMount: boolean; fetchStatus: string;
};
interface Item { label: string; shape: Shape; id: string }

function bounded(items: Item[]) {
  let count = 0;
  for (const { shape } of items) {
    const rings = shape.type === "Point" ? [[shape.coordinates]] : shape.type === "LineString" ?
      [shape.coordinates] : shape.type === "Polygon" ? shape.coordinates : shape.coordinates.flat();
    for (const ring of rings) {
      count += ring.length;
      if (count > 20000 || ring.some(([x = NaN, y = NaN]) => !(Math.abs(x) <= 180 && Math.abs(y) <= 85))) return;
      if ((shape.type === "Polygon" || shape.type === "MultiPolygon") &&
        (ring.length < 4 || ring[0]?.[0] !== ring.at(-1)?.[0] || ring[0]?.[1] !== ring.at(-1)?.[1])) return;
    }
  }
  return items.map(row => row.shape);
}

export type ContextLayer = "zones" | "roads" | "hazards";
interface Group { layer: ContextLayer; rows: Item[]; query: Query }

function group(layer: ContextLayer, query: Query, rows: Item[] = []): Group {
  const current = query.isFetchedAfterMount && query.isSuccess && query.fetchStatus === "idle";
  return { layer, query, rows: current ? rows : [] };
}

const labels = { zones: "zones", roads: "fieldClosedRoads", hazards: "hazards" } as const;

function Surface({ points, locale, groups = [] }: Input & { groups?: Group[] }) {
  const { t } = locale;
  const visible = groups.flatMap(entry => entry.rows);
  const shapes = bounded(visible);
  return <View className="gap-3">
    {!!groups.length && <Text className="font-sans text-sm text-fg-muted">{t("fieldContextPages")}</Text>}
    <RecoveryBoundary locale={locale}>
      <Suspense fallback={<View className="block-96 overflow-hidden rounded-lg border border-border"><Skeleton fill label={t("loading")}><MapGhost /></Skeleton></View>}>
        {shapes ? <FieldMap loading={t("loading")} points={points} shapes={shapes} layers={groups.flatMap(entry => entry.rows.map(() => entry.layer))}
          lang={locale.locale} unavailable={t("mapUnavailable")} /> : <Text className="font-sans text-base text-fg">{t("mapUnavailable")}</Text>}
      </Suspense>
    </RecoveryBoundary>
    {groups.map(({ layer, query, rows }) => {
      const fresh = query.isFetchedAfterMount && query.isSuccess && query.fetchStatus === "idle";
      return <View key={layer} className="gap-3">
        {groups.length > 1 && <Text accessibilityRole="header" className={layer === "roads" ?
          "font-sans text-base font-semibold text-severity-critical" : layer === "hazards" ?
          "font-sans text-base font-semibold text-gold" : "font-sans text-base font-semibold text-accent"}>{t(labels[layer])}</Text>}
        <Status locale={locale} query={query} pending={times(3, index =>
          <View key={index} className="border-bs border-border pbs-3"><Bone size={index % 2 ? "lg" : "xl"} /></View>)} />
        {query.fetchStatus === "paused" && <Text className="font-sans text-base font-medium text-severity-high">{t("stale")}</Text>}
        {fresh && !rows.length && <Text className="py-4 text-center font-sans text-base text-fg-muted">{t("noRecords")}</Text>}
        {rows.map(item => <Text key={item.id} className="border-bs border-border pbs-3 font-sans text-base text-fg">{item.label}</Text>)}
        {query.shifted && <Action icon={ChevronUp} variant="quiet" label={t("firstPage")} onPress={() => { query.restart().catch(report); }} />}
        {query.hasNextPage && <Action icon={ChevronDown} variant="quiet" disabled={!fresh} label={t("more")} onPress={() => { query.fetchNextPage().catch(report); }} />}
      </View>;
    })}
  </View>;
}

function useRoads(props: Input & { bbox: string }) {
  const query = roads(props.client, props.scope, props.incident).useSegments(props.bbox, true);
  const label = (id: number) => props.locale.t("roadId").replace("{id}", String(id));
  return group("roads", query, query.data?.pages.flatMap(page => page.items.map(row => ({
    id: String(row.id), label: label(row.id),
    shape: { type: "LineString" as const, coordinates: row.coordinates },
  }))));
}
function useHazards(props: Input & { bbox: string }) {
  const query = hazards(props.client, props.scope, props.incident).useHazards(props.bbox);
  const { t } = props.locale;
  const rows = query.data?.pages.flatMap(page => page.items.map(row => ({
    id: row.id, label: [t(row.hazard_type), t(row.status), t(row.origin)].join(" · "), shape: row.geom,
  })));
  return group("hazards", query, rows);
}
function useZones(props: Input) {
  const query = zones(props.client, props.scope, props.incident).useZones();
  const rows = query.data?.pages.flatMap(page => page.items.map(row => ({
    id: row.id, label: row.name + " · " + props.locale.t(row.zone_type), shape: row.geom,
  })));
  return group("zones", query, rows);
}

type Bounded = Input & { bbox: string };
function Roads(props: Bounded) {
  const roads = useRoads(props);
  return <Surface {...props} groups={[roads]} />;
}
function Hazards(props: Bounded) {
  const hazards = useHazards(props);
  return <Surface {...props} groups={[hazards]} />;
}
function Zones(props: Input) {
  const zones = useZones(props);
  return <Surface {...props} groups={[zones]} />;
}
function Combined(props: Bounded) {
  const zones = useZones(props);
  const roads = useRoads(props);
  const hazards = useHazards(props);
  return <Surface {...props} groups={[zones, roads, hazards]} />;
}

export function RouteContext(props: Input) {
  const { t } = props.locale;
  const [layer, choose] = useState<ContextLayer | "combined">();
  const box = viewport.safeParse(routeBounds(props.points)?.map(value => value.toFixed(7)).join(","));
  return <View className="gap-3">
    <View className="flex-row flex-wrap gap-2">
      <Action icon={Map} pressed={layer === "zones"} variant="secondary" label={t("zones")} onPress={() => { choose("zones"); }} />
      {box.success && <>
        <Action icon={Route} pressed={layer === "roads"} variant="secondary" label={t("fieldClosedRoads")} onPress={() => { choose("roads"); }} />
        <Action icon={AlertTriangle} pressed={layer === "hazards"} variant="secondary" label={t("hazards")} onPress={() => { choose("hazards"); }} />
        <Action icon={Layers} pressed={layer === "combined"} variant="secondary" label={t("allRouteLayers")} onPress={() => { choose("combined"); }} />
      </>}
      {layer && <Action icon={Minus} variant="secondary" label={t("fieldContextHide")} onPress={() => { choose(undefined); }} />}
    </View>
    {!box.success && <Text className="font-sans text-base text-fg">{t("fieldContextLarge")}</Text>}
    {layer === "zones" ? <Zones {...props} /> : layer === "roads" && box.success ? <Roads {...props} bbox={box.data} /> :
      layer === "hazards" && box.success ? <Hazards {...props} bbox={box.data} /> :
      layer === "combined" && box.success ? <Combined {...props} bbox={box.data} /> : <Surface {...props} />}
  </View>;
}
