import type { Gateway } from "./client";
import { sosAlert, sosReceipt } from "./generated/directory.gen";
import type { components } from "./generated/openapi";
import type { Scope } from "./pages";
import { checked, scoped, uuid } from "./rows";

type Model = components["schemas"];
export type SosAlert = Model["rescuevision_api__incidents__field_models__Alert"];
export type SosReceipt = Model["rescuevision_api__incidents__field_models__Receipt"];

// INC-27 to INC-29. Keys sit under the incident scope, so SOS events refresh them and denial drops them.
// Acknowledge and resolve carry no Idempotency-Key: a repeat is refused as sos_transition, never applied twice.
export function sos(client: Gateway, scope: Scope, incident: string) {
  const { useRows } = scoped([{ ...scope, incident }, "sos"], undefined, scope.channel === "mobile");
  const at = (sos_id: string) => ({ params: { path: { incident_id: uuid(incident), sos_id: uuid(sos_id) } } });
  return {
    useAlerts: () => useRows<SosAlert>("all", sosAlert, (query, signal) => client.GET("/api/v1/incidents/{incident_id}/sos",
      { params: { path: { incident_id: uuid(incident) }, query }, signal })),
    acknowledge: async (sos_id: string): Promise<SosReceipt> => checked(sosReceipt,
      (await client.POST("/api/v1/incidents/{incident_id}/sos/{sos_id}/acknowledge", at(sos_id))).data),
    resolve: async (sos_id: string, note: string | null): Promise<SosReceipt> => checked(sosReceipt,
      (await client.POST("/api/v1/incidents/{incident_id}/sos/{sos_id}/resolve", { ...at(sos_id), body: { note } })).data),
  };
}
export type Sos = ReturnType<typeof sos>;
