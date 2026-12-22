import { z } from "zod";
import { ApiError } from "./problem";

const path = z.string().regex(/^\/get\/[\w./-]+$/);
const bytes = z.int().positive();
const updated = z.iso.date();
const files = z.object({
  film: z.object({ stream: path, url: path, poster: path, bytes, seconds: z.number(), updated }).optional(),
  slides: z.object({ count: z.int().min(1).max(500), base: path, url: path, bytes, pdf: path, pdf_bytes: bytes, updated }).optional(),
  report: z.object({ url: path, bytes, pdf: path, pdf_bytes: bytes, updated }).optional(),
  android: z.object({ url: path, bytes, version: z.string().max(40), updated }).optional(),
});
export type PublicFiles = z.infer<typeof files>;

// The film, slides, report and app are static files next to the site, not API data.
export async function publicFiles(signal?: AbortSignal, send: (url: string, init: RequestInit) => Promise<Response> = fetch) {
  const response = await send("/get/index.json", { signal, credentials: "omit" });
  if (!response.ok) throw new ApiError(response.status);
  const parsed = files.safeParse(await response.json().catch(() => null));
  if (!parsed.success) throw new ApiError(0);
  return parsed.data;
}
