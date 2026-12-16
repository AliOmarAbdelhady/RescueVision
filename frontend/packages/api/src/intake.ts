import { z } from "zod";
import type { Gateway } from "./client";
import { useScopeChanges } from "./lifecycle";
import type { components } from "./generated/openapi";
import { intakeDecision, intakeDuplicate, intakeReject, intakeNew, intakeLink, intakeDetail, intakeRow } from "./generated/directory.gen";
import type { Scope } from "./pages";
import { checked, scoped, uuid } from "./rows";

export function intake(client: Gateway, scope: Scope, incident: string) {
  const path = { incident_id: uuid(incident) };
  const { useOne, useRows } = scoped([{ ...scope, incident }, "intake"]);
  const valid = z.object({
    location: z.object({ lat: z.number().min(-90).max(90), lon: z.number().min(-180).max(180) }),
    people_count: z.int().positive().max(500).nullable(),
    location_accuracy_m: z.number().nonnegative().nullable(),
  });
  const detail = intakeDetail.and(valid).and(z.object({
    candidates: z.array(z.uuid()).max(10), media_ids: z.array(z.uuid()).max(5),
  }));
  const params = (id: string) => ({ path: { ...path, request_id: uuid(id) } });
  const receipt = (id: string, status: string, case_id: z.ZodType = z.null().optional()) =>
    intakeDecision.and(z.object({ request_id: z.literal(id), status: z.literal(status), case_id }));
  return {
    useChanges: () => useScopeChanges(scope),
    async verify(id: string, input: components["schemas"]["NewCase"] | components["schemas"]["LinkCase"]) {
      const body = checked(z.union([intakeNew, intakeLink]), input);
      const { data } = await client.POST("/api/v1/incidents/{incident_id}/citizen-requests/{request_id}/verify",
        { params: params(id), body });
      return checked(input.outcome === "NEW_CASE" ? receipt(id, "CONVERTED", z.uuid())
        : receipt(id, "VERIFIED", z.literal(input.existing_case_id)), data);
    },
    async duplicate(id: string, original: string) {
      const body = checked(intakeDuplicate.refine(() => original !== id), { duplicate_of_id: original });
      const { data } = await client.POST("/api/v1/incidents/{incident_id}/citizen-requests/{request_id}/duplicate",
        { params: params(id), body });
      return checked(receipt(id, "DUPLICATE"), data);
    },
    async reject(id: string, reason: string) {
      const body = checked(intakeReject, { reason: reason.trim() });
      const { data } = await client.POST("/api/v1/incidents/{incident_id}/citizen-requests/{request_id}/reject",
        { params: params(id), body });
      return checked(receipt(id, "REJECTED"), data);
    },
    useQueue: () => useRows("requests", intakeRow.and(valid), (query, signal) =>
      client.GET("/api/v1/incidents/{incident_id}/citizen-requests", { params: { path, query }, signal })),
    useRequest: (id: string) => useOne("detail", id, detail, (request_id, signal) =>
      client.GET("/api/v1/incidents/{incident_id}/citizen-requests/{request_id}",
        { params: { path: { ...path, request_id } }, signal })),
  };
}
export type Intake = ReturnType<typeof intake>;
