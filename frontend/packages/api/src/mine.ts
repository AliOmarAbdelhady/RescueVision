import type { Gateway } from "./client";
import { mission } from "./generated/directory.gen";
import type { Scope } from "./pages";
import { scoped } from "./rows";

// INC-14 lists the responder’s missions. INC-21 goes through the persistent field queue.
export function mine(client: Gateway, scope: Scope) {
  const { useRows } = scoped([scope, "mine"], undefined, scope.channel === "mobile");
  return {
    useMine: () => useRows("all", mission, (query, signal) => client.GET("/api/v1/me/missions", { params: { query }, signal })),
  };
}
export type Mine = ReturnType<typeof mine>;
