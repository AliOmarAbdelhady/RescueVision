import type { Gateway } from "./client";
import { mission, receipt } from "./generated/directory.gen";
import type { components } from "./generated/openapi";
import type { Scope } from "./pages";
import { checked, scoped, uuid } from "./rows";

// INC-14 and INC-21: the signed-in responder's missions and their answer to an assignment.
export function mine(client: Gateway, scope: Scope) {
  const { useRows } = scoped([scope, "mine"]);
  return {
    useMine: () => useRows("all", mission, (query, signal) => client.GET("/api/v1/me/missions", { params: { query }, signal })),
    respond: async (incident_id: string, mission_id: string, assignment_id: string,
      body: components["schemas"]["Response"], key: string) => checked(receipt, (await client.POST(
      "/api/v1/incidents/{incident_id}/missions/{mission_id}/assignments/{assignment_id}/respond", {
        params: { path: { incident_id: uuid(incident_id), mission_id: uuid(mission_id), assignment_id: uuid(assignment_id) },
          header: { "Idempotency-Key": key } }, body })).data),
  };
}
export type Mine = ReturnType<typeof mine>;
