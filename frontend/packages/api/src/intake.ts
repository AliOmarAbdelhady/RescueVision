import { z } from "zod";
import type { Gateway } from "./client";
import { intakeDetail, intakeRow } from "./generated/directory.gen";
import type { Scope } from "./pages";
import { scoped, uuid } from "./rows";

export function intake(client: Gateway, scope: Scope, incident: string) {
  const path = { incident_id: uuid(incident) };
  const { useOne, useRows } = scoped([{ ...scope, incident }, "intake"]);
  const valid = z.object({
    location: z.object({ lat: z.number().min(-90).max(90), lon: z.number().min(-180).max(180) }),
    people_count: z.int().positive().max(500).nullable(),
    location_accuracy_m: z.number().nonnegative().nullable(),
  });
  const detail = intakeDetail.and(valid).and(z.object({
    candidates: z.array(z.uuid()).max(10), media_ids: z.array(z.uuid()).max(5),
  }));
  return {
    useQueue: () => useRows("requests", intakeRow.and(valid), (query, signal) =>
      client.GET("/api/v1/incidents/{incident_id}/citizen-requests", { params: { path, query }, signal })),
    useRequest: (id: string) => useOne("detail", id, detail, (request_id, signal) =>
      client.GET("/api/v1/incidents/{incident_id}/citizen-requests/{request_id}",
        { params: { path: { ...path, request_id } }, signal })),
  };
}
export type Intake = ReturnType<typeof intake>;
