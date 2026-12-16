import { useQuery } from "@tanstack/react-query";
import { z } from "zod";
import type { Gateway } from "./client";
import { detection, detectionDetail, track, trackDetail } from "./generated/imagery.gen";
import type { Scope } from "./pages";
import { viewport } from "./positions";
import { checked, scoped, uuid } from "./rows";

const point = z.object({ lat: z.number().min(-90).max(90), lon: z.number().min(-180).max(180) });
const score = z.number().min(0).max(1);
const identifier = z.int().positive();
const sighting = detection.and(z.object({ id: identifier, location: point, confidence: score, location_error_m: z.number().nonnegative() }));
const trail = track.and(z.object({ last_position: point, last_position_error_m: z.number().nonnegative().nullable(),
  detection_count: z.int().nonnegative(), age_seconds: z.int().nonnegative(), max_confidence: score.nullable() }));
const detail = trail.and(trackDetail).and(z.object({ detection_ids: z.array(identifier).max(200), path: z.array(point).max(200),
  nearby_request_ids: z.array(z.uuid()).max(10) }).refine(row => row.path.length === row.detection_ids.length));

export function evidence(client: Gateway, scope: Scope, incident: string) {
  const base = [{ ...scope, incident }, "evidence"];
  const path = { incident_id: uuid(incident) };
  return {
    useDetections(area?: string) {
      const bbox = viewport.optional().parse(area);
      return scoped([...base, bbox], 0).useRows("detections", sighting, (query, signal) =>
        client.GET("/api/v1/incidents/{incident_id}/detections", { params: { path, query: { ...query, bbox } }, signal }));
    },
    useDetection(id: number) {
      return useQuery({ queryKey: [...base, "detection", id], retry: false, gcTime: 0, queryFn: async ({ signal }) => {
        const { data } = await client.GET("/api/v1/incidents/{incident_id}/detections/{detection_id}", {
          params: { path: { ...path, detection_id: identifier.parse(id) } }, signal,
        });
        return checked(detectionDetail.and(sighting).and(z.object({ id: z.literal(id), bbox_x: z.int().nonnegative(),
          bbox_y: z.int().nonnegative(), bbox_w: identifier, bbox_h: identifier, occlusion_ratio: score.nullable() })), data);
      } });
    },
    useTracks(area?: string) {
      const bbox = viewport.optional().parse(area);
      return scoped([...base, bbox], 0).useRows("tracks", trail, (query, signal) =>
        client.GET("/api/v1/incidents/{incident_id}/tracks", { params: { path, query: { ...query, bbox } }, signal }));
    },
    useTrack: (id: string) => scoped(base, 0).useOne("track", id, detail, (track_id, signal) =>
      client.GET("/api/v1/incidents/{incident_id}/tracks/{track_id}", { params: { path: { ...path, track_id } }, signal })),
  };
}
export type Evidence = ReturnType<typeof evidence>;
