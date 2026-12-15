import type { Zones } from "@rescuevision/api";

type Zone = Awaited<ReturnType<Zones["create"]>>;
type Geometry = Zone["geom"];
export interface Collection {
  type: "FeatureCollection";
  features: { type: "Feature"; geometry: Geometry; properties: { id: string; zone_type: string } }[];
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
