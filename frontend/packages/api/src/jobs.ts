import { useQuery } from "@tanstack/react-query";
import { z } from "zod";
import { jobAccepted, jobDetail } from "./generated/directory.gen";
import type { components } from "./generated/openapi";
import type { Gateway } from "./client";
import type { Scope } from "./pages";
import { checked, uuid } from "./rows";

type Job = components["schemas"]["JobDetail"];

export function jobs(client: Gateway, scope: Scope, incident: string) {
  const path = (id: string) => ({ incident_id: uuid(incident), job_id: uuid(id) });
  return {
    useJob(id: string, kind: Job["job_type"], previous?: string) {
      return useQuery({
        queryKey: [{ ...scope, incident }, "jobs", id, kind, previous], retry: false,
        queryFn: async ({ signal }) => {
          const response = await client.GET("/api/v1/incidents/{incident_id}/jobs/{job_id}", {
            params: { path: path(id) }, signal,
          });
          return checked(jobDetail.and(z.object({
            id: z.literal(id), incident_id: z.literal(incident), job_type: z.literal(kind),
            progress_pct: z.int().min(0).max(100), error_code: z.string().max(128).nullable(),
            retried_from_job_id: previous ? z.literal(previous) : z.uuid().nullable(),
          })), response.data);
        },
        refetchInterval: ({ state }) => {
          if (state.error || !state.data || !["RUNNING", "QUEUED"].includes(state.data.status)) return false;
          return Math.min(30000, 1000 * 2 ** Math.min(state.dataUpdateCount, 5));
        },
        refetchIntervalInBackground: false, refetchOnWindowFocus: "always",
      });
    },
    async retry(id: string, key: string) {
      const result = await client.POST("/api/v1/incidents/{incident_id}/jobs/{job_id}/retry", {
        params: { path: path(id), header: { "Idempotency-Key": uuid(key) } },
      });
      return checked(jobAccepted.and(z.object({ job_id: z.uuid().refine(value => value !== id) })), result.data).job_id;
    },
  };
}
export type Jobs = ReturnType<typeof jobs>;
