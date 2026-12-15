import type { Gateway } from "./client";
import { citizenRequest } from "./generated/directory.gen";
import { scoped } from "./rows";

// The caller owns a new QueryClient for this verified profile only.
export function citizenRequests(client: Gateway, generation: number) {
  const { useRows, useOne } = scoped(["citizen", generation, "requests"], 0, true);
  return {
    useRequests: () => useRows("list", citizenRequest, (query, signal) =>
      client.GET("/api/v1/citizen/requests", { params: { query }, signal })),
    useRequest: (id: string) => useOne("detail", id, citizenRequest, (request_id, signal) =>
      client.GET("/api/v1/citizen/requests/{request_id}", { params: { path: { request_id } }, signal })),
  };
}
