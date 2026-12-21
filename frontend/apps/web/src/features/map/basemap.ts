import { PMTiles, TileType } from "pmtiles";
import { z } from "zod";
import type { AddProtocolAction, RasterSourceSpecification, VectorSourceSpecification } from "maplibre-gl";

const metadata = z.object({ attribution: z.string().trim().min(1).max(1024) });
const header = z.object({
  specVersion: z.literal(3), tileType: z.union([z.literal(TileType.Png), z.literal(TileType.Jpeg), z.literal(TileType.Mvt)]),
  minZoom: z.int().min(0).max(26), maxZoom: z.int().min(0).max(26),
  minLon: z.number().min(-180), maxLon: z.number().max(180), minLat: z.number().min(-90), maxLat: z.number().max(90),
}).refine(h => h.minZoom <= h.maxZoom && h.minLon < h.maxLon && h.minLat < h.maxLat);
type Extent = Pick<RasterSourceSpecification, "tiles" | "bounds" | "minzoom" | "maxzoom">;

function extent(h: z.infer<typeof header>): Extent {
  return { tiles: ["rvbase://tiles/{z}/{x}/{y}"], bounds: [h.minLon, h.minLat, h.maxLon, h.maxLat], minzoom: h.minZoom, maxzoom: h.maxZoom };
}
// The archive credits its data in HTML. Show the words, never the markup.
function credit(credits: unknown) {
  const { attribution } = metadata.parse(credits);
  return z.string().min(1).parse(new DOMParser().parseFromString(attribution, "text/html").body.textContent.trim());
}

export function raster(info: unknown, credits: unknown) {
  const h = header.refine(({ tileType }) => tileType !== TileType.Mvt).parse(info);
  const source: RasterSourceSpecification = { type: "raster", tileSize: 256, ...extent(h) };
  return { source, attribution: credit(credits) };
}

export function vector(info: unknown, credits: unknown) {
  const h = header.refine(({ tileType }) => tileType === TileType.Mvt).parse(info);
  const source: VectorSourceSpecification = { type: "vector", ...extent(h) };
  return { source, attribution: credit(credits) };
}

// Only the release's public archive can supply tiles. No URL from the style or metadata is fetched.
let archive: PMTiles | undefined;
export async function basemap(register: (name: string, handler: AddProtocolAction) => void) {
  if (!archive) {
    const file = new PMTiles(new URL("/maps/basemap.pmtiles", window.location.origin).href);
    register("rvbase", async ({ url }, controller) => {
      const match = /^rvbase:\/\/tiles\/(\d{1,2})\/(\d{1,8})\/(\d{1,8})$/.exec(url);
      if (!match) throw new Error("Invalid basemap tile");
      const tile = await file.getZxy(Number(match[1]), Number(match[2]), Number(match[3]), controller.signal);
      controller.signal.throwIfAborted();
      if (tile) return { data: tile.data };
      // A vector archive leaves out tiles with nothing in them.
      if ((await file.getHeader()).tileType === TileType.Mvt) return { data: new ArrayBuffer(0) };
      throw new Error("Missing basemap tile");
    });
    archive = file;
  }
  const info = await archive.getHeader();
  const credits = await archive.getMetadata();
  return info.tileType === TileType.Mvt ? vector(info, credits) : raster(info, credits);
}
