import { citizenMedia } from "./media";
import type { ObjectFetch } from "./objects";
import { submitOnline, type Outbox } from "./outbox";
import { useEffect } from "react";
import { useQueryClient, type InfiniteData } from "@tanstack/react-query";
import type { components } from "./generated/openapi";
import type { Gateway } from "./client";
import { citizenRequest } from "./generated/directory.gen";
import { scoped } from "./rows";

// The caller owns a new QueryClient for this verified profile only.
export function citizenRequests(client: Gateway, generation: number, proof: () => string) {
  type Page = components["schemas"]["Page_HelpRequest_"];
  const base = ["citizen", generation, "requests"] as const;
  const list = [...base, "list"];
  const { useRows, useOne } = scoped(base, 0, true);
  return {
    photos: (origin: string, send: ObjectFetch = fetch) => citizenMedia(client, proof, origin, send),
    submitOnline: (body: components["schemas"]["Help"], key: string, signal: AbortSignal) =>
      submitOnline(client, body, key, signal),
    async saved(box: Outbox) {
      const rows = await box.list("citizen." + proof());
      proof();
      return rows.find(row => row.state !== "confirmed") ?? rows[0];
    },
    async submit(box: Outbox, body: components["schemas"]["Help"], signal: AbortSignal) {
      const id = await box.enqueue("citizen." + proof(), "citizen.help", "", body);
      return box.sendHelp(client, proof(), id, signal);
    },
    async resend(box: Outbox, id: string, signal: AbortSignal) {
      await box.retry("citizen." + proof(), id);
      return box.sendHelp(client, proof(), id, signal);
    },
    discard: (box: Outbox, id: string) => box.discard("citizen." + proof(), id),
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
