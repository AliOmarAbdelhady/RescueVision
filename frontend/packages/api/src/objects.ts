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

export async function signedFile(url: URL, start: number, maxMiB: number, signal: AbortSignal, send: ObjectFetch) {
  const expires = Number(url.searchParams.get("X-Amz-Expires"));
  const stamp = url.searchParams.get("X-Amz-Date") ?? "";
  const issued = Date.parse(stamp.replace(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/, "$1-$2-$3T$4:$5:$6Z"));
  if (!Number.isFinite(issued) || !Number.isInteger(expires) || expires < 1 || expires > 60 ||
    Date.now() >= Math.min(start, issued) + expires * 1000) throw new ApiError(0);
  signal.throwIfAborted();
  const result = await send(url, { signal, credentials: "omit", cache: "no-store", redirect: "error", referrerPolicy: "no-referrer" })
    .catch(() => { throw new ApiError(0); });
  if (!result.ok) throw new ApiError(result.status);
  const size = z.int().positive().max(maxMiB * 1024 * 1024).parse(Number(result.headers.get("content-length")));
  const blob = await result.blob();
  if (blob.size !== size) throw new ApiError(0);
  return blob;
}
