import { z } from "zod";
import { uploadAccepted, uploadGrant } from "./generated/directory.gen";
import type { components } from "./generated/openapi";
import { destination, put, storageOrigin } from "./objects";
import { ApiError } from "./problem";
import { checked, uuid } from "./rows";

type Model = components["schemas"];
interface Transfer {
  origin: string; file: Blob; mime: string; multipart: boolean;
  create: (signal: AbortSignal) => Promise<Model["Upload"] | undefined>;
  finish: (id: string, body: Model["Complete"], signal: AbortSignal) => Promise<Model["rescuevision_api__core__upload_models__Accepted"] | undefined>;
}
const partSize = 8 * 1024 * 1024;
const tag = z.string().regex(/^(?:"[a-fA-F0-9]{32}"|[a-fA-F0-9]{32})$/);

// One immutable file and key pair per attempt. Persist neither signed addresses nor object credentials.
export function transfer({ origin, file, mime, multipart, create, finish }: Transfer) {
  if (!storageOrigin(origin)) throw new ApiError(0);
  const multi = multipart || file.size > 100 * 1024 * 1024;
  const count = multi ? Math.ceil(file.size / partSize) : 1;
  if (!file.size || count > 256) throw new ApiError(0);
  let id: string | undefined;
  let sent = false;
  let running = false;
  let done = false;
  const parts: { part_number: number; etag: string }[] = [];
  return {
    async send(signal: AbortSignal, issued: (id: string) => void, progress: (sent: number, count: number) => void) {
      if (running || done) throw new ApiError(409, "upload_closed");
      running = true;
      try {
        signal.throwIfAborted();
        if (!sent) {
          const grant = checked(uploadGrant, await create(signal));
          signal.throwIfAborted();
          if (id && grant.intent_id !== id) throw new ApiError(0);
          id = uuid(grant.intent_id);
          issued(id);
          if (grant.part_size !== (multi ? partSize : null) || grant.put_urls.length !== count) throw new ApiError(0);
          const first = destination(origin, grant.put_urls[0] ?? "");
          const upload = first.searchParams.get("uploadId");
          for (const [index, address] of grant.put_urls.entries()) {
            const url = destination(origin, address);
            if (url.pathname !== first.pathname || (multi && (!upload || url.searchParams.get("uploadId") !== upload ||
              url.searchParams.get("partNumber") !== String(index + 1)))) throw new ApiError(0);
          }
          for (const [index, address] of grant.put_urls.entries()) {
            if (index < parts.length) continue;
            signal.throwIfAborted();
            if (Date.parse(grant.expires_at) <= Date.now()) throw new ApiError(409, "upload_closed");
            const chunk = multi ? file.slice(index * partSize, (index + 1) * partSize) : file;
            const etag = await put(origin, address, chunk, signal, mime);
            if (multi) {
              if (!tag.safeParse(etag).success || !etag) throw new ApiError(422, "upload_parts_invalid");
              parts.push({ part_number: index + 1, etag });
            }
            progress(index + 1, count);
          }
          sent = true;
        }
        signal.throwIfAborted();
        if (!id) throw new ApiError(0);
        const receipt = await finish(id, multi ? { multipart_etags: parts } : {}, signal);
        checked(uploadAccepted.and(z.object({ intent_id: z.literal(id) })), receipt);
        done = true;
        return id;
      } finally { running = false; }
    },
  };
}
