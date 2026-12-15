import { z } from "zod";
import type { Gateway } from "./client";
import { routeDetail, routeSummary } from "./generated/directory.gen";
import type { Scope } from "./pages";
import { scoped, uuid } from "./rows";

const metrics = z.object({
  rank: z.int().min(1).max(3), length_m: z.number().nonnegative(), est_travel_s: z.number().nonnegative(),
});
const ids = z.array(z.int().positive()).max(5000);
const pathData = metrics.extend({
  coordinates: z.array(z.tuple([z.number().min(-180).max(180), z.number().min(-90).max(90)])).min(2),
  segment_ids: ids.min(1), unverified: ids,
}).refine(row => {
  const segments = new Set(row.segment_ids);
  return row.unverified.every(id => segments.has(id));
});

export function routes(client: Gateway, scope: Scope, incident: string, mission: string) {
  const path = { incident_id: uuid(incident) };
  const mission_id = uuid(mission);
  const matching = z.object({ mission_id: z.literal(mission_id) });
  const { useRows, useOne } = scoped([{ ...scope, incident }, "routes", mission_id]);
  return {
    useRoutes: () => useRows("all", routeSummary.and(metrics).and(matching), (query, signal) =>
      client.GET("/api/v1/incidents/{incident_id}/routes", { params: { path, query: { ...query, mission_id } }, signal })),
    useDetail: (id: string) => useOne("detail", id, routeDetail.and(pathData).and(matching), (route_id, signal) =>
      client.GET("/api/v1/incidents/{incident_id}/routes/{route_id}", { params: { path: { ...path, route_id } }, signal })),
  };
}
export type Routes = ReturnType<typeof routes>;
