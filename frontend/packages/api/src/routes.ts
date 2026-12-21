import { useQuery } from "@tanstack/react-query";
import { z } from "zod";
import type { Gateway } from "./client";
import { ApiError } from "./problem";
import { useScopeChanges } from "./lifecycle";
import type { components } from "./generated/openapi";
import { routeRequest, routePlan, routeSave, routeDetail, routeSummary } from "./generated/directory.gen";
import type { Scope } from "./pages";
import { checked, scoped, uuid } from "./rows";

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

type Model = components["schemas"];
export type RouteStep = Model["Step"];
export type RouteOption = Model["Option"];
const single = (body: Model["Request"]) =>
  [body.destination, body.destination_case_id, body.destination_facility_id].filter(Boolean).length === 1;
const option = pathData.and(z.object({ reversed_edges: z.array(z.boolean()) }))
  .refine(row => row.reversed_edges.length === row.segment_ids.length);
const planShape = z.object({ options: z.array(option).max(3), blocking_segments: z.array(z.int().positive()) })
  .refine(plan => new Set(plan.options.map(row => row.rank)).size === plan.options.length);

// Directions for one vehicle, before any mission is chosen. Nothing is stored.
export async function directions(client: Gateway, incident: string, request: Model["Request"], signal: AbortSignal) {
  const body = checked(routeRequest, request);
  if (!single(body)) throw new ApiError(422, "invalid_input");
  const { data } = await client.POST("/api/v1/incidents/{incident_id}/routes/plan",
    { params: { path: { incident_id: uuid(incident) } }, body, signal });
  return checked(routePlan.and(planShape), data);
}

export function routes(client: Gateway, scope: Scope, incident: string, mission: string) {
  const path = { incident_id: uuid(incident) };
  const mission_id = uuid(mission);
  const matching = z.object({ mission_id: z.literal(mission_id) });
  const { useRows, useOne } = scoped([{ ...scope, incident }, "routes", mission_id]);
  return {
    useChanges: () => useScopeChanges(scope),
    async plan(request: Model["Request"]) {
      const body = checked(routeRequest.and(matching), request);
      if (!single(body)) {
        throw new ApiError(422, "invalid_input");
      }
      const { data } = await client.POST("/api/v1/incidents/{incident_id}/routes/plan", { params: { path }, body });
      return checked(routePlan.and(planShape), data);
    },
    async save(request: Model["Request"], rank: number, segment_ids: number[]) {
      const body = checked(routeSave.and(matching), { ...request, rank, segment_ids });
      const { data } = await client.POST("/api/v1/incidents/{incident_id}/routes", { params: { path }, body });
      const saved = checked(routeDetail.and(pathData).and(matching), data);
      if (saved.status !== "ACTIVE" || saved.rank !== rank || saved.algorithm !== body.algorithm ||
        saved.segment_ids.length !== segment_ids.length || saved.segment_ids.some((id, index) => id !== segment_ids[index])) {
        throw new ApiError(409, "route_changed");
      }
      return saved;
    },
    useAssigned: () => useQuery({
      queryKey: [{ ...scope, incident }, "routes", mission_id, "assigned"], retry: false, gcTime: 0,
      queryFn: async ({ signal }) => {
        try {
          const { data } = await client.GET("/api/v1/me/missions/{mission_id}/route", { params: { path: { mission_id } }, signal });
          return checked(routeDetail.and(pathData).and(matching), data);
        } catch (error) {
          if (error instanceof ApiError && error.status === 404 && error.code === "route_not_found") return null;
          throw error;
        }
      },
    }),
    useRoutes: () => useRows("all", routeSummary.and(metrics).and(matching), (query, signal) =>
      client.GET("/api/v1/incidents/{incident_id}/routes", { params: { path, query: { ...query, mission_id } }, signal })),
    useDetail: (id: string) => useOne("detail", id, routeDetail.and(pathData).and(matching), (route_id, signal) =>
      client.GET("/api/v1/incidents/{incident_id}/routes/{route_id}", { params: { path: { ...path, route_id } }, signal })),
  };
}
export type Routes = ReturnType<typeof routes>;
