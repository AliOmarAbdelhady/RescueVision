import { z } from "zod";
import type { Gateway } from "./client";
import {
  analyzeAccepted, analyzeRequest, batchActionReceipt, batchArtifact, batchCancelRequest,
  batchCreate, batchEdit, batchFile, batchFileCorrected, batchFileCorrection, batchFilesAdd, batchFilesReceipt,
  batchProposal, batchResumeRequest, batchStep, batchSummary, completeFileRequest, fileAccepted, fileParts,
  fileDownload, preflightAccepted, preflightRequest, proposalReviewed, proposalReviewRequest, signedParts,
  signPartsRequest, stepAccepted, stepRetryRequest,
} from "./generated/imagery.gen";
import type { components } from "./generated/openapi";
import { useScopeChanges } from "./lifecycle";
import { destination, signedFile, signedRanges, storageOrigin, type ObjectFetch } from "./objects";
import type { Scope } from "./pages";
import { ApiError } from "./problem";
import { checked, scoped, uuid } from "./rows";

type Model = components["schemas"];
export type BatchSummary = Model["BatchSummary"];
export type BatchFile = Model["BatchFile"];
export type BatchStep = Model["BatchStep"];
export type BatchArtifact = Model["BatchArtifact"];
export type BatchProposal = Model["BatchProposal"];

const keyHeader = (key: string) => ({ "Idempotency-Key": uuid(key) });

export function ingest(client: Gateway, scope: Scope, incident: string) {
  const path = { incident_id: uuid(incident) };
  const base = [{ ...scope, incident }, "ingest"] as const;
  const { useRows, useOne } = scoped(base, 0);
  const summary = batchSummary.and(z.object({ incident_id: z.literal(incident) }));

  async function parts(batchId: string, fileId: string, signal?: AbortSignal) {
    const { data } = await client.GET("/api/v1/incidents/{incident_id}/ingest-batches/{batch_id}/files/{file_id}/parts", {
      params: { path: { ...path, batch_id: uuid(batchId), file_id: uuid(fileId) } }, signal,
    });
    return checked(fileParts.and(z.object({ file_id: z.literal(fileId) })), data);
  }

  async function signParts(batchId: string, fileId: string, input: Model["SignPartsRequest"], key: string, signal?: AbortSignal) {
    const body = checked(signPartsRequest, input);
    const { data } = await client.POST("/api/v1/incidents/{incident_id}/ingest-batches/{batch_id}/files/{file_id}/sign", {
      params: { path: { ...path, batch_id: uuid(batchId), file_id: uuid(fileId) }, header: keyHeader(key) }, body, signal,
    });
    return checked(signedParts.and(z.object({ file_id: z.literal(fileId) })), data);
  }

  async function completeFile(batchId: string, fileId: string, input: Model["CompleteFileRequest"], key: string, signal?: AbortSignal) {
    const body = checked(completeFileRequest, input);
    const { data } = await client.POST("/api/v1/incidents/{incident_id}/ingest-batches/{batch_id}/files/{file_id}/complete", {
      params: { path: { ...path, batch_id: uuid(batchId), file_id: uuid(fileId) }, header: keyHeader(key) }, body, signal,
    });
    return checked(fileAccepted.and(z.object({ file_id: z.literal(fileId) })), data);
  }

  return {
    useChanges: () => useScopeChanges(scope),
    useBatches: (state?: Model["BatchSummary"]["state"]) => useRows(state ? "batches/" + state : "batches", summary, (query, signal) =>
      client.GET("/api/v1/incidents/{incident_id}/ingest-batches", {
        params: { path, query: { ...query, ...(state ? { state } : {}) } }, signal,
      })),
    useBatch: (id: string) => useOne("batch", id, summary, (batch_id, signal) =>
      client.GET("/api/v1/incidents/{incident_id}/ingest-batches/{batch_id}", {
        params: { path: { ...path, batch_id } }, signal,
      })),
    useFiles: (batchId: string, exceptionsOnly = false) =>
      scoped([...base, "files", uuid(batchId), exceptionsOnly], 0).useRows("list", batchFile, (query, signal) =>
        client.GET("/api/v1/incidents/{incident_id}/ingest-batches/{batch_id}/files", {
          params: { path: { ...path, batch_id: uuid(batchId) }, query: { ...query, exceptions_only: exceptionsOnly } }, signal,
        })),
    useSteps: (batchId: string) =>
      scoped([...base, "steps", uuid(batchId)], 0).useRows("list", batchStep, (query, signal) =>
        client.GET("/api/v1/incidents/{incident_id}/ingest-batches/{batch_id}/steps", {
          params: { path: { ...path, batch_id: uuid(batchId) }, query }, signal,
        })),
    useArtifacts: (batchId: string) =>
      scoped([...base, "artifacts", uuid(batchId)], 0).useRows("list", batchArtifact, (query, signal) =>
        client.GET("/api/v1/incidents/{incident_id}/ingest-batches/{batch_id}/artifacts", {
          params: { path: { ...path, batch_id: uuid(batchId) }, query }, signal,
        })),
    useProposals: (batchId: string) =>
      scoped([...base, "proposals", uuid(batchId)], 0).useRows("list", batchProposal, (query, signal) =>
        client.GET("/api/v1/incidents/{incident_id}/ingest-batches/{batch_id}/proposals", {
          params: { path: { ...path, batch_id: uuid(batchId) }, query }, signal,
        })),
    getBatch: async (batchId: string, signal?: AbortSignal) => {
      const { data } = await client.GET("/api/v1/incidents/{incident_id}/ingest-batches/{batch_id}", {
        params: { path: { ...path, batch_id: uuid(batchId) } }, signal, cache: "no-store",
      });
      return checked(summary.and(z.object({ id: z.literal(batchId) })), data);
    },
    listAllFiles: async (batchId: string, signal?: AbortSignal, maxPages = 200) => {
      const all: BatchFile[] = [];
      let cursor: string | undefined;
      for (let page = 0; page < maxPages; page++) {
        signal?.throwIfAborted();
        const { data } = await client.GET("/api/v1/incidents/{incident_id}/ingest-batches/{batch_id}/files", {
          params: { path: { ...path, batch_id: uuid(batchId) }, query: { limit: 100, ...(cursor ? { cursor } : {}) } },
          signal,
        });
        const parsed = checked(z.object({ items: z.array(batchFile), next_cursor: z.string().nullable() }), data);
        all.push(...parsed.items);
        if (!parsed.next_cursor) break;
        cursor = parsed.next_cursor;
      }
      return all;
    },
    downloadArtifact: async (origin: string, artifact: BatchArtifact, signal: AbortSignal, send: ObjectFetch = fetch) => {
      if (!artifact.download_url || !storageOrigin(origin)) throw new ApiError(0);
      const url = destination(origin, artifact.download_url);
      const blob = await signedFile(url, Date.now(), 2048, signal, send);
      return blob.slice(0, blob.size, "application/octet-stream");
    },
    previewArtifact: (origin: string, artifact: BatchArtifact, signal: AbortSignal, send: ObjectFetch = fetch) => {
      if (!artifact.download_url || !storageOrigin(origin)) return Promise.reject(new ApiError(0));
      const url = destination(origin, artifact.download_url);
      return signedRanges(url, Date.now(), signal, send);
    },
    sourceImage: async (origin: string, batchId: string, fileId: string, signal: AbortSignal, send: ObjectFetch = fetch) => {
      if (!storageOrigin(origin)) throw new ApiError(0);
      const start = Date.now();
      const { data } = await client.GET("/api/v1/incidents/{incident_id}/ingest-batches/{batch_id}/files/{file_id}/download", {
        params: { path: { ...path, batch_id: uuid(batchId), file_id: uuid(fileId) } },
        signal, cache: "no-store",
      });
      const image = checked(fileDownload.and(z.object({ file_id: z.literal(fileId) })), data);
      if (!image.download_url) throw new ApiError(0);
      const url = destination(origin, image.download_url);
      return signedFile(url, start, 500, signal, send);
    },
    create: async (name: string, key: string) => {
      const body = checked(batchCreate, { name: name.trim() });
      const { data } = await client.POST("/api/v1/incidents/{incident_id}/ingest-batches", {
        params: { path, header: keyHeader(key) }, body,
      });
      return checked(summary, data);
    },
    edit: async (batchId: string, input: Model["BatchEdit"], key: string) => {
      const body = checked(batchEdit, input);
      const { data } = await client.PATCH("/api/v1/incidents/{incident_id}/ingest-batches/{batch_id}", {
        params: { path: { ...path, batch_id: uuid(batchId) }, header: keyHeader(key) }, body,
      });
      return checked(summary.and(z.object({ id: z.literal(batchId) })), data);
    },
    addFiles: async (batchId: string, input: Model["BatchFilesAdd"], key: string) => {
      const body = checked(batchFilesAdd, input);
      const { data } = await client.POST("/api/v1/incidents/{incident_id}/ingest-batches/{batch_id}/files", {
        params: { path: { ...path, batch_id: uuid(batchId) }, header: keyHeader(key) }, body,
      });
      return checked(batchFilesReceipt.and(z.object({ batch_id: z.literal(batchId) })), data);
    },
    correctFile: async (batchId: string, fileId: string, input: Model["BatchFileCorrection"], key: string) => {
      const body = checked(batchFileCorrection, input);
      const { data } = await client.PATCH("/api/v1/incidents/{incident_id}/ingest-batches/{batch_id}/files/{file_id}", {
        params: { path: { ...path, batch_id: uuid(batchId), file_id: uuid(fileId) }, header: keyHeader(key) }, body,
      });
      return checked(batchFileCorrected.and(z.object({ id: z.literal(fileId) })), data);
    },
    parts,
    signParts,
    completeFile,
    uploadFile: async (
      batchId: string,
      fileId: string,
      blob: Blob | ArrayBuffer,
      sha256: string,
      origin: string,
      signal: AbortSignal,
      onProgress?: (sentBytes: number) => void,
      send: ObjectFetch = fetch,
      random: () => string = () => crypto.randomUUID(),
    ) => {
      if (!storageOrigin(origin)) throw new ApiError(0);
      signal.throwIfAborted();
      const state = await parts(batchId, fileId, signal);
      const confirmed = new Map(state.confirmed.map(p => [p.part_number, p]));
      let sent = 0;
      for (const item of state.confirmed) sent += item.size_bytes;
      onProgress?.(sent);

      const missing: number[] = [];
      for (let n = 1; n <= state.total_parts; n++) {
        if (!confirmed.has(n)) missing.push(n);
      }

      const etags: { part_number: number; etag: string }[] = state.confirmed.map(p => ({
        part_number: p.part_number, etag: p.etag,
      }));

      for (let i = 0; i < missing.length; i += 64) {
        signal.throwIfAborted();
        const chunk = missing.slice(i, i + 64);
        const signed = await signParts(batchId, fileId, {
          part_numbers: chunk, upload_generation: state.upload_generation,
        }, random(), signal);
        if (Date.parse(signed.expires_at) <= Date.now()) throw new ApiError(409, "upload_closed");
        for (const item of signed.parts) {
          signal.throwIfAborted();
          const url = destination(origin, item.put_url);
          const start = (item.part_number - 1) * state.part_size;
          const slice = blob.slice(start, start + state.part_size);
          const response = await send(url, {
            method: "PUT", body: slice, signal,
            credentials: "omit", redirect: "error", referrerPolicy: "no-referrer",
          }).catch(() => { throw new ApiError(0); });
          if (!response.ok) throw new ApiError(response.status);
          const etag = response.headers.get("ETag") ?? response.headers.get("etag") ?? "";
          etags.push({ part_number: item.part_number, etag: etag.replaceAll('"', "") });
          sent += "size" in slice ? slice.size : slice.byteLength;
          onProgress?.(sent);
        }
      }

      etags.sort((a, b) => a.part_number - b.part_number);
      return completeFile(batchId, fileId, {
        manifest_sha256: sha256,
        upload_generation: state.upload_generation,
        multipart_etags: etags,
      }, random(), signal);
    },
    preflight: async (batchId: string, revision: number, key: string) => {
      const body = checked(preflightRequest, { revision });
      const { data } = await client.POST("/api/v1/incidents/{incident_id}/ingest-batches/{batch_id}/preflight", {
        params: { path: { ...path, batch_id: uuid(batchId) }, header: keyHeader(key) }, body,
      });
      return checked(preflightAccepted.and(z.object({ batch_id: z.literal(batchId) })), data);
    },
    analyze: async (batchId: string, input: Model["AnalyzeRequest"], key: string) => {
      const body = checked(analyzeRequest, input);
      const { data } = await client.POST("/api/v1/incidents/{incident_id}/ingest-batches/{batch_id}/analyze", {
        params: { path: { ...path, batch_id: uuid(batchId) }, header: keyHeader(key) }, body,
      });
      return checked(analyzeAccepted.and(z.object({ batch_id: z.literal(batchId) })), data);
    },
    cancel: async (batchId: string, generation: number, key: string) => {
      const body = checked(batchCancelRequest, { generation });
      const { data } = await client.POST("/api/v1/incidents/{incident_id}/ingest-batches/{batch_id}/cancel", {
        params: { path: { ...path, batch_id: uuid(batchId) }, header: keyHeader(key) }, body,
      });
      return checked(batchActionReceipt.and(z.object({ batch_id: z.literal(batchId) })), data);
    },
    resume: async (batchId: string, revision: number, key: string) => {
      const body = checked(batchResumeRequest, { revision });
      const { data } = await client.POST("/api/v1/incidents/{incident_id}/ingest-batches/{batch_id}/resume", {
        params: { path: { ...path, batch_id: uuid(batchId) }, header: keyHeader(key) }, body,
      });
      return checked(batchActionReceipt.and(z.object({ batch_id: z.literal(batchId) })), data);
    },
    retryStep: async (batchId: string, stepId: string, attempt: number, key: string) => {
      const body = checked(stepRetryRequest, { attempt });
      const { data } = await client.POST("/api/v1/incidents/{incident_id}/ingest-batches/{batch_id}/steps/{step_id}/retry", {
        params: { path: { ...path, batch_id: uuid(batchId), step_id: uuid(stepId) }, header: keyHeader(key) }, body,
      });
      return checked(stepAccepted.and(z.object({ step_id: z.literal(stepId) })), data);
    },
    reviewProposal: async (batchId: string, proposalId: string, input: Model["ProposalReviewRequest"], key: string) => {
      const body = checked(proposalReviewRequest, input);
      const { data } = await client.POST("/api/v1/incidents/{incident_id}/ingest-batches/{batch_id}/proposals/{proposal_id}/review", {
        params: { path: { ...path, batch_id: uuid(batchId), proposal_id: uuid(proposalId) }, header: keyHeader(key) }, body,
      });
      return checked(proposalReviewed.and(z.object({ proposal_id: z.literal(proposalId) })), data);
    },
  };
}
export type Ingest = ReturnType<typeof ingest>;
