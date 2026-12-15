import type { Zones } from "@rescuevision/api";

type Zone = Awaited<ReturnType<Zones["create"]>>;
type Geometry = Zone["geom"];
export interface Collection {
  type: "FeatureCollection";
  features: { type: "Feature"; geometry: Geometry; properties: { id: string; zone_type: string } }[];
}

// The zone list as GeoJSON for the map. Only IDs and types go to the map; names stay in the list.
export function collection(zones: readonly Zone[]): Collection {
  return { type: "FeatureCollection", features: zones.map(zone =>
    ({ type: "Feature", geometry: zone.geom, properties: { id: zone.id, zone_type: zone.zone_type } })) };
}
