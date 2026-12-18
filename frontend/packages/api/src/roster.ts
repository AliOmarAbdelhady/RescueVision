import { useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import type { Gateway } from "./client";
import { accessReceipt, accountInvitation, assignmentCandidate, grantAccess, invitationAnswer, invitationReceipt,
  revokeAccess, revokeReceipt, rosterEntry } from "./generated/directory.gen";
import type { components } from "./generated/openapi";
import { useScopeChanges } from "./lifecycle";
import type { Scope } from "./pages";
import { ApiError } from "./problem";
import { checked, scoped, uuid } from "./rows";

type Model = components["schemas"];
export type RosterEntry = Model["RosterEntry"];
export type Candidate = Model["AssignmentCandidate"];
export type Offer = Model["AccountInvitation"];
export const rosterStates = ["ACTIVE", "PENDING", "DECLINED", "REVOKED", "EXPIRED"] as const;
export interface CandidateFilter { q?: string; team_id?: string; role_code?: Candidate["role_code"]; access?: Candidate["access"] }

// Own agency staff in one incident. Keys live under the incident, so its live events refresh them.
export function roster(client: Gateway, scope: Scope, incident: string) {
  const path = { incident_id: uuid(incident) };
  const { useRows } = scoped([{ ...scope, incident }, "roster"]);
  const key = (value: string) => ({ "Idempotency-Key": uuid(value) });
  return {
    useChanges: () => useScopeChanges(scope),
    useRoster: (state: RosterEntry["state"]) => useRows("rows/" + state, rosterEntry.and(z.object({ state: z.literal(state) })),
      (query, signal) => client.GET("/api/v1/incidents/{incident_id}/assignments", { params: { path, query: { ...query, state } }, signal })),
    useCandidates: (filter: CandidateFilter) => useRows("candidates/" + JSON.stringify(filter), assignmentCandidate, (query, signal) =>
      client.GET("/api/v1/incidents/{incident_id}/assignment-candidates", { params: { path, query: { ...query, ...filter } }, signal })),
    async give(body: Model["GrantAccess"], idempotency: string) {
      const { data } = await client.POST("/api/v1/incidents/{incident_id}/assignments",
        { params: { path, header: key(idempotency) }, body: checked(grantAccess, body) });
      return checked(accessReceipt.and(z.object({ user_id: z.literal(body.user_id) })), data);
    },
    async revoke(id: string, body: Model["RevokeAccess"], idempotency: string) {
      const { data } = await client.POST("/api/v1/incidents/{incident_id}/assignments/{assignment_id}/revoke",
        { params: { path: { ...path, assignment_id: uuid(id) }, header: key(idempotency) }, body: checked(revokeAccess, body) });
      return checked(revokeReceipt.and(z.object({ id: z.literal(id) })), data);
    },
  };
}
export type Roster = ReturnType<typeof roster>;

// The account inbox of offers. It never names an incident before the person accepts.
export function offers(client: Gateway, scope: Scope) {
  const { useRows } = scoped([scope, "offers"], undefined, scope.channel === "mobile");
  return {
    useChanges() {
      const cache = useQueryClient();
      const incidents = useScopeChanges(scope);
      return async () => {
        await Promise.all([cache.invalidateQueries({ queryKey: [scope, "offers"] }), incidents()]);
      };
    },
    useOffers: () => useRows<Offer>("all", accountInvitation,
      (query, signal) => client.GET("/api/v1/me/invitations", { params: { query }, signal })),
    async answer(offer: Pick<Offer, "id" | "version" | "kind">, accept: boolean, idempotency: string) {
      const { data } = await client.POST("/api/v1/me/invitations/{invitation_id}/response", {
        params: { path: { invitation_id: uuid(offer.id) }, header: { "Idempotency-Key": uuid(idempotency) } },
        body: checked(invitationAnswer, { accept, version: offer.version }),
      });
      const receipt = checked<Model["InvitationReceipt"]>(invitationReceipt.and(z.object({
        id: z.literal(offer.id), kind: z.literal(offer.kind), accepted: z.literal(accept) })), data);
      if (accept !== (receipt.incident_id !== null)) throw new ApiError(0);
      return receipt;
    },
  };
}
export type Offers = ReturnType<typeof offers>;
export const receivesOffers = (role: string) => role === "ANALYST" || role === "FIELD_RESPONDER" || role === "COMMANDER";
