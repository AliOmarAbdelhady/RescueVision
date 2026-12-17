import { z } from "zod";
import type { Gateway } from "./client";
import type { Scope } from "./pages";
import { latestPosition, positionSample } from "./generated/directory.gen";
import type { components } from "./generated/openapi";
import { checked, scoped, uuid } from "./rows";

type Model = components["schemas"];
export type LatestPosition = Model["Latest"];
export type PositionSample = Model["Sample"];
const decimal = z.string().regex(/^-?\d{1,3}(?:\.\d{1,15})?$/);
const validFix = z.object({
  geom: z.object({ lat: z.number().min(-90).max(90), lon: z.number().min(-180).max(180) }),
  accuracy_m: z.number().min(0.01).max(10000),
});

// Mirrors core/inputs.py BBox. Keep decimal strings to avoid exponent notation on the wire.
export const viewport = z.string().max(100).refine(value => {
  const parts = z.tuple([decimal, decimal, decimal, decimal]).safeParse(value.split(","));
  if (!parts.success) return false;
  const [w, s, e, n] = parts.data;
  const west = Number(w), south = Number(s), east = Number(e), north = Number(n);
  if (west < -180 || east > 180 || south < -90 || north > 90 || east - west > 1 || north - south > 1) return false;
  const width = (east - west) * 111.32 * Math.cos((south + north) * Math.PI / 360);
  const height = (north - south) * 110.574;
  return Math.min(width, height) >= 0.001 && Math.max(width, height) <= 25 && width * height <= 25;
});

export const historyWindow = z.object({
  user_id: z.uuid(), from: z.iso.datetime({ offset: true }), to: z.iso.datetime({ offset: true }),
}).refine(value => {
  const duration = Date.parse(value.to) - Date.parse(value.from);
  return duration > 0 && duration <= 86_400_000;
});

export function positions(client: Gateway, scope: Scope, incident: string) {
  const path = { incident_id: uuid(incident) };
  const base = [{ ...scope, incident }, "positions"];
  return {
    useLatest(bbox: string) {
      const { useRows } = scoped([...base, "latest", bbox], 0);
      const [w, s, e, n] = bbox.split(",").map(Number);
      const valid = validFix.refine(({ geom }) => w !== undefined && s !== undefined && e !== undefined && n !== undefined &&
        geom.lon >= w && geom.lon <= e && geom.lat >= s && geom.lat <= n);
      const schema = latestPosition.and(valid);
      return useRows<LatestPosition & { receivedAt: number }>("all", schema, async (query, signal) => {
        const { data } = await client.GET("/api/v1/incidents/{incident_id}/positions/latest",
          { params: { path, query: { ...query, bbox: viewport.parse(bbox) } }, signal });
        const page = checked(z.object({ items: z.array(schema).max(25) }), data);
        // A later cursor changes the query timestamp, never the age of earlier fixes.
        const receivedAt = Date.now();
        return { data: { ...page, items: page.items.map(row => ({ ...row, receivedAt })) } };
      });
    },
    useHistory(range: z.infer<typeof historyWindow>) {
      const { useRows } = scoped([...base, "history", range], 0);
      const schema = positionSample.and(validFix).and(z.object({
        user_id: z.literal(range.user_id),
        recorded_at: z.string().refine(time => Date.parse(time) >= Date.parse(range.from) && Date.parse(time) < Date.parse(range.to)),
      }));
      return useRows<PositionSample>("all", schema, (query, signal) =>
        client.GET("/api/v1/incidents/{incident_id}/positions/history",
          { params: { path, query: { ...query, ...historyWindow.parse(range) } }, signal }));
    },
  };
}
export type Positions = ReturnType<typeof positions>;
