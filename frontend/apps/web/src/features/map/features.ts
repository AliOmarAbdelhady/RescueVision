import type { Segment, Zones } from "@rescuevision/api";

type Zone = Awaited<ReturnType<Zones["create"]>>;
type Geometry = Zone["geom"] | { type: "LineString"; coordinates: number[][] };
export interface Collection {
  type: "FeatureCollection";
  features: { type: "Feature"; geometry: Geometry; properties: { id: string; zone_type?: string; closed?: boolean; route?: boolean } }[];
}

// The zone list as GeoJSON for the map. Only IDs and types go to the map; names stay in the list.
export function collection(zones: readonly Zone[]): Collection | undefined {
  if (zones.length > 5000) return;
  let count = 0;
  for (const { geom } of zones) {
    const rings = geom.type === "Point" ? [[geom.coordinates]] : geom.coordinates;
    for (const ring of rings) {
      count += ring.length;
      if (ring.length > 10000 || count > 100000) return;
      for (const [lon = NaN, lat = NaN] of ring) {
        if (!(lon >= -180 && lon <= 180 && lat >= -90 && lat <= 90)) return;
      }
    }
  }
  return { type: "FeatureCollection", features: zones.map(zone =>
    ({ type: "Feature", geometry: zone.geom, properties: { id: zone.id, zone_type: zone.zone_type } })) };
}

// Match the service's closed_only predicate. No inference from road condition.
export function roadLines(rows: readonly Segment[]): Collection | undefined {
  if (rows.length > 5000) return;
  let points = 0;
  for (const row of rows) {
    points += row.coordinates.length;
    if (row.coordinates.length > 10000 || points > 100000) return;
  }
  return { type: "FeatureCollection", features: rows.map(row => ({
    type: "Feature", geometry: { type: "LineString", coordinates: row.coordinates },
    properties: { id: String(row.id), closed: row.cost < 0 && row.reverse_cost < 0 },
  })) };
}

export function routeLine(id: string, coordinates: number[][]): Collection | undefined {
  if (coordinates.length < 2 || coordinates.length > 10000) return;
  return { type: "FeatureCollection", features: [{
    type: "Feature", geometry: { type: "LineString", coordinates }, properties: { id, route: true },
  }] };
}
