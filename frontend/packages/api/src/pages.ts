import { useEffect } from "react";
import { summary } from "./generated/summary.gen";
import { useInfiniteQuery, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import type { Gateway } from "./client";
import type { paths } from "./generated/openapi";
import { ApiError } from "./problem";

export const bounds = z.object({
  cursor: z.string().max(2048).regex(/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/).optional(),
  limit: z.number().int().min(1).max(100).default(25),
});

export interface Scope {
  channel: "web" | "mobile" | "citizen";
  actor: string;
  agency?: string;
  incident?: string;
}

type Query = NonNullable<paths["/api/v1/incidents"]["get"]["parameters"]["query"]>;
type Filters = Omit<Query, "cursor">;
export function incidentKey(scope: Scope, filters: Filters) {
  return [scope, "incidents", filters] as const;
}

export async function incidents(client: Gateway, filters: Filters, cursor?: string, signal?: AbortSignal) {
  const page = bounds.parse({ limit: filters.limit, cursor });
  const { data } = await client.GET("/api/v1/incidents", {
    params: { query: { ...filters, ...page } }, signal,
  });
  if (!data || !Array.isArray(data.items) || data.items.length > page.limit) throw new ApiError(0);
  if (!z.array(summary).safeParse(data.items).success) throw new ApiError(0);
  if (data.next_cursor !== null) {
    bounds.parse({ cursor: data.next_cursor });
    if (!data.next_cursor || cursor === data.next_cursor) throw new ApiError(0);
  }
  return data;
}

export function useIncidents(client: Gateway, scope: Scope, filters: Filters) {
  const queryKey = incidentKey(scope, filters);
  const cache = useQueryClient();
  const result = useInfiniteQuery({
    queryKey, maxPages: scope.channel === "mobile" ? 2 : undefined,
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam, signal }) => incidents(client, filters, pageParam, signal),
    getNextPageParam: page => page.next_cursor,
    retry: false,
  });
  const shifted = scope.channel === "mobile" && result.data?.pageParams[0] !== undefined;
  useCursorReset(queryKey, result.isFetchNextPageError || shifted, result.error);
  return { ...result, shifted, restart: () => cache.resetQueries({ queryKey, exact: true }) };
}

export function useCursorReset(queryKey: readonly unknown[], failed: boolean, error: unknown) {
  const cache = useQueryClient();
  useEffect(() => {
    if (failed && error instanceof ApiError && error.code === "invalid_cursor") {
      cache.resetQueries({ queryKey, exact: true }).catch((error: unknown) => {
        console.error(error instanceof ApiError ? error.key : "errors.unknown");
      });
    }
  }, [cache, queryKey, failed, error]);
}

export function useIncident(client: Gateway, scope: Scope, id: string) {
  const queryKey = [{ ...scope, incident: id }, "incident"] as const;
  const result = useInfiniteQuery({
    queryKey,
    initialPageParam: undefined as string | undefined,
    queryFn: async ({ pageParam, signal }) => {
      const { data } = await client.GET("/api/v1/incidents/{incident_id}", {
        params: { path: { incident_id: z.uuid().parse(id) }, query: bounds.parse({ cursor: pageParam }) },
        signal,
      });
      if (data?.id !== id || !summary.safeParse(data).success ||
        !Array.isArray(data.agencies) || data.agencies.length > 25) throw new ApiError(0);
      if (data.next_cursor !== null) {
        if (!data.next_cursor || pageParam === data.next_cursor) throw new ApiError(0);
        bounds.parse({ cursor: data.next_cursor });
      }
      return data;
    },
    getNextPageParam: page => page.next_cursor,
    retry: false,
  });
  useCursorReset(queryKey, result.isFetchNextPageError, result.error);
  return result;
}
