import type { Collection } from "./features";

export const keys = ["incidentArea", "roads", "buildings", "hazards", "zones"] as const;
export type Layer = typeof keys[number];
export type Layers = Partial<Record<Layer, Collection>>;
export interface Place { id: string; key: string; layer: Layer; label: string }

// Keep names and review metadata out of the WebGL worker. A multipolygon has
// one accessible row even when it contributes several rendered polygons.
export function inspect(layers: Layers, hidden: Layer[], label: (layer: Layer, id: string) => string) {
  const data: Collection = { type: "FeatureCollection", features: [] };
  const rows = new Map<string, Place>();
  let points = 0;
  let features = 0;
  for (const layer of keys) {
    if (hidden.includes(layer)) continue;
    for (const feature of layers[layer]?.features ?? []) {
      const { geometry, properties } = feature;
      const { id } = properties;
      const key = layer + ":" + id;
      if (!rows.has(key)) rows.set(key, { key, layer, id, label: label(layer, id) });
      points += geometry.type === "Point" ? 1 : geometry.type === "LineString" ? geometry.coordinates.length :
        geometry.coordinates.reduce((sum, ring) => sum + ring.length, 0);
      features += 1;
      if (points <= 100000 && features <= 5000) {
        data.features.push({ ...feature, properties: { ...properties, layer, id: key } });
      }
    }
  }
  const exceeded = points > 100000 || features > 5000;
  return { data: exceeded ? undefined : data, rows: [...rows.values()] };
}
