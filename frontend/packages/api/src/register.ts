import { z } from "zod";
import type { Gateway } from "./client";
import { jobAccepted } from "./generated/directory.gen";
import type { components } from "./generated/openapi";
import { imports } from "./imports";
import { digest } from "./models";
import { transfer } from "./multipart";
import type { Scope } from "./pages";
import { checked, uuid } from "./rows";

export type Registration = components["schemas"]["ProductIn"];
export function rasterUpload(client: Gateway, scope: Scope, incident: string, session: string) {
  const path = { incident_id: uuid(incident) };
  const base = "/api/v1/incidents/{incident_id}/import-upload-intents";
  const api = imports(client, scope, incident);
  return {
    useStatus: (id: string) => api.useStatus(id), jobs: api.jobs,
    prepare(origin: string, file: Blob, sha: string, multipart: boolean) {
      const body = { purpose: "RASTER_PRODUCT" as const, client_sha256: digest.parse(sha), multipart,
        declared_mime: z.enum(["image/tiff", "application/zip"]).parse(file.type),
        size_bytes: z.int().min(1).max(2048 * 1024 * 1024).parse(file.size) };
      const creation = crypto.randomUUID();
      const completion = crypto.randomUUID();
      return transfer({ file, origin, mime: body.declared_mime, multipart,
        create: async signal => (await client.POST(base, { signal, params: { path, header: { "Idempotency-Key": creation } }, body })).data,
        finish: async (id, payload, signal) => (await client.POST(`${base}/{intent_id}/complete`, {
          signal, params: { path: { ...path, intent_id: uuid(id) }, header: { "Idempotency-Key": completion } }, body: payload })).data,
      });
    },
    async register(body: Registration, key: string) {
      const { data } = await client.POST("/api/v1/incidents/{incident_id}/capture-sessions/{session_id}/rasters/register", {
        params: { path: { ...path, session_id: uuid(session) }, header: { "Idempotency-Key": uuid(key) } }, body,
      });
      return checked(jobAccepted, data).job_id;
    },
  };
}
