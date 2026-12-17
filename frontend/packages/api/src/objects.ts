import { z } from "zod";
import { ApiError } from "./problem";

export function destination(origin: string, address: string) {
  if (!storageOrigin(origin)) throw new ApiError(0);
  let url: URL;
  try { url = new URL(address); } catch { throw new ApiError(0); }
  if (url.origin !== origin || url.username || url.password || url.hash || !url.searchParams.get("X-Amz-Signature")) {
    throw new ApiError(0);
  }
  return url;
}

export function storageOrigin(value: unknown) {
  if (typeof value !== "string") return;
  try {
    const url = new URL(value);
    if (url.protocol === "https:" && url.origin === value) return value;
  } catch { return undefined; }
}

export type ObjectFetch = (url: URL, init: RequestInit) => Promise<Response>;

// Signed object requests bypass the staff gateway. Never return a signed URL to the screen.
export async function put(origin: string, address: string, file: Blob | ArrayBuffer, signal: AbortSignal, mime: string, send: ObjectFetch = fetch) {
  const url = destination(origin, address);
  const [, bucket, folder, id, ...rest] = url.pathname.split("/");
  if (!bucket || folder !== "quarantine" ||
    !z.uuid().safeParse(id).success || rest.length) throw new ApiError(0);
  const response = await send(url, {
    method: "PUT", headers: { "Content-Type": mime }, body: file, signal,
    credentials: "omit", redirect: "error", referrerPolicy: "no-referrer",
  }).catch(() => { throw new ApiError(0); });
  if (!response.ok) throw new ApiError(response.status);
  return response.headers.get("ETag");
}

function fresh(url: URL, start: number) {
  const expires = Number(url.searchParams.get("X-Amz-Expires"));
  const stamp = url.searchParams.get("X-Amz-Date") ?? "";
  const issued = Date.parse(stamp.replace(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/, "$1-$2-$3T$4:$5:$6Z"));
  if (!Number.isFinite(issued) || !Number.isInteger(expires) || expires < 1 || expires > 60 ||
    Date.now() >= Math.min(start, issued) + expires * 1000) throw new ApiError(0);
}

export async function signedFile(url: URL, start: number, maxMiB: number, signal: AbortSignal, send: ObjectFetch) {
  fresh(url, start);
  signal.throwIfAborted();
  const result = await send(url, { signal, credentials: "omit", cache: "no-store", redirect: "error", referrerPolicy: "no-referrer" })
    .catch(() => { throw new ApiError(0); });
  if (!result.ok) throw new ApiError(result.status);
  const size = z.int().positive().max(maxMiB * 1024 * 1024).parse(Number(result.headers.get("content-length")));
  const blob = await result.blob();
  if (blob.size !== size) throw new ApiError(0);
  return blob;
}

// One short-lived grant for one preview. Reject a full response before reading
// its body, and never combine byte ranges from two object versions.
export async function signedRanges(url: URL, start: number, signal: AbortSignal, send: ObjectFetch) {
  let tag: string | undefined;
  let size: number | undefined;
  let budget = 80 * 1024 * 1024;
  let requests = 64;
  async function read(offset: number, length: number) {
    fresh(url, start);
    signal.throwIfAborted();
    if (!Number.isSafeInteger(offset) || offset < 0 || !Number.isSafeInteger(length) ||
      length < 1 || length > Math.min(64 * 1024 * 1024, budget) || --requests < 0 ||
      offset + length > (size ?? 2 ** 31)) throw new ApiError(0);
    budget -= length;
    const last = offset + length - 1;
    const response = await send(url, { headers: { Range: "bytes=" + String(offset) + "-" + String(last) },
      signal, credentials: "omit", cache: "no-store", redirect: "error", referrerPolicy: "no-referrer" })
      .catch(() => { throw new ApiError(0); });
    const range = response.headers.get("content-range");
    const total = Number(range?.split("/")[1]);
    const etag = response.headers.get("etag");
    if (response.status !== 206 || !etag || etag.startsWith("W/") || (tag !== undefined && tag !== etag) ||
      !Number.isSafeInteger(total) || total <= last || total > 2 ** 31 || (size !== undefined && total !== size) ||
      range !== "bytes " + String(offset) + "-" + String(last) + "/" + String(total) ||
      Number(response.headers.get("content-length")) !== length || response.headers.has("content-encoding")) {
      await response.body?.cancel();
      throw new ApiError(response.status);
    }
    tag = etag;
    size = total;
    const bytes = await response.arrayBuffer();
    if (bytes.byteLength !== length) throw new ApiError(0);
    return bytes;
  }
  await read(0, 1);
  if (!size) throw new ApiError(0);
  return { size, read };
}
