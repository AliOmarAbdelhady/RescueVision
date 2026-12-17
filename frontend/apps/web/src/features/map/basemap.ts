import { PMTiles, TileType } from "pmtiles";
import { z } from "zod";
import type { AddProtocolAction, RasterSourceSpecification } from "maplibre-gl";

const metadata = z.object({ attribution: z.string().trim().min(1).max(1024) });
const header = z.object({
  specVersion: z.literal(3), tileType: z.union([z.literal(TileType.Png), z.literal(TileType.Jpeg)]),
  minZoom: z.int().min(0).max(26), maxZoom: z.int().min(0).max(26),
  minLon: z.number().min(-180), maxLon: z.number().max(180), minLat: z.number().min(-90), maxLat: z.number().max(90),
}).refine(h => h.minZoom <= h.maxZoom && h.minLon < h.maxLon && h.minLat < h.maxLat);

export function raster(info: unknown, credits: unknown) {
  const h = header.parse(info);
  const source: RasterSourceSpecification = {
    type: "raster", tiles: ["rvbase://tiles/{z}/{x}/{y}"], tileSize: 256,
    bounds: [h.minLon, h.minLat, h.maxLon, h.maxLat], minzoom: h.minZoom, maxzoom: h.maxZoom,
  };
  return { source, attribution: metadata.parse(credits).attribution };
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
      if (!tile) throw new Error("Missing basemap tile");
      return { data: tile.data };
    });
    archive = file;
  }
  const info = await archive.getHeader();
  header.parse(info);
  return raster(info, await archive.getMetadata());
}
