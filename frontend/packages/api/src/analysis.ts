import { z } from "zod";
import type { Gateway } from "./client";
import { jobAccepted } from "./generated/directory.gen";
import { jobRow } from "./generated/imagery.gen";
import { jobs } from "./jobs";
import type { Scope } from "./pages";
import { checked, scoped, uuid } from "./rows";

export const analysisTasks = ["DAMAGE_CLASSIFICATION", "PERSON_DETECTION", "IMAGE_EMBEDDING"] as const;
export function analysis(client: Gateway, scope: Scope, incident: string) {
  const path = { incident_id: uuid(incident) };
  const { useRows } = scoped([{ ...scope, incident }, "processing"], 0);
  const valid = jobRow.and(z.object({ incident_id: z.literal(incident), progress_pct: z.int().min(0).max(100) }));
  return {
    jobs: jobs(client, scope, incident),
    useList: () => useRows("jobs", valid, (query, signal) => client.GET("/api/v1/incidents/{incident_id}/jobs",
      { params: { path, query }, signal })),
    async queue(session: string, task: typeof analysisTasks[number], key: string, building?: string) {
      const kind = task === "IMAGE_EMBEDDING" ? "EMBED" as const : "ANALYZE" as const;
      if (building && kind !== "EMBED") throw new Error("Unexpected crop task");
      const { data } = await client.POST("/api/v1/incidents/{incident_id}/jobs", {
        params: { path, header: { "Idempotency-Key": uuid(key) } },
        body: { ...(building ? { building_id: uuid(building) } : {}), session_id: uuid(session), job_type: kind, tasks: [z.enum(analysisTasks).parse(task)] },
      });
      return { kind, id: checked(jobAccepted, data).job_id };
    },
  };
}
