import { missions } from "./missions";
import { useScopeChanges } from "./lifecycle";
import { z } from "zod";
import type { Gateway } from "./client";
import { assistanceCase, caseAssign, caseEvent, casePatch, caseReceipt, caseVerify } from "./generated/directory.gen";
import type { components } from "./generated/openapi";
import type { Scope } from "./pages";
import { viewport } from "./positions";
import { checked, scoped, uuid } from "./rows";

export type AssistanceCase = components["schemas"]["Case"];
const location = z.object({ lat: z.number().min(-90).max(90), lon: z.number().min(-180).max(180) });
const event = caseEvent.and(z.object({ id: z.int().positive(), location: location.nullable() }));

export function assignedCases(client: Gateway, scope: Scope) {
  const { useRows } = scoped([scope, "assignedCases"], 0, true);
  const row = assistanceCase.and(z.object({ assigned_mission_id: z.uuid(), location, people_count: z.int().positive() }));
  return {
    useAssigned: (enabled: boolean) => useRows("mine", row, (query, signal) =>
      client.GET("/api/v1/me/cases", { params: { query }, signal }), enabled),
  };
}

export function cases(client: Gateway, scope: Scope, incident: string) {
  const path = { incident_id: uuid(incident) };
  const item = (id: string) => ({ ...path, case_id: uuid(id) });
  const row = assistanceCase.and(z.object({ incident_id: z.literal(incident), location, people_count: z.int().positive() }));
  const { useOne, useRows } = scoped([{ ...scope, incident }, "cases"], undefined, scope.channel === "mobile");
  const receipt = (id: string) => caseReceipt.and(z.object({ case_id: z.literal(id), event_id: z.null().optional() }));
  return {
    useChanges: () => useScopeChanges(scope),
    useMissions: missions(client, scope, incident).useMissions,
    async correct(id: string, input: components["schemas"]["Patch"], key: string) {
      const body = checked(casePatch.and(z.object({ location: location.optional() }))
        .refine(() => Object.values(input).some((field: unknown) => field !== null && field !== undefined)), input);
      const { data } = await client.PATCH("/api/v1/incidents/{incident_id}/cases/{case_id}", {
        params: { path: item(id), header: { "Idempotency-Key": uuid(key) } }, body,
      });
      return checked(receipt(id), data);
    },
    async verify(id: string, note: string | null) {
      const { data } = await client.POST("/api/v1/incidents/{incident_id}/cases/{case_id}/verify",
        { params: { path: item(id) }, body: checked(caseVerify, { note }) });
      return checked(receipt(id), data);
    },
    async assign(id: string, mission_id: string) {
      const { data } = await client.POST("/api/v1/incidents/{incident_id}/cases/{case_id}/assign",
        { params: { path: item(id) }, body: checked(caseAssign, { mission_id }) });
      return checked(receipt(id), data);
    },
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
