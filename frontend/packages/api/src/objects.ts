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
