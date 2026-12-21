import type { ExpressionSpecification, LayerSpecification } from "maplibre-gl";
import type { BoardFeature } from "@rescuevision/api/src/board";

// Map style exception (FRONTEND.md): colours are read from the theme tokens at run time; the widths,
// radii and opacity below are MapLibre style values, not interface sizes.
export const sources = { board: "live-board", plan: "live-plan", ground: "live-ground" } as const;
export const touchable = ["live-damage", "live-heights", "live-road", "live-hazard", "live-alert", "live-zone", "live-asset", "live-route"];
type Token = (name: string) => string;
type Layer = Exclude<LayerSpecification, { type: "background" }>;

const layer = (...names: string[]): ExpressionSpecification => ["in", ["get", "layer"], ["literal", names]];
const kind = (type: string): ExpressionSpecification => ["==", ["geometry-type"], type];
const width = (near: number): ExpressionSpecification => ["interpolate", ["exponential", 1.6], ["zoom"], 12, 2, 18, near];

export function overlays(token: Token, raised: boolean): Layer[] {
  const critical = token("severity-critical"), high = token("severity-high"), moderate = token("severity-moderate");
  const info = token("severity-info"), ok = token("status-ok"), muted = token("fg-muted"), accent = token("accent"), surface = token("surface");
  const damage: ExpressionSpecification = ["match", ["get", "category"], "NO_DAMAGE", ok, "MINOR", moderate, "MAJOR", high, "DESTROYED", critical, muted];
  const road: ExpressionSpecification = ["match", ["get", "category"], "FLOODED", info, ["BLOCKED", "HAZARD_CLOSED"], critical, high];
  const zone: ExpressionSpecification = ["match", ["get", "category"], "NO_ENTRY", critical, ["SAFE_ZONE", "EVACUATION_POINT"], ok, accent];
  const hazard: ExpressionSpecification = ["match", ["get", "category"], "FLOOD_WATER", info, "FIRE", critical, high];
  const source = sources.board, plan = sources.plan;
  const round = { "line-cap": "round", "line-join": "round" } as const;
  return [
    { id: "live-area", type: "line", source, filter: layer("area"), paint: { "line-color": accent, "line-width": 2, "line-dasharray": [3, 2] } },
    { id: "live-zone", type: "fill", source, filter: ["all", layer("zone"), kind("Polygon")], paint: { "fill-color": zone, "fill-opacity": 0.1 } },
    { id: "live-zone-edge", type: "line", source, filter: ["all", layer("zone"), kind("Polygon")], paint: { "line-color": zone, "line-width": 2, "line-dasharray": [2, 1] } },
    { id: "live-damage", type: "fill", source, filter: layer("building"), layout: { visibility: raised ? "none" : "visible" },
      paint: { "fill-color": damage, "fill-opacity": 0.72, "fill-outline-color": surface } },
    { id: "live-hazard", type: "fill", source, filter: ["all", layer("hazard"), kind("Polygon")], paint: { "fill-color": hazard, "fill-opacity": 0.36 } },
    { id: "live-hazard-edge", type: "line", source, filter: layer("hazard"), paint: { "line-color": hazard, "line-width": 2 } },
    { id: "live-alert", type: "fill", source, filter: layer("alert"), paint: { "fill-color": critical, "fill-opacity": 0.22 } },
    { id: "live-alert-edge", type: "line", source, filter: layer("alert"), paint: { "line-color": critical, "line-width": 3 } },
    { id: "live-asset", type: "line", source, filter: ["all", layer("asset"), kind("LineString")],
      paint: { "line-color": moderate, "line-width": 3, "line-dasharray": [1, 1.5] } },
    { id: "live-road-edge", type: "line", source, filter: layer("road"), layout: round, paint: { "line-color": surface, "line-width": width(16) } },
    { id: "live-road", type: "line", source, filter: layer("road"), layout: round, paint: { "line-color": road, "line-width": width(10) } },
    { id: "live-route-edge", type: "line", source, filter: layer("route"), layout: round, paint: { "line-color": surface, "line-width": width(16) } },
    { id: "live-route", type: "line", source, filter: layer("route"), layout: round, paint: { "line-color": token("gold"), "line-width": width(9) } },
    { id: "live-heights", type: "fill-extrusion", source, filter: layer("building"), layout: { visibility: raised ? "visible" : "none" },
      paint: { "fill-extrusion-color": damage, "fill-extrusion-height": ["coalesce", ["get", "height_m"], 9], "fill-extrusion-opacity": 0.85 } },
    { id: "live-other-edge", type: "line", source: plan, filter: ["!", ["get", "chosen"]], layout: round, paint: { "line-color": surface, "line-width": width(18) } },
    { id: "live-other", type: "line", source: plan, filter: ["!", ["get", "chosen"]], layout: round, paint: { "line-color": muted, "line-width": width(11) } },
    { id: "live-plan-edge", type: "line", source: plan, filter: ["get", "chosen"], layout: round, paint: { "line-color": surface, "line-width": width(24) } },
    { id: "live-plan", type: "line", source: plan, filter: ["get", "chosen"], layout: round, paint: { "line-color": accent, "line-width": width(15) } },
  ];
}

// Plain street buildings raised beside the assessed ones, so 3D reads as a city and not as islands.
export function streetHeights(token: Token): Layer {
  return { id: "street-heights", type: "fill-extrusion", source: "basemap", "source-layer": "buildings", minzoom: 14, layout: { visibility: "none" },
    paint: { "fill-extrusion-color": token("border"), "fill-extrusion-height": ["coalesce", ["get", "height"], 8], "fill-extrusion-opacity": 0.55 } };
}

export function boardData(features: readonly BoardFeature[], visible: readonly string[]) {
  return { type: "FeatureCollection" as const, features: features.filter(row => row.properties.layer === "area" || visible.includes(row.properties.layer))
    .map(row => ({ type: "Feature" as const, geometry: row.geometry, properties: { ...row.properties, id: row.id } })) };
}
export function planData(options: readonly { rank: number; coordinates: number[][] }[], chosen: number | undefined) {
  return { type: "FeatureCollection" as const, features: options.map(row => ({ type: "Feature" as const,
    geometry: { type: "LineString" as const, coordinates: row.coordinates }, properties: { rank: row.rank, chosen: row.rank === chosen } })) };
}
