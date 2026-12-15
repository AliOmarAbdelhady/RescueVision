import type { InfiniteData, UseInfiniteQueryResult } from "@tanstack/react-query";
import { useInfiniteQuery, useQuery, useQueryClient } from "@tanstack/react-query";
import { bounds, useCursorReset } from "./pages";
import { ApiError } from "./problem";
import type { Profile } from "./account";
import type { Gateway } from "./client";
import type { components } from "./generated/openapi";

type Model = components["schemas"];
export function directory(client: Gateway, user: Profile) {
  const base = ["directory", user.id, user.agency?.id] as const;
  function useChanges() {
    const cache = useQueryClient();
    return () => cache.invalidateQueries({ queryKey: base });
  }
  function useRows<T>(name: string, load: (query: { cursor?: string; limit: number }, signal: AbortSignal) =>
    Promise<{ data?: { items: T[]; next_cursor: string | null } }>): UseInfiniteQueryResult<InfiniteData<{ items: T[]; next_cursor: string | null }>> {
    const queryKey = [...base, name];
    const rows = useInfiniteQuery({
      queryKey, retry: false,
      initialPageParam: undefined as string | undefined,
      queryFn: async ({ pageParam, signal }) => {
        const { data } = await load(bounds.parse({ cursor: pageParam }), signal);
        if (!data || !Array.isArray(data.items) || data.items.length > 25) throw new ApiError(0);
        if (data.next_cursor !== null) {
          if (!data.next_cursor || data.next_cursor === pageParam) throw new ApiError(0);
          bounds.parse({ cursor: data.next_cursor });
        }
        return data;
      },
      getNextPageParam: page => page.next_cursor,
    });
    useCursorReset(queryKey, rows.isFetchNextPageError, rows.error);
    return rows;
  }
  return {
    useChanges, useRows,
    usePeople: () => useRows("people", (query, signal) => client.GET("/api/v1/users", { params: { query }, signal })),
    useAgencies: () => useRows("agencies", (query, signal) => client.GET("/api/v1/agencies", { params: { query }, signal })),
    useAudit: () => useRows("audit", (query, signal) => client.GET("/api/v1/admin/audit-log", { params: { query }, signal })),
    useRoles: () => useQuery({
      queryKey: [...base, "roles"], retry: false,
      queryFn: async ({ signal }) => (await client.GET("/api/v1/roles", { signal })).data?.roles ?? [],
    }),
    useUser: (user_id: string) => useQuery({
      queryKey: [...base, "person", user_id], retry: false,
      queryFn: async ({ signal }) => (await client.GET("/api/v1/users/{user_id}", {
        params: { path: { user_id } }, signal,
      })).data,
    }),
    useAgency: (agency_id: string) => useQuery({
      queryKey: [...base, "agency", agency_id], retry: false,
      queryFn: async ({ signal }) => (await client.GET("/api/v1/agencies/{agency_id}", {
        params: { path: { agency_id } }, signal,
      })).data,
    }),
    create: (body: Model["AgencyCreateIn"]) => client.POST("/api/v1/admin/agencies", { body }),
    rename: (agency_id: string, body: Model["AgencyUpdateIn"]) =>
      client.PATCH("/api/v1/agencies/{agency_id}", { params: { path: { agency_id } }, body }),
    invite: (body: Model["InviteIn"]) => client.POST("/api/v1/users", { body }),
    edit: (user_id: string, body: Model["UserUpdateIn"]) =>
      client.PATCH("/api/v1/users/{user_id}", { params: { path: { user_id } }, body }),
    resend: (user_id: string) => client.POST("/api/v1/users/{user_id}/invitation", { params: { path: { user_id } } }),
    suspend: (user_id: string) => client.POST("/api/v1/users/{user_id}/suspend", { params: { path: { user_id } } }),
    activate: (user_id: string) => client.POST("/api/v1/users/{user_id}/reactivate", { params: { path: { user_id } } }),
  };
}
export type Directory = ReturnType<typeof directory>;
