import { useQuery, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { checked, scoped, uuid } from "./rows";
import type { Profile } from "./account";
import type { Gateway } from "./client";
import { agency, agencySummary, audit, person, role } from "./generated/directory.gen";
import type { components } from "./generated/openapi";

type Model = components["schemas"];
const invited = z.object({ user: person, invitation_queued: z.boolean() });
const reactivated = z.object({ user: person, invitation_queued: z.boolean().nullable() });
const suspended = z.object({ user: person, sessions_ended: z.number().int().min(0) });
const roles = z.object({ roles: z.array(role).max(100) });

export function directory(client: Gateway, user: Profile) {
  const base = ["directory", user.id, user.agency?.id ?? null] as const;
  const { useRows, useOne } = scoped(base);
  const path = (user_id: string) => ({ params: { path: { user_id: uuid(user_id) } } });
  // An agency administrator manages their own people, not the partners a shared incident makes readable.
  const own = user.agency ? { agency_id: user.agency.id } : {};
  return {
    useChanges() {
      const cache = useQueryClient();
      return () => cache.invalidateQueries({ queryKey: base });
    },
    usePeople: () => useRows("people", person, (query, signal) => client.GET("/api/v1/users", { params: { query: { ...query, ...own } }, signal })),
    useAgencies: () => useRows("agencies", agencySummary,
      (query, signal) => client.GET("/api/v1/agencies", { params: { query }, signal })),
    useAudit: () => useRows("audit", audit,
      (query, signal) => client.GET("/api/v1/admin/audit-log", { params: { query }, signal })),
    useRoles: () => useQuery({
      queryKey: [...base, "roles"], retry: false,
      queryFn: async ({ signal }) => checked(roles, (await client.GET("/api/v1/roles", { signal })).data).roles,
    }),
    useUser: (id: string) => useOne("person", id, person, (user_id, signal) =>
      client.GET("/api/v1/users/{user_id}", { params: { path: { user_id } }, signal })),
    useAgency: (id: string) => useOne("agency", id, agency, (agency_id, signal) =>
      client.GET("/api/v1/agencies/{agency_id}", { params: { path: { agency_id } }, signal })),
    create: async (body: Model["AgencyCreateIn"]) =>
      checked(agency, (await client.POST("/api/v1/admin/agencies", { body })).data),
    update: async (agency_id: string, body: Model["AgencyUpdateIn"]) => checked(agency, (await client.PATCH(
      "/api/v1/agencies/{agency_id}", { params: { path: { agency_id: uuid(agency_id) } }, body })).data),
    invite: async (body: Model["InviteIn"]) => checked(invited, (await client.POST("/api/v1/users", { body })).data),
    edit: async (user_id: string, body: Model["UserUpdateIn"]) =>
      checked(person, (await client.PATCH("/api/v1/users/{user_id}", { ...path(user_id), body })).data),
    resend: async (user_id: string) =>
      checked(invited, (await client.POST("/api/v1/users/{user_id}/invitation", path(user_id))).data),
    suspend: async (user_id: string) =>
      checked(suspended, (await client.POST("/api/v1/users/{user_id}/suspend", path(user_id))).data),
    reactivate: async (user_id: string) =>
      checked(reactivated, (await client.POST("/api/v1/users/{user_id}/reactivate", path(user_id))).data),
  };
}
export type Directory = ReturnType<typeof directory>;
