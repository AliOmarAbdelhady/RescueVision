import { useQuery } from "@tanstack/react-query";
import { z } from "zod";
import type { Gateway } from "./client";
import { mediaDownload, uploadAccepted, uploadGrant, uploadState } from "./generated/directory.gen";
import type { components } from "./generated/openapi";
import { destination, put, storageOrigin, type ObjectFetch } from "./objects";
import type { Scope } from "./pages";
import { ApiError } from "./problem";
import { checked, uuid } from "./rows";

type Photo = components["schemas"]["Photo"];
type Status = components["schemas"]["Status"];
const mime = z.enum(["image/jpeg", "image/png", "image/webp"]);
const size = z.int().min(1).max(15 * 1024 * 1024);
const key = (value: string) => ({ "Idempotency-Key": uuid(value) });

function uploads(client: Gateway, scope: Scope, incident: string | undefined, origin: string, send: ObjectFetch) {
  const citizen = incident === undefined;
  const path = (id: string) => ({ intent_id: uuid(id) });
  async function status(id: string, signal: AbortSignal) {
    const { data } = await client.GET(citizen ? "/api/v1/citizen/media/upload-intents/{intent_id}" :
      "/api/v1/media/upload-intents/{intent_id}", { params: { path: path(id) }, signal });
    const row = checked(uploadState.and(z.object({ intent_id: z.literal(id) })), data);
    if ((row.status === "ACCEPTED") !== Boolean(row.result_id)) throw new ApiError(0);
    return row;
  }

  // Only a locally issued intent can contribute its result to this draft.
  function draft(purpose: Photo["purpose"] | undefined, file: Blob | { bytes: ArrayBuffer; type: string }, create: string, complete: string) {
    if (citizen !== (purpose === undefined) || !storageOrigin(origin) || create === complete) throw new ApiError(0);
    const raw = "size" in file ? file : file.bytes;
    const size_bytes = size.parse("size" in raw ? raw.size : raw.byteLength);
    const payload = "size" in raw ? raw : raw.slice(0);
    const body = { declared_mime: mime.parse(file.type), size_bytes, multipart: false };
    const issued = key(create);
    const completed = key(complete);
    let id: string | undefined;
    let running = false;
    return {
      id: () => id,
      async transfer(signal: AbortSignal) {
        if (running) throw new ApiError(409, "idempotency_request_in_progress");
        running = true;
        try {
          signal.throwIfAborted();
          if (id) {
            const current = await status(id, signal);
            if (current.status !== "PENDING") return current.intent_id;
          }
          const options = { params: { header: issued }, signal };
          const created = incident && purpose
            ? await client.POST("/api/v1/media/upload-intents", {
              ...options, body: { ...body, incident_id: incident, purpose },
            })
            : await client.POST("/api/v1/citizen/media/upload-intents", { ...options, body });
          const grant = checked(uploadGrant, created.data);
          signal.throwIfAborted();
          if (id && id !== grant.intent_id) throw new ApiError(0);
          id = grant.intent_id;
          if (Date.parse(grant.expires_at) <= Date.now()) throw new ApiError(409, "upload_closed");
          const [target] = grant.put_urls;
          if (!target || grant.part_size !== null || grant.put_urls.length !== 1) throw new ApiError(0);
          await put(origin, target, payload, signal, body.declared_mime, send);
          signal.throwIfAborted();
          const result = await client.POST(citizen ? "/api/v1/citizen/media/upload-intents/{intent_id}/complete" :
            "/api/v1/media/upload-intents/{intent_id}/complete", {
            params: { path: path(id), header: completed }, body: {}, signal,
          });
          return checked(uploadAccepted.and(z.object({ intent_id: z.literal(id) })), result.data).intent_id;
        } finally { running = false; }
      },
      accepted(row: Status, owner?: string, current?: string, expected?: Photo["purpose"]) {
        if (id && row.intent_id === id && row.status === "ACCEPTED" && row.result_id &&
          owner === scope.actor && current === incident && expected === purpose) return uuid(row.result_id);
      },
    };
  }

  return {
    draft, status,
    useStatus(id: string, enabled = true) {
      return useQuery({
        queryKey: [{ ...scope, incident }, citizen ? "citizen-photo" : "staff-photo", id], retry: false, gcTime: 0, enabled,
        queryFn: ({ signal }) => status(id, signal),
        refetchInterval: ({ state }) => state.error || !state.data || !["PENDING", "UPLOADED", "VERIFYING"].includes(state.data.status)
          ? false : Math.min(30000, 1000 * 2 ** Math.min(state.dataUpdateCount, 5)),
      });
    },
  };
}

export function citizenMedia(client: Gateway, proof: () => string, origin: string, send: ObjectFetch) {
  const owner = proof();
  const api = uploads(client, { channel: "citizen", actor: owner }, undefined, origin, send);
  return {
    status: api.status, useStatus: (id: string, enabled = true) => api.useStatus(id, enabled),
    draft(file: Blob | { bytes: ArrayBuffer; type: string }, create: string, complete: string) {
      const draft = api.draft(undefined, file, create, complete);
      return { ...draft, accepted: (row: Status) => draft.accepted(row, proof()) };
    },
  };
}

export function staffMedia(client: Gateway, scope: Scope, incident: string, origin: string, send: ObjectFetch = fetch) {
  const api = uploads(client, scope, uuid(incident), origin, send);
  return {
    ...api,
    draft(purpose: Photo["purpose"], file: Blob | { bytes: ArrayBuffer; type: string }, create: string, complete: string) {
      return api.draft(purpose, file, create, complete);
    },
    download: (id: string, signal: AbortSignal) => download(client, origin, send, id, signal, incident),
  };
}
export type StaffMedia = ReturnType<typeof staffMedia>;
export type PhotoDraft = ReturnType<StaffMedia["draft"]>;

async function download(client: Gateway, origin: string, send: ObjectFetch, id: string, signal: AbortSignal, incident?: string) {
  const start = Date.now();
  const response = await client.GET("/api/v1/media/{media_id}/download-url", { params: { path: { media_id: uuid(id) } }, signal });
  const grant = checked(mediaDownload.and(z.object({ expires_in: z.int().min(1).max(60) })), response.data);
  const url = destination(origin, grant.url);
  const [, bucket, group, owner, folder, media, ...rest] = url.pathname.split("/");
  const matches = incident === undefined ? group === "citizens" && z.uuid().safeParse(owner).success
    : group === "incidents" && owner === incident;
  if (!bucket || !matches || folder !== "media" || media !== id || rest.length ||
    Date.now() >= start + grant.expires_in * 1000) throw new ApiError(0);
  signal.throwIfAborted();
  const result = await send(url, { signal, credentials: "omit", redirect: "error", cache: "no-store",
    referrerPolicy: "no-referrer" }).catch(() => { throw new ApiError(0); });
  if (!result.ok) throw new ApiError(result.status);
  const bytes = size.parse(Number(result.headers.get("content-length")));
  const type = mime.parse(result.headers.get("content-type"));
  const blob = await result.blob().catch(() => { throw new ApiError(0); });
  signal.throwIfAborted();
  if (blob.size !== bytes || blob.type !== type) throw new ApiError(0);
  return blob;
}

// CIT-13 authorizes the owner. CIT-15 exposes only the media IDs on the selected report.
export function intakePhoto(client: Gateway, origin: string, ids: readonly string[], id: string, signal: AbortSignal, send: ObjectFetch = fetch) {
  if (!ids.includes(id) || !storageOrigin(origin)) return Promise.reject(new ApiError(0));
  return download(client, origin, send, id, signal);
}
