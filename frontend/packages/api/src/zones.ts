import type { Gateway } from "./client";
import { zone } from "./generated/directory.gen";
import type { components } from "./generated/openapi";
import type { Scope } from "./pages";
import { checked, scoped, uuid } from "./rows";

type Model = components["schemas"];

// INC-09 to INC-12. Keys sit under the incident scope, so live events refresh them and denial drops them.
export function zones(client: Gateway, scope: Scope, incident: string) {
  const { useRows } = scoped([{ ...scope, incident }, "zones"], scope.channel === "mobile" ? 0 : undefined, scope.channel === "mobile");
  const at = (zone_id: string) => ({ params: { path: { incident_id: uuid(incident), zone_id: uuid(zone_id) } } });
  return {
    useZones: () => useRows("all", zone, (query, signal) => client.GET("/api/v1/incidents/{incident_id}/zones",
      { params: { path: { incident_id: uuid(incident) }, query }, signal })),
    create: async (body: Model["ZoneCreate"]) => checked(zone, (await client.POST("/api/v1/incidents/{incident_id}/zones",
      { params: { path: { incident_id: uuid(incident) } }, body })).data),
    edit: async (zone_id: string, body: Model["ZoneEdit"]) =>
      checked(zone, (await client.PATCH("/api/v1/incidents/{incident_id}/zones/{zone_id}", { ...at(zone_id), body })).data),
    remove: async (zone_id: string) =>
      checked(zone, (await client.DELETE("/api/v1/incidents/{incident_id}/zones/{zone_id}", at(zone_id))).data),
  };
}
export type Zones = ReturnType<typeof zones>;
