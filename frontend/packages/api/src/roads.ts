import { useQuery } from "@tanstack/react-query";
import { z } from "zod";
import type { Gateway } from "./client";
import { useScopeChanges } from "./lifecycle";
import { observationInput, roadReported, roadDetail, roadObservation, roadSegment } from "./generated/directory.gen";
import type { components } from "./generated/openapi";
import type { Scope } from "./pages";
import { viewport } from "./positions";
import { checked, scoped, uuid } from "./rows";

type Model = components["schemas"];
export type Segment = Omit<Model["Segment"], "coordinates"> & { coordinates: number[][] };
type Observation = Model["Observation"];
// The wire accepts int64. Never round a segment identifier into another resource.
const positive = z.int().positive();
const valid = z.object({
  id: positive, length_m: z.number().nonnegative(),
  coordinates: z.array(z.tuple([z.number().min(-180).max(180), z.number().min(-90).max(90)])).min(2),
});

export function roads(client: Gateway, scope: Scope, incident: string) {
  const path = { incident_id: uuid(incident) };
  const base = [{ ...scope, incident }, "roads"];
  return {
    useChanges: () => useScopeChanges(scope),
    async observe(id: number, body: Model["ObservationInput"], key: string) {
      const input = checked(observationInput, body);
      if (input.condition === "FLOODED" && (input.water_depth_cm === null || input.water_depth_cm === undefined)) throw new RangeError("water_depth_cm");
      const { data } = await client.POST("/api/v1/incidents/{incident_id}/roads/{segment_id}/observations", {
        params: { path: { ...path, segment_id: positive.parse(id) }, header: { "Idempotency-Key": uuid(key) } }, body: input,
      });
      return checked(roadReported.and(z.object({ observation_id: positive })), data);
    },
    useSegments(bbox: string, closed: boolean) {
      const { useRows } = scoped([...base, bbox, closed], scope.channel === "mobile" ? 0 : undefined, scope.channel === "mobile");
      return useRows<Segment>("segments", roadSegment.and(valid), (query, signal) =>
        client.GET("/api/v1/incidents/{incident_id}/roads",
          { params: { path, query: { ...query, bbox: viewport.parse(bbox), closed_only: closed } }, signal }));
    },
    useDetail(id: number) {
      return useQuery({
        queryKey: [...base, id, "detail"], retry: false,
        queryFn: async ({ signal }) => {
          const { data } = await client.GET("/api/v1/incidents/{incident_id}/roads/{segment_id}",
            { params: { path: { ...path, segment_id: positive.parse(id) } }, signal });
          return checked(roadDetail.and(valid.extend({ id: z.literal(id) })), data);
        },
      });
    },
    useHistory(id: number) {
      const { useRows } = scoped([...base, id]);
      return useRows<Observation>("history", roadObservation.and(z.object({ id: positive })), (query, signal) =>
        client.GET("/api/v1/incidents/{incident_id}/roads/{segment_id}/observations",
          { params: { path: { ...path, segment_id: positive.parse(id) }, query }, signal }));
    },
  };
}
export type Roads = ReturnType<typeof roads>;
