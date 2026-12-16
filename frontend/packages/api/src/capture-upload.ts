import { useQuery } from "@tanstack/react-query";
import { z } from "zod";
import type { Gateway } from "./client";
import { uploadState } from "./generated/directory.gen";
import { transfer } from "./multipart";
import type { Scope } from "./pages";
import { checked, uuid } from "./rows";

const frame = z.int().min(0).max(2147483647);
const spec = z.object({
  spectral_band: z.enum(["RGB", "THERMAL"]), multipart: z.boolean(),
  media_kind: z.enum(["PHOTO", "VIDEO_FRAME"]), frame_index: frame.optional(),
}).strict().refine(body => (body.media_kind === "VIDEO_FRAME") === (body.frame_index !== undefined));
export type CaptureSpec = z.infer<typeof spec>;
export function captureUpload(client: Gateway, scope: Scope, incident: string, session: string) {
  const path = { incident_id: uuid(incident), session_id: uuid(session) };
  const at = (id: string) => ({ ...path, intent_id: uuid(id) });
  const base = "/api/v1/incidents/{incident_id}/capture-sessions/{session_id}/upload-intents";
  return {
    prepare(origin: string, file: Blob, options: CaptureSpec, random: () => string = () => crypto.randomUUID()) {
      const body = { ...spec.parse(options), size_bytes: z.int().min(1).max(500 * 1024 * 1024).parse(file.size),
        declared_mime: z.enum(["image/jpeg", "image/tiff", "image/png"]).parse(file.type) };
      const creation = uuid(random());
      const completion = uuid(random());
      if (creation === completion) throw new Error("Duplicate upload keys");
      return transfer({ file, origin, mime: body.declared_mime, multipart: body.multipart,
        create: async signal => (await client.POST(base, { signal, params: { path, header: { "Idempotency-Key": creation } }, body })).data,
        finish: async (id, payload, signal) => (await client.POST(`${base}/{intent_id}/complete`, {
          signal, params: { path: at(id), header: { "Idempotency-Key": completion } }, body: payload })).data,
      });
    },
    useStatus(id: string) {
      return useQuery({ queryKey: [{ ...scope, incident }, "capture-upload", session, id], gcTime: 0, retry: false,
        queryFn: async ({ signal }) => {
          const { data } = await client.GET(`${base}/{intent_id}`, { signal, params: { path: at(id) } });
          return checked(uploadState.and(z.object({ intent_id: z.literal(id) })), data);
        },
        refetchInterval: query => {
          const state = query.state.data?.status;
          if (query.state.error || !state || !["UPLOADED", "VERIFYING", "PENDING"].includes(state)) return false;
          return Math.min(30000, 1000 * 2 ** Math.min(5, query.state.dataUpdateCount));
        },
      });
    },
  };
}
