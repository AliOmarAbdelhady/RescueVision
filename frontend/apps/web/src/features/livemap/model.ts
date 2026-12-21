import type { LatestPosition } from "@rescuevision/api";
import type { BoardFeature, BoardGeometry } from "@rescuevision/api/src/board";
import type { language } from "@rescuevision/i18n";
import { fill } from "../common";

export type Locale = ReturnType<typeof language>;
type T = Locale["t"];
export type LayerName = Exclude<BoardFeature["properties"]["layer"], "area"> | "unit";
export type Point = [number, number];
export interface Place { id: string; layer: LayerName | "point"; at: Point; title: string; detail: string[]; mission?: string; unit?: LatestPosition }

export const layers = ["case", "sos", "unit", "mission", "route", "facility", "hazard", "alert", "asset", "road", "building", "zone"] as const;
export const layerNames = {
  case: "cases", sos: "sosAlerts", unit: "mapUnits", mission: "missions", route: "routeLayer", facility: "facilities",
  hazard: "hazards", alert: "alertActive", asset: "mapUtilities", road: "mapClosures", building: "mapDamage", zone: "zones",
} as const satisfies Record<LayerName, Parameters<T>[0]>;

// What each service needs first. Everything else is one tap away, so nothing is hidden for good.
const quiet: Partial<Record<string, readonly LayerName[]>> = {
  ems: ["asset", "building", "zone"],
  fire: ["zone"],
  police: ["asset", "building", "case"],
  government: ["asset", "route"],
};
export function shown(agency: string | undefined) {
  const hidden = quiet[agency ?? ""] ?? [];
  return layers.filter(name => !hidden.includes(name));
}

function points(geometry: BoardGeometry): Point[] {
  switch (geometry.type) {
    case "Point": return [geometry.coordinates];
    case "MultiPoint": case "LineString": return geometry.coordinates;
    case "MultiLineString": case "Polygon": return geometry.coordinates.flat();
    case "MultiPolygon": return geometry.coordinates.flat(2);
  }
}
export function extent(list: readonly (readonly number[])[]): [number, number, number, number] | undefined {
  if (!list.length) return;
  const lon = list.map(point => point[0] ?? NaN), lat = list.map(point => point[1] ?? NaN);
  return [Math.min(...lon), Math.min(...lat), Math.max(...lon), Math.max(...lat)];
}
export function frame(features: readonly BoardFeature[]) {
  const area = features.filter(row => row.properties.layer === "area");
  return extent((area.length ? area : features).flatMap(row => points(row.geometry)));
}
// Where a marker for the feature stands. A line is marked on itself, a shape at its middle.
export function anchor(geometry: BoardGeometry): Point {
  const list = points(geometry);
  if (geometry.type === "LineString") return list[Math.floor(list.length / 2)] ?? [0, 0];
  const [west, south, east, north] = extent(list) ?? [0, 0, 0, 0];
  return [(west + east) / 2, (south + north) / 2];
}

const known = (t: T, code: string | null | undefined) => {
  if (!code) return [];
  // Codes come from the contract's fixed lists, and each has a catalogue entry under its own name.
  const text = t(code as Parameters<T>[0]) as string | undefined;
  return [text ?? code];
};
export function describePlace({ locale, t }: Locale, { id, geometry, properties: row }: BoardFeature): Place {
  const number = (value: number) => value.toLocaleString(locale);
  const layer = row.layer === "area" ? "zone" : row.layer;
  const kind = row.layer === "alert" ? [] : known(t, row.category);
  const detail = [
    ...(row.name || row.layer === "building" ? kind : []), ...known(t, row.status),
    ...(row.severity ? [t("severity") + " " + number(row.severity)] : []),
    ...(row.people ? [fill(t("mapPeople"), { count: number(row.people) })] : []),
    ...(typeof row.available === "number" && row.capacity ? [fill(t("mapBeds"), { free: number(row.available), total: number(row.capacity) })] : []),
    ...(row.depth_cm ? [fill(t("mapDepth"), { depth: number(row.depth_cm) })] : []),
    ...(row.agency ? known(t, row.agency) : []),
  ];
  return { id, layer, at: anchor(geometry), title: row.name ?? (row.layer === "building" ? t("mapBuilding") : kind[0] ?? t("incidentArea")),
    detail, mission: row.layer === "mission" ? id : row.mission_id ?? undefined };
}
export function describeUnit({ t }: Locale, row: LatestPosition): Place {
  return { id: row.user_id, layer: "unit", at: [row.geom.lon, row.geom.lat], unit: row, mission: row.mission_id ?? undefined,
    title: row.call_sign ?? row.team_name ?? t("mapUnit"),
    detail: [...known(t, row.agency_type), ...(row.team_name && row.call_sign ? [row.team_name] : []), ...(row.full_name ? [row.full_name] : []),
      ...(row.is_stale ? [t("positionOld")] : [])] };
}

export function find(places: readonly Place[], text: string) {
  const words = text.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  return places.filter(place => {
    const label = [place.title, ...place.detail].join(" ").toLocaleLowerCase();
    return words.every(word => label.includes(word));
  }).slice(0, 7);
}

export function pinPriority(layer: Place["layer"], selected: boolean) {
  if (selected) return 3;
  if (layer === "sos" || layer === "alert") return 2;
  return layer === "unit" ? 1 : 0;
}

export function stillMap() {
  return document.documentElement.dataset.motion === "off" || window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}
