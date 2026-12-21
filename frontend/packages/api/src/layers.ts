import { useQuery } from "@tanstack/react-query";
import { z } from "zod";
import type { Gateway } from "./client";
import { collection, layerInfo } from "./generated/imagery.gen";
import type { Scope } from "./pages";
import { viewport } from "./positions";
import { ApiError } from "./problem";
import { checked, uuid } from "./rows";

export const layers = ["buildings", "roads", "hazards", "alerts", "zones", "cases", "tracks"] as const;
const layer = z.enum(layers);
const info = layerInfo.and(z.object({ layers: z.array(z.object({
  layer: layer.or(z.literal("rasters")), count: z.int().nonnegative(), updated_at: z.string().nullable(),
})).max(8).refine(rows => new Set(rows.map(item => item.layer)).size === rows.length), ai_unavailable: z.boolean() }));
const point = z.tuple([z.number().min(-180).max(180), z.number().min(-90).max(90)]);
const line = z.array(point).min(2).max(100000);
const ring = line.min(4).refine(points => points[0]?.[0] === points.at(-1)?.[0] && points[0]?.[1] === points.at(-1)?.[1]);
export const polygon = z.array(ring).min(1);
export const geometry = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("Point"), coordinates: point }),
  z.strictObject({ type: z.literal("MultiPoint"), coordinates: z.array(point) }),
  z.strictObject({ type: z.literal("LineString"), coordinates: line }),
  z.strictObject({ type: z.literal("MultiLineString"), coordinates: z.array(line) }),
  z.strictObject({ type: z.literal("Polygon"), coordinates: polygon }),
  z.strictObject({ type: z.literal("MultiPolygon"), coordinates: z.array(polygon) }),
]);
const safe = z.strictObject({ type: z.literal("FeatureCollection"), features: z.array(z.strictObject({
  type: z.literal("Feature"), id: z.string(), geometry: geometry.nullable(),
  properties: z.strictObject({ category: z.string().nullable() }),
})).max(5000) });

export function mapProducts(client: Gateway, scope: Scope, incident: string) {
  const path = { incident_id: uuid(incident) };
  async function read(name: typeof layers[number], area: string | undefined, signal: AbortSignal) {
    const query = { layer: layer.parse(name), bbox: viewport.optional().parse(area) };
    const { data } = await client.GET("/api/v1/incidents/{incident_id}/exports/geojson", {
      params: { path, query }, signal, cache: "no-store",
    });
    const bytes = new Blob([JSON.stringify(data)], { type: "application/geo+json" });
    if (bytes.size > 5 * 1024 * 1024) throw new ApiError(413, "export_too_large");
    checked(collection, data);
    return { bytes, features: safe.parse(data).features };
  }
  return {
    useLayers: () => useQuery({ queryKey: [{ ...scope, incident }, "map-layers"], retry: false, gcTime: 0,
      queryFn: async ({ signal }) => {
        const { data } = await client.GET("/api/v1/incidents/{incident_id}/layers", { params: { path }, signal });
        return info.parse(checked(layerInfo, data));
      } }),
    async exportLayer(name: typeof layers[number], area: string | undefined, signal: AbortSignal) {
      return (await read(name, area, signal)).bytes;
    },
    useOverlay(names: (typeof layers[number])[], bbox: string) {
      return useQuery({
        queryKey: [{ ...scope, incident }, "overlay", bbox, names], gcTime: 0, retry: false,
        queryFn: async ({ signal }) => {
          const selected = z.array(layer).min(1).max(3).parse(names);
          const area = viewport.parse(bbox);
          const pages = await Promise.all(selected.map(async name => {
            const { features } = await read(name, area, signal);
            return features.map(feature => ({ ...feature, layer: name }));
          }));
          const rows = pages.flat();
          if (rows.length > 5000) throw new ApiError(413, "export_too_large");
          return rows;
        },
      });
    },
  };
}
