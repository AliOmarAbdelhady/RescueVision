import { useQueryClient } from "@tanstack/react-query";
import type { Gateway } from "./client";
import { participant } from "./generated/directory.gen";
import { summary } from "./generated/summary.gen";
import type { components } from "./generated/openapi";
import type { Scope } from "./pages";
import { checked, uuid } from "./rows";

type Model = components["schemas"];

// Invalidate every query the actor holds under a scope-keyed prefix (incidents, zones, missions, mine).
export function useScopeChanges(scope: Scope) {
  const cache = useQueryClient();
  return () => cache.invalidateQueries({ predicate: query => {
    const head = query.queryKey[0];
    return typeof head === "object" && head !== null && (head as Partial<Scope>).actor === scope.actor;
  } });
}

// INC-02 and INC-04 to INC-08. The server checks lead agency, participation and history.
export function lifecycle(client: Gateway, scope: Scope) {
  const at = (incident_id: string) => ({ params: { path: { incident_id: uuid(incident_id) } } });
  return {
    useChanges: () => useScopeChanges(scope),
    declare: async (body: Model["IncidentCreate"]) =>
      checked(summary, (await client.POST("/api/v1/incidents", { body })).data),
    edit: async (id: string, body: Model["IncidentEdit"]) =>
      checked(summary, (await client.PATCH("/api/v1/incidents/{incident_id}", { ...at(id), body })).data),
    transition: async (id: string, status: "CONTAINED" | "CLOSED") =>
      checked(summary, (await client.POST("/api/v1/incidents/{incident_id}/status", { ...at(id), body: { status } })).data),
    invite: async (id: string, agency_id: string) => checked(participant,
      (await client.POST("/api/v1/incidents/{incident_id}/agencies", { ...at(id), body: { agency_id: uuid(agency_id) } })).data),
    answer: async (id: string, accept: boolean) => checked(participant,
      (await client.POST("/api/v1/incidents/{incident_id}/invitations/respond", { ...at(id), body: { accept } })).data),
    withdraw: async (id: string, agency_id: string) => checked(participant, (await client.POST(
      "/api/v1/incidents/{incident_id}/agencies/{agency_id}/withdraw",
      { params: { path: { incident_id: uuid(id), agency_id: uuid(agency_id) } } })).data),
  };
}
export type Lifecycle = ReturnType<typeof lifecycle>;
