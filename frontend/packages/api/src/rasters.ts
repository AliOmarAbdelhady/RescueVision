import { z } from "zod";
import type { Gateway } from "./client";
import { rasterRow } from "./generated/imagery.gen";
import { destination, signedFile, signedRanges, type ObjectFetch } from "./objects";
import { bounds, type Scope } from "./pages";
import { viewport } from "./positions";
import { ApiError } from "./problem";
import { checked, scoped, uuid, type Bounds } from "./rows";

const product = rasterRow.and(z.object({ bounds: z.object({ coordinates: z.array(z.array(
  z.tuple([z.number().min(-180).max(180), z.number().min(-90).max(90)])).min(4)).min(1) }),
  resolution_m: z.number().positive().nullable() }));
const valid = z.object({ items: z.array(product).max(25), next_cursor: z.string().nullable() });
export function rasters(client: Gateway, scope: Scope, incident: string, area: string | undefined, send: ObjectFetch = fetch) {
  const path = { incident_id: uuid(incident) };
  const bbox = viewport.optional().parse(area);
  const { useRows } = scoped([{ ...scope, incident }, "rasters", bbox], 0);
  async function read(query: Bounds, signal: AbortSignal) {
    const { data } = await client.GET("/api/v1/incidents/{incident_id}/rasters", {
      params: { path, query: { ...query, bbox } }, signal, cache: "no-store",
    });
    return checked(valid, data);
  }
  async function grant(origin: string, id: string, cursor: string | undefined, signal: AbortSignal) {
    const start = Date.now();
    const page = await read(bounds.parse({ cursor }), signal);
    const row = page.items.find(item => item.id === id);
    if (!row?.download_url) throw new ApiError(0);
    const url = destination(origin, row.download_url);
    const [, bucket, group, owner, folder, media, ...rest] = url.pathname.split("/");
    if (!bucket || group !== "incidents" || owner !== incident || folder !== "media" || !z.uuid().safeParse(media).success || rest.length) throw new ApiError(0);
    return { url, start, type: row.product_type };
  }
  return {
    async preview(origin: string, id: string, cursor: string | undefined, type: "MESH_3D_TILES" | "ORTHOMOSAIC", signal: AbortSignal) {
      const item = await grant(origin, id, cursor, signal);
      if (item.type !== type) throw new ApiError(0);
      return signedRanges(item.url, item.start, signal, send);
    },
    useList: () => useRows("list", product, async (query, signal) => {
      const page = await read(query, signal);
      const items = page.items.map(({ download_url, ...row }) => ({ ...row, available: Boolean(download_url) }));
      return { data: { items, next_cursor: page.next_cursor } };
    }),
    async download(origin: string, id: string, cursor: string | undefined, signal: AbortSignal) {
      const { url, start } = await grant(origin, id, cursor, signal);
      const blob = await signedFile(url, start, 2048, signal, send);
      return blob.slice(0, blob.size, "application/octet-stream");
    },
  };
}
