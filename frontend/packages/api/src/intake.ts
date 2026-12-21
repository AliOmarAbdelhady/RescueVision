import { useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import type { Profile } from "./account";
import type { Gateway } from "./client";
import { useScopeChanges } from "./lifecycle";
import type { components } from "./generated/openapi";
import {
  citizenRequest, citizenStanding, citizenUnblock, intakeDecision, intakeDetail, intakeDuplicate,
  intakeHazard, intakeLink, intakeNew, intakeReject, intakeRoadObservation, intakeRow,
  unmatchedAssign, unmatchedReject, unmatchedRequest, unmatchedTriaged,
} from "./generated/directory.gen";
import type { Scope } from "./pages";
import { checked, scoped, uuid } from "./rows";

const valid = z.object({
  location: z.object({ lat: z.number().min(-90).max(90), lon: z.number().min(-180).max(180) }),
  people_count: z.int().positive().max(500).nullable(),
  location_accuracy_m: z.number().nonnegative().nullable(),
});

type VerifyInput =
  | components["schemas"]["NewCase"]
  | components["schemas"]["LinkCase"]
  | components["schemas"]["AsHazard"]
  | components["schemas"]["AsRoadObservation"];

export function intake(client: Gateway, scope: Scope, incident: string) {
  const path = { incident_id: uuid(incident) };
  const { useOne, useRows } = scoped([{ ...scope, incident }, "intake"]);
  const detail = intakeDetail.and(valid).and(z.object({
    candidates: z.array(z.uuid()).max(10), media_ids: z.array(z.uuid()).max(5),
  }));
  const params = (id: string) => ({ path: { ...path, request_id: uuid(id) } });
  const receipt = (id: string, status: string, case_id: z.ZodType = z.null().optional()) =>
    intakeDecision.and(z.object({ request_id: z.literal(id), status: z.literal(status), case_id }));
  return {
    useChanges: () => useScopeChanges(scope),
    async verify(id: string, input: VerifyInput) {
      const body = checked(z.union([intakeNew, intakeLink, intakeHazard, intakeRoadObservation]), input);
      const { data } = await client.POST("/api/v1/incidents/{incident_id}/citizen-requests/{request_id}/verify",
        { params: params(id), body });
      if (input.outcome === "NEW_CASE") return checked(receipt(id, "CONVERTED", z.uuid()), data);
      if (input.outcome === "LINK_CASE") return checked(receipt(id, "VERIFIED", z.literal(input.existing_case_id)), data);
      if (input.outcome === "HAZARD") {
        return checked(intakeDecision.and(z.object({ request_id: z.literal(id), status: z.literal("CONVERTED"), hazard_id: z.uuid() })), data);
      }
      return checked(intakeDecision.and(z.object({ request_id: z.literal(id), status: z.literal("CONVERTED"), observation_id: z.int().positive() })), data);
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

export function citizenAdmin(client: Gateway, user: Profile) {
  const base = ["citizen-admin", user.id] as const;
  const { useRows } = scoped(base, 0);
  return {
    useChanges() {
      const cache = useQueryClient();
      return () => cache.invalidateQueries({ queryKey: base });
    },
    useUnmatched: () => useRows("unmatched", unmatchedRequest.and(valid), (query, signal) =>
      client.GET("/api/v1/admin/citizen-requests/unmatched", { params: { query }, signal })),
    async triage(id: string, input: components["schemas"]["AssignIncident"] | components["schemas"]["RejectUnmatched"]) {
      const body = checked(z.union([unmatchedAssign, unmatchedReject]), input);
      const { data } = await client.POST("/api/v1/admin/citizen-requests/{request_id}/triage", {
        params: { path: { request_id: uuid(id) } }, body,
      });
      return checked(unmatchedTriaged.and(z.object({ request_id: z.literal(id) })), data);
    },
    useCitizenRequests: (citizenId: string) => useRows("citizen/" + uuid(citizenId), citizenRequest, (query, signal) =>
      client.GET("/api/v1/admin/citizens/{citizen_id}/requests", { params: { path: { citizen_id: uuid(citizenId) }, query }, signal })),
    async block(citizenId: string, reason: string) {
      const body = checked(intakeReject, { reason: reason.trim() });
      const { data } = await client.POST("/api/v1/admin/citizens/{citizen_id}/block", {
        params: { path: { citizen_id: uuid(citizenId) } }, body,
      });
      return checked(citizenStanding.and(z.object({ citizen_id: z.literal(citizenId), is_blocked: z.literal(true) })), data);
    },
    async unblock(citizenId: string, reason?: string | null) {
      const trimmed = reason?.trim();
      const body = checked(citizenUnblock, { reason: trimmed !== undefined && trimmed.length > 0 ? trimmed : null });
      const { data } = await client.POST("/api/v1/admin/citizens/{citizen_id}/unblock", {
        params: { path: { citizen_id: uuid(citizenId) } }, body,
      });
      return checked(citizenStanding.and(z.object({ citizen_id: z.literal(citizenId), is_blocked: z.literal(false) })), data);
    },
  };
}
export type CitizenAdmin = ReturnType<typeof citizenAdmin>;
