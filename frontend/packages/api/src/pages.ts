import { useEffect } from "react";
import { summary } from "./generated/summary.gen";
import { useInfiniteQuery, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import type { Gateway } from "./client";
import type { paths } from "./generated/openapi";
import { ApiError } from "./problem";

const bounds = z.object({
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
  const cache = useQueryClient();
  const queryKey = incidentKey(scope, filters);
  const result = useInfiniteQuery({
    queryKey,
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam, signal }) => incidents(client, filters, pageParam, signal),
    getNextPageParam: page => page.next_cursor,
    retry: false,
  });
  useEffect(() => {
    if (result.isFetchNextPageError && result.error instanceof ApiError && result.error.code === "invalid_cursor") {
      cache.resetQueries({ queryKey, exact: true }).catch((error: unknown) => {
        console.error(error instanceof ApiError ? error.key : "errors.unknown");
      });
    }
  }, [cache, queryKey, result.isFetchNextPageError, result.error]);
  return result;
}
