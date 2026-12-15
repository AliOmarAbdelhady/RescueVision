import { useQuery } from "@tanstack/react-query";
import { z } from "zod";
import type { Gateway } from "./client";
import { importJob, uploadAccepted, uploadGrant, uploadState } from "./generated/directory.gen";
import type { components } from "./generated/openapi";
import type { Scope } from "./pages";
import { ApiError } from "./problem";
import { checked, uuid } from "./rows";

const geo = "application/geo+json";
const size = z.int().min(1).max(32 * 1024 * 1024);
const key = (value: string) => ({ "Idempotency-Key": uuid(value) });
export function storageOrigin(value: unknown) {
  if (typeof value !== "string" || !URL.canParse(value)) return;
  const url = new URL(value);
  if (url.protocol === "https:" && url.origin === value) return value;
}

// Signed object requests bypass the staff gateway. Never return a signed URL to the screen.
async function put(origin: string, address: string, file: Blob, signal: AbortSignal) {
  if (!storageOrigin(origin) || !URL.canParse(address)) throw new ApiError(0);
  const url = new URL(address);
  const [, bucket, folder, id, ...rest] = url.pathname.split("/");
  if (url.origin !== origin || url.username || url.password || url.hash || !bucket || folder !== "quarantine" ||
    !z.uuid().safeParse(id).success || rest.length || !url.searchParams.get("X-Amz-Signature")) throw new ApiError(0);
  const response = await fetch(url, {
    method: "PUT", headers: { "Content-Type": geo }, body: file, signal,
    credentials: "omit", redirect: "error", referrerPolicy: "no-referrer",
  }).catch(() => { throw new ApiError(0); });
  if (!response.ok) throw new ApiError(response.status);
}

export function imports(client: Gateway, scope: Scope, incident: string) {
  const path = { incident_id: uuid(incident) };
  const at = (id: string) => ({ ...path, intent_id: uuid(id) });
  return {
    async transfer(origin: string, file: Blob, create: string, complete: string, signal: AbortSignal, issued: (id: string) => void, expected?: string) {
      if (!storageOrigin(origin)) throw new ApiError(0);
      const body = { purpose: "BASE_MAP_IMPORT", declared_mime: geo, size_bytes: size.parse(file.size), multipart: false } as const;
      const grant = checked(uploadGrant, (await client.POST("/api/v1/incidents/{incident_id}/import-upload-intents", {
        params: { path, header: key(create) }, body, signal,
      })).data);
      signal.throwIfAborted();
      if (expected && expected !== grant.intent_id) throw new ApiError(0);
      issued(grant.intent_id);
      if (Date.parse(grant.expires_at) <= Date.now()) throw new ApiError(409, "upload_closed");
      const [target] = grant.put_urls;
      if (!target || grant.part_size !== null || grant.put_urls.length !== 1) throw new ApiError(0);
      await put(origin, target, file, signal);
      signal.throwIfAborted();
      const accepted = await client.POST("/api/v1/incidents/{incident_id}/import-upload-intents/{intent_id}/complete", {
        params: { path: at(grant.intent_id), header: key(complete) }, body: {}, signal,
      });
      return checked(uploadAccepted.and(z.object({ intent_id: z.literal(grant.intent_id) })), accepted.data).intent_id;
    },
    useStatus(id: string) {
      return useQuery({
        queryKey: [{ ...scope, incident }, "import-status", id], retry: false, gcTime: 0,
        queryFn: async ({ signal }) => {
          const response = await client.GET("/api/v1/incidents/{incident_id}/import-upload-intents/{intent_id}", {
            params: { path: at(id) }, signal,
          });
          return checked(uploadState.and(z.object({ intent_id: z.literal(id) })), response.data);
        },
        refetchInterval: query => {
          const state = query.state;
          if (state.error || !state.data || !["PENDING", "UPLOADED", "VERIFYING"].includes(state.data.status)) return false;
          return Math.min(30000, 1000 * 2 ** Math.min(state.dataUpdateCount, 5));
        },
      });
    },
    async enqueue(id: string, source: components["schemas"]["ImportInput"]["source"], command: string) {
      const result = await client.POST("/api/v1/incidents/{incident_id}/roads/import", {
        params: { path, header: key(command) }, body: { intent_id: uuid(id), source },
      });
      return checked(importJob, result.data).job_id;
    },
  };
}
export type Imports = ReturnType<typeof imports>;
