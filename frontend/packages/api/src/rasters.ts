import { z } from "zod";
import type { Gateway } from "./client";
import { rasterRow } from "./generated/imagery.gen";
import { destination, type ObjectFetch } from "./objects";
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
  return {
    useList: () => useRows("list", product, async (query, signal) => {
      const page = await read(query, signal);
      const items = page.items.map(({ download_url, ...row }) => ({ ...row, available: Boolean(download_url) }));
      return { data: { items, next_cursor: page.next_cursor } };
    }),
    async download(origin: string, id: string, cursor: string | undefined, signal: AbortSignal) {
      const start = Date.now();
      const page = await read(bounds.parse({ cursor }), signal);
      const row = page.items.find(item => item.id === id);
      if (!row?.download_url) throw new ApiError(0);
      const url = destination(origin, row.download_url);
      const [, bucket, group, owner, folder, media, ...rest] = url.pathname.split("/");
      const expires = Number(url.searchParams.get("X-Amz-Expires"));
      const stamp = url.searchParams.get("X-Amz-Date") ?? "";
      const issued = Date.parse(stamp.replace(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/, "$1-$2-$3T$4:$5:$6Z"));
      if (!bucket || group !== "incidents" || owner !== incident || folder !== "media" || !z.uuid().safeParse(media).success || rest.length ||
        !Number.isFinite(issued) || !Number.isInteger(expires) || expires < 1 || expires > 60 ||
        Date.now() >= Math.min(start, issued) + expires * 1000) throw new ApiError(0);
      signal.throwIfAborted();
      const result = await send(url, { signal, credentials: "omit", cache: "no-store", redirect: "error", referrerPolicy: "no-referrer" })
        .catch(() => { throw new ApiError(0); });
      if (!result.ok) throw new ApiError(result.status);
      const size = z.int().positive().max(2048 * 1024 * 1024).parse(Number(result.headers.get("content-length")));
      const blob = await result.blob();
      if (blob.size !== size) throw new ApiError(0);
      return blob.slice(0, size, "application/octet-stream");
    },
  };
}
