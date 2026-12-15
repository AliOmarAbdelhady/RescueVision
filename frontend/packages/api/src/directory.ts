import { useInfiniteQuery, useQuery, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { bounds, useCursorReset } from "./pages";
import { ApiError } from "./problem";
import type { Profile } from "./account";
import type { Gateway } from "./client";
import { agency, agencySummary, audit, person, role } from "./generated/directory.gen";
import type { components } from "./generated/openapi";

type Model = components["schemas"];
interface Page<T> { items: T[]; next_cursor: string | null }
type Read<T> = Promise<{ data?: T }>;

// A success body that does not match the merged contract is treated as a failure, never shown.
function checked<T>(schema: z.ZodType, data: T | undefined): T {
  if (data === undefined || !schema.safeParse(data).success) throw new ApiError(0);
  return data;
}
function page<T>(schema: z.ZodType, data: Page<T> | undefined, cursor: string | undefined) {
  const body = checked(z.object({ items: z.array(schema).max(25), next_cursor: z.string().nullable() }), data);
  if (body.next_cursor !== null) {
    if (body.next_cursor === cursor || !bounds.safeParse({ cursor: body.next_cursor }).success) throw new ApiError(0);
  }
  return body;
}
const invited = z.object({ user: person, invitation_queued: z.boolean() });
const reactivated = z.object({ user: person, invitation_queued: z.boolean().nullable() });
const suspended = z.object({ user: person, sessions_ended: z.number().int().min(0) });
const roles = z.object({ roles: z.array(role).max(100) });

export function directory(client: Gateway, user: Profile) {
  const base = ["directory", user.id, user.agency?.id ?? null] as const;
  function useRows<T>(name: string, schema: z.ZodType,
    load: (query: z.infer<typeof bounds>, signal: AbortSignal) => Read<Page<T>>) {
    const queryKey = [...base, name];
    const rows = useInfiniteQuery({
      queryKey, retry: false,
      initialPageParam: undefined as string | undefined,
      queryFn: async ({ pageParam, signal }) =>
        page(schema, (await load(bounds.parse({ cursor: pageParam }), signal)).data, pageParam),
      getNextPageParam: last => last.next_cursor,
    });
    useCursorReset(queryKey, rows.isFetchNextPageError, rows.error);
    return rows;
  }
  function useOne<T extends { id: string }>(name: string, id: string, schema: z.ZodType, load: (id: string, signal: AbortSignal) => Read<T>) {
    return useQuery({
      queryKey: [...base, name, id], retry: false,
      queryFn: async ({ signal }) => {
        const found = checked(schema, (await load(z.uuid().parse(id), signal)).data);
        if (found.id !== id) throw new ApiError(0);
        return found;
      },
    });
  }
  const path = (user_id: string) => ({ params: { path: { user_id: z.uuid().parse(user_id) } } });
  return {
    useChanges() {
      const cache = useQueryClient();
      return () => cache.invalidateQueries({ queryKey: base });
    },
    usePeople: () => useRows("people", person, (query, signal) => client.GET("/api/v1/users", { params: { query }, signal })),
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
      "/api/v1/agencies/{agency_id}", { params: { path: { agency_id: z.uuid().parse(agency_id) } }, body })).data),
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
