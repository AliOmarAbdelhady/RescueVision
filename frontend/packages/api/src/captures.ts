import { useQuery } from "@tanstack/react-query";
import { similarMatch } from "./generated/imagery.gen";
import { useIncident } from "./pages";
import { z } from "zod";
import type { Gateway } from "./client";
import type { components } from "./generated/openapi";
import { captureImage, captureSession, captureSummary, imageDetail, imageLocation } from "./generated/imagery.gen";
import { checked, scoped, uuid } from "./rows";
import { useScopeChanges } from "./lifecycle";
import type { Scope } from "./pages";

const counts = z.int().nonnegative();
export function captures(client: Gateway, scope: Scope, incident: string) {
  const path = { incident_id: uuid(incident) };
  const base = [{ ...scope, incident }, "captures"];
  const { useRows, useOne } = scoped(base, 0);
  const bound = z.object({ incident_id: z.literal(incident) });
  const session = captureSession.and(bound);
  const summary = captureSummary.and(bound).and(z.object({ missing_gps: counts, excluded: counts,
    own_duplicates: counts, valid: counts, raster_count: counts }));
  const image = (id: string) => z.object({ session_id: z.literal(uuid(id)), width_px: z.int().positive(),
    height_px: z.int().positive(), camera_position: z.object({ lat: z.number().min(-90).max(90),
      lon: z.number().min(-180).max(180) }).nullable() });
  return {
    useReference: (id: string) => useIncident(client, scope, id),
    useSimilar: (imageId: string, building = false) => useQuery({
      queryKey: [...base, "similar", building, imageId], gcTime: 0, retry: false, refetchOnWindowFocus: false, refetchOnReconnect: false,
      queryFn: async ({ signal }) => {
        const { data } = await client.POST("/api/v1/incidents/{incident_id}/similar-incidents", {
          params: { path }, body: building ? { building_id: uuid(imageId), limit: 5 } : { image_id: uuid(imageId), limit: 5 }, signal,
        });
        return checked(z.array(similarMatch.and(z.object({ incident_id: z.uuid().refine(id => id !== incident),
          similarity: z.number().min(-1).max(1) }))).max(5)
          .refine(rows => new Set(rows.map(row => row.incident_id)).size === rows.length), data);
      },
    }),
    useChanges: () => useScopeChanges(scope),
    useSessions: () => useRows("sessions", session, (query, signal) =>
      client.GET("/api/v1/incidents/{incident_id}/capture-sessions", { params: { path, query }, signal })),
    async create(body: components["schemas"]["CaptureIn"]) {
      const { data } = await client.POST("/api/v1/incidents/{incident_id}/capture-sessions", { params: { path }, body });
      return checked(session, data);
    },
    useSummary: (id: string) => useOne("summary", id, summary, (session_id, signal) =>
      client.GET("/api/v1/incidents/{incident_id}/capture-sessions/{session_id}", { params: { path: { ...path, session_id } }, signal })),
    useImages: (id: string, missing: boolean) => scoped([...base, id, missing], 0).useRows("images", captureImage.and(image(id)),
      (query, signal) => client.GET("/api/v1/incidents/{incident_id}/capture-sessions/{session_id}/images", {
        params: { path: { ...path, session_id: uuid(id) }, query: { ...query, include_excluded: true,
          ...(missing && { needs_geolocation: true }) } }, signal })),
    useImage: (sessionId: string, id: string) => useOne("image-" + sessionId, id,
      imageDetail.and(image(sessionId)).and(z.object({ download_url: z.null().optional() })), (image_id, signal) =>
        client.GET("/api/v1/incidents/{incident_id}/images/{image_id}", { params: { path: { ...path, image_id },
          query: { include_download_url: false } }, signal })),
    async setLocation(sessionId: string, id: string, input: components["schemas"]["Correction"]) {
      const body = checked(imageLocation.and(z.object({
        camera_position: z.object({ lat: z.number().min(-90).max(90), lon: z.number().min(-180).max(180),
          altitude: z.number().min(-1000).max(100000) }),
        gps_accuracy_m: z.number().min(0).max(10000),
        altitude_agl_m: z.number().min(0).max(99999).nullable().optional(),
      })), input);
      const { data } = await client.PATCH("/api/v1/incidents/{incident_id}/images/{image_id}/location", {
        params: { path: { ...path, image_id: uuid(id) } }, body,
      });
      return checked(captureImage.and(image(sessionId)).and(z.object({ id: z.literal(id) })), data);
    },
    async exclude(sessionId: string, id: string) {
      const { data } = await client.DELETE("/api/v1/incidents/{incident_id}/images/{image_id}", {
        params: { path: { ...path, image_id: uuid(id) } },
      });
      return checked(captureImage.and(image(sessionId)).and(z.object({ id: z.literal(id), excluded: z.literal(true) })), data);
    },
  };
}
export type Captures = ReturnType<typeof captures>;
