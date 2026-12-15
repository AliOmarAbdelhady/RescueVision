import type { Gateway } from "./client";
import { assignment, history, mission, missionDetail, receipt } from "./generated/directory.gen";
import type { components } from "./generated/openapi";
import type { Scope } from "./pages";
import { checked, scoped, uuid } from "./rows";

type Model = components["schemas"];

// INC-13 and INC-15 to INC-19, keyed under the incident scope so live mission events refresh them.
export function missions(client: Gateway, scope: Scope, incident: string) {
  const { useRows, useOne } = scoped([{ ...scope, incident }, "missions"]);
  const at = (mission_id: string) => ({ path: { incident_id: uuid(incident), mission_id: uuid(mission_id) } });
  return {
    useMissions: () => useRows("all", mission, (query, signal) => client.GET("/api/v1/incidents/{incident_id}/missions",
      { params: { path: { incident_id: uuid(incident) }, query }, signal })),
    // The first detail page carries up to 25 assignments; slice 13 pages through the rest.
    useMission: (id: string) => useOne("detail", id, missionDetail, (mission_id, signal) =>
      client.GET("/api/v1/incidents/{incident_id}/missions/{mission_id}", { params: at(mission_id), signal })),
    useHistory: (id: string) => useRows("history/" + id, history, (query, signal) =>
      client.GET("/api/v1/incidents/{incident_id}/missions/{mission_id}/history", { params: { ...at(id), query }, signal })),
    create: async (body: Model["Create"]) => checked(mission, (await client.POST("/api/v1/incidents/{incident_id}/missions",
      { params: { path: { incident_id: uuid(incident) } }, body })).data),
    edit: async (id: string, body: Model["rescuevision_api__incidents__mission_models__Edit"]) => checked(mission,
      (await client.PATCH("/api/v1/incidents/{incident_id}/missions/{mission_id}", { params: at(id), body })).data),
    // The caller keeps one key per intended change and reuses it on retry (B5).
    status: async (id: string, body: Model["StatusChange"], key: string) => checked(receipt, (await client.POST(
      "/api/v1/incidents/{incident_id}/missions/{mission_id}/status",
      { params: { ...at(id), header: { "Idempotency-Key": key } }, body })).data),
    assign: async (id: string, body: Model["Assign"]) => checked(assignment, (await client.POST(
      "/api/v1/incidents/{incident_id}/missions/{mission_id}/assignments", { params: at(id), body })).data),
    release: async (id: string, assignment_id: string) => checked(receipt, (await client.POST(
      "/api/v1/incidents/{incident_id}/missions/{mission_id}/assignments/{assignment_id}/release",
      { params: { path: { ...at(id).path, assignment_id: uuid(assignment_id) } } })).data),
  };
}
export type Missions = ReturnType<typeof missions>;
