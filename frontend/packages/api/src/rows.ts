import { useInfiniteQuery, useQuery, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { bounds, useCursorReset } from "./pages";
import { ApiError } from "./problem";

interface Page<T> { items: T[]; next_cursor: string | null }
export type Read<T> = Promise<{ data?: T }>;
export type Bounds = z.infer<typeof bounds>;

// A success body that does not match the merged contract is treated as a failure, never shown.
export function checked<T>(schema: z.ZodType, data: T | undefined): T {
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

export function uuid(value: string) {
  return z.uuid().parse(value);
}

// Paginated reads and single-row reads scoped under one cache key prefix (actor and agency).
export function scoped(base: readonly unknown[], gcTime?: number, mobile = false) {
  function useRows<T>(name: string, schema: z.ZodType, load: (query: Bounds, signal: AbortSignal) => Read<Page<T>>, enabled = true, refetchInterval?: number) {
    const queryKey = [...base, name];
    const cache = useQueryClient();
    const rows = useInfiniteQuery({
      maxPages: mobile ? 2 : undefined,
      queryKey, retry: false, gcTime, enabled, refetchInterval,
      initialPageParam: undefined as string | undefined,
      queryFn: async ({ pageParam, signal }) =>
        page(schema, (await load(bounds.parse({ cursor: pageParam }), signal)).data, pageParam),
      getNextPageParam: last => last.next_cursor,
    });
    const shifted = mobile && rows.data?.pageParams[0] !== undefined;
    useCursorReset(queryKey, rows.isFetchNextPageError || shifted, rows.error);
    return { ...rows, shifted, restart: () => cache.resetQueries({ queryKey, exact: true }) };
  }
  function useOne<T extends { id: string }>(name: string, id: string, schema: z.ZodType,
    load: (id: string, signal: AbortSignal) => Read<T>) {
    return useQuery({
      queryKey: [...base, name, id], retry: false,
      queryFn: async ({ signal }) => {
        const found = checked(schema, (await load(uuid(id), signal)).data);
        if (found.id !== id) throw new ApiError(0);
        return found;
      },
    });
  }
  return { useRows, useOne };
}
