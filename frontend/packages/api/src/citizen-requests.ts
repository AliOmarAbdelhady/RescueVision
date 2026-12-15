import { useEffect } from "react";
import { useQueryClient, type InfiniteData } from "@tanstack/react-query";
import type { components } from "./generated/openapi";
import type { Gateway } from "./client";
import { citizenRequest } from "./generated/directory.gen";
import { scoped } from "./rows";

// The caller owns a new QueryClient for this verified profile only.
export function citizenRequests(client: Gateway, generation: number) {
  type Page = components["schemas"]["Page_HelpRequest_"];
  const base = ["citizen", generation, "requests"] as const;
  const list = [...base, "list"];
  const { useRows, useOne } = scoped(base, 0, true);
  return {
    useRequests: () => useRows("list", citizenRequest, (query, signal) =>
      client.GET("/api/v1/citizen/requests", { params: { query }, signal })),
    useRequest(id: string) {
      const cache = useQueryClient();
      const query = useOne("detail", id, citizenRequest, (request_id, signal) =>
        client.GET("/api/v1/citizen/requests/{request_id}", { params: { path: { request_id } }, signal }));
      const detail = query.isSuccess ? query.data : undefined;
      useEffect(() => {
        if (!detail) return;
        const updatedAt = cache.getQueryState(list)?.dataUpdatedAt;
        if (updatedAt === undefined || updatedAt > query.dataUpdatedAt) return;
        // Preserve list freshness and pagination while replacing only the validated row.
        cache.setQueryData<InfiniteData<Page>>(list, current => current && ({
          ...current, pages: current.pages.map(page => ({
            ...page, items: page.items.map(item => item.id === detail.id ? detail : item),
          })),
        }), { updatedAt });
      }, [cache, detail, query.dataUpdatedAt]);
      return query;
    },
  };
}
