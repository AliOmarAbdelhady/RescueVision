import { viewport } from "./positions";
import { z } from "zod";
import type { Gateway } from "./client";
import type { components } from "./generated/openapi";
import { useScopeChanges } from "./lifecycle";
import { assetEdit, assetInput, powerInput, hazardReport, hazardChange, hazardReceipt, asset, hazard, hazardDetail } from "./generated/directory.gen";
import type { Scope } from "./pages";
import { checked, scoped, uuid } from "./rows";

// OpenAPI's coordinate tuples carry ge/le extensions. Enforce WGS 84 bounds explicitly.
const point = z.tuple([z.number().min(-180).max(180), z.number().min(-90).max(90)]);
const polygon = z.array(z.array(point).min(4)).min(1);
const shape = z.object({ geom: z.discriminatedUnion("type", [
  z.object({ type: z.literal("Point"), coordinates: point }),
  z.object({ type: z.literal("LineString"), coordinates: z.array(point).min(2) }),
  z.object({ type: z.literal("Polygon"), coordinates: polygon }),
  z.object({ type: z.literal("MultiPolygon"), coordinates: z.array(polygon).min(1) }),
]) });

export function hazards(client: Gateway, scope: Scope, incident: string) {
  const path = { incident_id: uuid(incident) };
  const base = [{ ...scope, incident }, "hazards"];
  const { useOne } = scoped(base);
  return {
    useChanges: () => useScopeChanges(scope),
    async report(body: components["schemas"]["Report"], key: string) {
      const result = await client.POST("/api/v1/incidents/{incident_id}/hazards", {
        params: { path, header: { "Idempotency-Key": uuid(key) } }, body: checked(hazardReport.and(shape), body),
      });
      return checked(hazardReceipt, result.data);
    },
    async change(id: string, body: components["schemas"]["Change"]) {
      const result = await client.POST("/api/v1/incidents/{incident_id}/hazards/{hazard_id}/status", {
        params: { path: { ...path, hazard_id: uuid(id) } }, body: checked(hazardChange, body),
      });
      return checked(hazardReceipt.and(z.object({ hazard_id: z.literal(id) })), result.data);
    },
    useHazards(bbox?: string) {
      const { useRows } = scoped(bbox ? [...base, bbox] : base, scope.channel === "mobile" ? 0 : undefined, scope.channel === "mobile");
      return useRows("reports", hazard.and(shape), (query, signal) => client.GET("/api/v1/incidents/{incident_id}/hazards",
        { params: { path, query: { ...query, bbox: viewport.optional().parse(bbox) } }, signal }));
    },
    useDetail(id: string) {
      return useOne("detail", id, hazardDetail.and(shape), (hazard_id, signal) =>
        client.GET("/api/v1/incidents/{incident_id}/hazards/{hazard_id}", { params: { path: { ...path, hazard_id } }, signal }));
    },
    async create(body: components["schemas"]["AssetCreate"]) {
      const result = await client.POST("/api/v1/incidents/{incident_id}/infrastructure-assets", {
        params: { path }, body: checked(assetInput.and(shape), body),
      });
      return checked(asset.and(shape), result.data);
    },
    async edit(id: string, body: components["schemas"]["rescuevision_api__hazards__schemas__Edit"]) {
      const result = await client.PATCH("/api/v1/incidents/{incident_id}/infrastructure-assets/{asset_id}", {
        params: { path: { ...path, asset_id: uuid(id) } }, body: checked(assetEdit, body),
      });
      return checked(asset.and(shape).and(z.object({ id: z.literal(id) })), result.data);
    },
    async power(id: string, body: components["schemas"]["SetPower"]) {
      const result = await client.POST("/api/v1/incidents/{incident_id}/infrastructure-assets/{asset_id}/power-state", {
        params: { path: { ...path, asset_id: uuid(id) } }, body: checked(powerInput, body),
      });
      return checked(asset.and(shape).and(z.object({ id: z.literal(id), power_state: z.literal(body.power_state) })), result.data);
    },
    useAssets(bbox?: string) {
      const { useRows } = scoped(bbox ? [...base, bbox] : base);
      return useRows("assets", asset.and(shape), (query, signal) => client.GET("/api/v1/incidents/{incident_id}/infrastructure-assets",
        { params: { path, query: { ...query, bbox: viewport.optional().parse(bbox) } }, signal }));
    },
  };
}
export type Hazards = ReturnType<typeof hazards>;
