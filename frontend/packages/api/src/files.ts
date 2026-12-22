import { z } from "zod";
import { ApiError } from "./problem";

const path = z.string().regex(/^\/get\/[\w./-]+$/);
const bytes = z.int().positive();
const updated = z.iso.date();
const share = z.number().min(-2).max(3);
// The pictures that travel between slides (PowerPoint's Morph), as shares of the slide.
const scene = z.object({
  ms: z.int().min(0).max(20_000),
  layers: z.array(z.object({ id: z.string().max(200), src: path, x: share, y: share, w: share, h: share })).max(50),
});
// A part this page cannot read is left out; the others still show.
const files = z.object({
  film: z.object({
    stream: path, url: path, bytes, best: path, best_bytes: bytes, poster: path, seconds: z.number().positive(), updated,
    // Small pictures for the preview on the time bar, in rows on one sheet.
    tiles: z.object({ url: path, every: z.number().positive(), columns: z.int().positive(), count: z.int().positive() }),
  }).optional().catch(undefined),
  slides: z.object({
    count: z.int().min(1).max(500), base: path, scenes: z.array(scene).max(500), url: path, bytes, pdf: path, pdf_bytes: bytes, updated,
  }).refine(({ count, scenes }) => scenes.length === count).optional().catch(undefined),
  report: z.object({ url: path, bytes, pdf: path, pdf_bytes: bytes, updated }).optional().catch(undefined),
  android: z.object({ url: path, bytes, version: z.string().max(40), updated }).optional().catch(undefined),
});
export type PublicFiles = z.infer<typeof files>;
export type SlideScene = z.infer<typeof scene>;

// The film, slides, report and app are static files next to the site, not API data.
export async function publicFiles(signal?: AbortSignal, send: (url: string, init: RequestInit) => Promise<Response> = fetch) {
  const response = await send("/get/index.json", { signal, credentials: "omit" });
  if (!response.ok) throw new ApiError(response.status);
  const parsed = files.safeParse(await response.json().catch(() => null));
  if (!parsed.success) throw new ApiError(0);
  return parsed.data;
}
