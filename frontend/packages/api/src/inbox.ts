import { useQueryClient } from "@tanstack/react-query";
import type { Gateway } from "./client";
import { marked, notification } from "./generated/directory.gen";
import type { components } from "./generated/openapi";
import type { Scope } from "./pages";
import { checked, scoped, uuid } from "./rows";

export type Notification = components["schemas"]["Notification"];

// INC-30 and INC-31: the signed-in user's own inbox. Keys carry the actor, so an account switch never shows it.
export function inbox(client: Gateway, scope: Scope) {
  const base = [scope, "inbox"] as const;
  const { useRows } = scoped(base);
  return {
    useNotifications: (unread: boolean) => useRows<Notification>(unread ? "unread" : "all", notification,
      (query, signal) => client.GET("/api/v1/me/notifications", { params: { query: { ...query, unread_only: unread } }, signal })),
    useChanges() {
      const cache = useQueryClient();
      return () => cache.invalidateQueries({ queryKey: base });
    },
    read: async (ids: readonly string[]) => checked(marked, (await client.POST("/api/v1/me/notifications/read",
      { body: { notification_ids: ids.map(uuid) } })).data),
    // Marks only what the person has seen: everything created up to the newest shown notification.
    readUpTo: async (created_at: string) => checked(marked, (await client.POST("/api/v1/me/notifications/read",
      { body: { all_before: new Date(Date.parse(created_at) + 1).toISOString() } })).data),
  };
}
export type Inbox = ReturnType<typeof inbox>;
