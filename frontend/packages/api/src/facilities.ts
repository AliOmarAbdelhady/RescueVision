import { z } from "zod";
import type { Gateway } from "./client";
import { facilityRow } from "./generated/directory.gen";
import type { Scope } from "./pages";
import { scoped } from "./rows";

const capacity = z.int().min(0).max(10000000).nullable();
const facility = facilityRow.and(z.object({
  geom: z.object({ lat: z.number().min(-90).max(90), lon: z.number().min(-180).max(180) }),
  capacity_total: capacity, capacity_available: capacity, distance_m: z.number().nonnegative().nullable(),
}).refine(row => row.capacity_total === null || row.capacity_available === null || row.capacity_available <= row.capacity_total));

export function useFacilities(client: Gateway, scope: Scope, enabled = true) {
  const { useRows } = scoped([scope, "facilities"], undefined, scope.channel === "mobile");
  return useRows("list", facility, (query, signal) => client.GET("/api/v1/facilities", { params: { query }, signal }), enabled);
}
