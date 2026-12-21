import { caseReceipt } from "./generated/directory.gen";
import { trackConversion } from "./generated/imagery.gen";
import { destination, signedFile } from "./objects";
import { ApiError } from "./problem";
import { imageDetail } from "./generated/imagery.gen";
import type { components } from "./generated/openapi";
import { useQuery } from "@tanstack/react-query";
import { z } from "zod";
import type { Gateway } from "./client";
import { detection, detectionDetail, detectionReview, track, trackDetail } from "./generated/imagery.gen";
import { useScopeChanges } from "./lifecycle";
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
    useChanges: () => useScopeChanges(scope),
    async review(id: number, input: components["schemas"]["DetectionReview"]) {
      const body = checked(detectionReview, input);
      const { data } = await client.POST("/api/v1/incidents/{incident_id}/detections/{detection_id}/review", {
        params: { path: { ...path, detection_id: identifier.parse(id) } }, body,
      });
      return checked(detectionDetail.and(sighting).and(z.object({
        id: z.literal(id), review_status: z.literal(body.decision),
        bbox_x: z.int().nonnegative(), bbox_y: z.int().nonnegative(), bbox_w: identifier, bbox_h: identifier,
        occlusion_ratio: score.nullable(),
      })), data);
    },
    async convert(id: string, people_count: number, force_create: boolean) {
      const body = checked(trackConversion, { people_count, force_create });
      const { data } = await client.POST("/api/v1/incidents/{incident_id}/tracks/{track_id}/convert-to-case", {
        params: { path: { ...path, track_id: uuid(id) } }, body,
      });
      return checked(caseReceipt, data);
    },
    original: async (origin: string, row: components["schemas"]["DetectionDetail"] | components["schemas"]["BuildingImage"], signal: AbortSignal) => {
      const start = Date.now();
      const { data } = await client.GET("/api/v1/incidents/{incident_id}/images/{image_id}", {
        params: { path: { ...path, image_id: uuid(row.image_id) }, query: { include_download_url: true } },
        signal, cache: "no-store",
      });
      const image = checked(imageDetail.and(z.object({ id: z.literal(row.image_id), width_px: identifier, height_px: identifier })), data);
      if (!image.download_url || ("session_id" in row ? image.session_id !== row.session_id || image.excluded :
        row.bbox_x + row.bbox_w > image.width_px || row.bbox_y + row.bbox_h > image.height_px)) throw new ApiError(0);
      const url = destination(origin, image.download_url);
      const [, bucket, ...key] = url.pathname.split("/");
      if (!bucket || key.join("/") !== `incidents/${incident}/captures/${image.session_id}/raw/${row.image_id}`) throw new ApiError(0);
      const blob = await signedFile(url, start, 500, signal, fetch);
      const mime = z.enum(["image/jpeg", "image/png", "image/tiff"]).parse(blob.type);
      return { blob, mime, width: image.width_px, height: image.height_px };
    },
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
