import { z } from "zod";
import type { Gateway } from "./client";
import { reportDetail, reportSummary } from "./generated/reports.gen";
import type { Scope } from "./pages";
import { scoped, uuid } from "./rows";

const count = z.int().nonnegative();
const grade = z.enum(["NO_DAMAGE", "MINOR", "MAJOR", "DESTROYED", "UNCLASSIFIED"]);
const amount = z.number().min(0).max(Number.MAX_SAFE_INTEGER / 100);
export const snapshot = z.object({
  locale: z.enum(["ar", "en"]), buildings: count, confirmed: count, pending: count, coverage_gaps: count,
  cases: count, mission_id: z.uuid().nullable(), mission_status: z.enum(["PLANNED", "ASSIGNED", "IN_PROGRESS", "COMPLETED", "CANCELLED"]).nullable(),
  grades: z.partialRecord(grade, count),
  costs: z.array(z.object({ currency: z.string().regex(/^[A-Z]{3}$/), low: amount, high: amount })
    .refine(r => r.low <= r.high)).max(17576),
  models: z.array(z.object({ name: z.string(), version: z.string() })).max(100),
}).refine(row => row.confirmed <= row.buildings && row.pending <= row.buildings &&
  Object.values(row.grades).reduce((sum, n) => sum + n, 0) === row.buildings &&
  (row.grades.UNCLASSIFIED ?? 0) === row.coverage_gaps);

export function reports(client: Gateway, scope: Scope, incident: string) {
  const path = { incident_id: uuid(incident) };
  const summary = reportSummary.and(z.object({ incident_id: z.literal(incident) }));
  const detail = reportDetail.and(summary).and(z.object({ stats_snapshot: snapshot }));
  const { useRows, useOne } = scoped([{ ...scope, incident }, "reports"], 0);
  return {
    useList: () => useRows("list", summary, (query, signal) =>
      client.GET("/api/v1/incidents/{incident_id}/reports", { params: { path, query }, signal })),
    useDetail: (id: string) => useOne("detail", id, detail, (report_id, signal) =>
      client.GET("/api/v1/incidents/{incident_id}/reports/{report_id}", { params: { path: { ...path, report_id } }, signal })),
  };
}
export type Reports = ReturnType<typeof reports>;
