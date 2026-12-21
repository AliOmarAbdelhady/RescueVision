import { useQuery } from "@tanstack/react-query";
import { z } from "zod";
import type { Gateway } from "./client";
import { latestPosition, routeDetail } from "./generated/directory.gen";
import { mapBoard } from "./generated/imagery.gen";
import type { components } from "./generated/openapi";
import { geometry } from "./layers";
import type { Scope } from "./pages";
import type { LatestPosition } from "./positions";
import { ApiError } from "./problem";
import { directions } from "./routes";
import { checked, uuid } from "./rows";

type Model = components["schemas"];
export type BoardProperties = Model["BoardProperties"];
export type BoardGeometry = z.infer<typeof geometry>;
export interface BoardFeature { type: "Feature"; id: string; geometry: BoardGeometry; properties: BoardProperties }

const drawable = z.object({ features: z.array(z.object({ geometry })) });
const units = z.object({ items: z.array(latestPosition).max(100), next_cursor: z.string().nullable() });
const newest = z.object({ items: z.array(z.object({ id: z.uuid() })).max(1) });

// The incident map: one document with every layer this person may see, plus live unit positions.
export function board(client: Gateway, scope: Scope, incident: string) {
  const path = { incident_id: uuid(incident) };
  const base = [{ ...scope, incident }, "board"];
  return {
    // Live incident events invalidate every query under this scope, so the board refreshes itself.
    useBoard: () => useQuery({
      queryKey: [...base, "features"], retry: false,
      queryFn: async ({ signal }) => {
        const { data } = await client.GET("/api/v1/incidents/{incident_id}/map", { params: { path }, signal, cache: "no-store" });
        const body = checked(mapBoard, data);
        checked(drawable, body);
        return body.features as BoardFeature[];
      },
    }),
    useUnits: () => useQuery({
      queryKey: [...base, "units"], retry: false, refetchInterval: 4000,
      queryFn: async ({ signal }) => {
        const { data } = await client.GET("/api/v1/incidents/{incident_id}/positions/latest",
          { params: { path, query: { limit: 100 } }, signal });
        return checked(units, data).items satisfies LatestPosition[];
      },
    }),
    // Any live road, hazard or alert event refreshes this too, so an open plan re-routes itself.
    useDirections: (request?: Model["Request"]) => useQuery({
      queryKey: [...base, "directions", request], retry: false, gcTime: 0, enabled: Boolean(request),
      queryFn: ({ signal }) => {
        if (!request) throw new ApiError(422, "invalid_input");
        return directions(client, incident, request, signal);
      },
    }),
    // A responder reads the route of their own mission; staff read any mission they can see.
    useMissionRoute: (mission: string | undefined, own: boolean) => useQuery({
      queryKey: [...base, "mission-route", mission, own], retry: false, enabled: Boolean(mission),
      queryFn: async ({ signal }) => {
        const mission_id = uuid(mission ?? "");
        if (own) {
          try {
            const { data } = await client.GET("/api/v1/me/missions/{mission_id}/route", { params: { path: { mission_id } }, signal });
            return checked(routeDetail, data);
          } catch (error) {
            if (error instanceof ApiError && error.status === 404) return null;
            throw error;
          }
        }
        const { data: found } = await client.GET("/api/v1/incidents/{incident_id}/routes",
          { params: { path, query: { mission_id, status: "ACTIVE", limit: 1 } }, signal });
        const route_id = checked(newest, found).items[0]?.id;
        if (!route_id) return null;
        const { data } = await client.GET("/api/v1/incidents/{incident_id}/routes/{route_id}", { params: { path: { ...path, route_id } }, signal });
        return checked(routeDetail, data);
      },
    }),
    // The newest whole-area photograph of each phase, when one has been published.
    usePhotographs: () => useQuery({
      queryKey: [...base, "photographs"], retry: false,
      queryFn: async ({ signal }) => {
        const [before, after] = await Promise.all((["PRE_EVENT", "POST_EVENT"] as const).map(async phase => {
          const { data } = await client.GET("/api/v1/incidents/{incident_id}/rasters",
            { params: { path, query: { product_type: "ORTHOMOSAIC", phase, limit: 1 } }, signal, cache: "no-store" });
          return checked(newest, data).items[0]?.id;
        }));
        return { before, after };
      },
    }),
  };
}
export type Board = ReturnType<typeof board>;
