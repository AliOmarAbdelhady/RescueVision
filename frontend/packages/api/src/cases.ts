import { z } from "zod";
import type { Gateway } from "./client";
import { assistanceCase, caseEvent } from "./generated/directory.gen";
import type { components } from "./generated/openapi";
import type { Scope } from "./pages";
import { viewport } from "./positions";
import { scoped, uuid } from "./rows";

export type AssistanceCase = components["schemas"]["Case"];
const location = z.object({ lat: z.number().min(-90).max(90), lon: z.number().min(-180).max(180) });
const event = caseEvent.and(z.object({ id: z.int().positive(), location: location.nullable() }));

export function cases(client: Gateway, scope: Scope, incident: string) {
  const path = { incident_id: uuid(incident) };
  const item = (id: string) => ({ ...path, case_id: uuid(id) });
  const row = assistanceCase.and(z.object({ incident_id: z.literal(incident), location, people_count: z.int().positive() }));
  const { useOne, useRows } = scoped([{ ...scope, incident }, "cases"]);
  return {
    useCases: (open_only: boolean, bbox?: string) => useRows((open_only ? "open:" : "all:") + (bbox ?? ""), row,
      (query, signal) => client.GET("/api/v1/incidents/{incident_id}/cases",
        { params: { path, query: { ...query, open_only, bbox: viewport.optional().parse(bbox) } }, signal })),
    useCase: (id: string) => useOne("detail", id, row, (caseId, signal) =>
      client.GET("/api/v1/incidents/{incident_id}/cases/{case_id}", { params: { path: item(caseId) }, signal })),
    useTimeline: (id: string) => useRows("events/" + uuid(id), event, (query, signal) =>
      client.GET("/api/v1/incidents/{incident_id}/cases/{case_id}/events", { params: { path: item(id), query }, signal })),
  };
}
export type Cases = ReturnType<typeof cases>;
