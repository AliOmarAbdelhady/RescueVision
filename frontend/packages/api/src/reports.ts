import { jobs } from "./jobs";
import { destination, signedFile } from "./objects";
import { reportAccepted, reportDownload } from "./generated/reports.gen";
import { directory } from "./directory";
import type { Profile } from "./account";
import { reportShare } from "./generated/reports.gen";
import type { components } from "./generated/openapi";
import { approveReport, reportCreate, reportEdit, returnReport } from "./generated/reports.gen";
import { useScopeChanges } from "./lifecycle";
import { ApiError } from "./problem";
import { checked } from "./rows";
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

type Model = components["schemas"];
export type Report = Model["ReportDetail"];
export const recipients = z.array(z.uuid()).min(1).max(20).refine(ids => new Set(ids).size === ids.length);
export function reports(client: Gateway, scope: Scope, incident: string) {
  const path = { incident_id: uuid(incident) };
  const summary = reportSummary.and(z.object({ incident_id: z.literal(incident) }));
  const detail = reportDetail.and(summary).and(z.object({ stats_snapshot: snapshot }));
  const { useRows, useOne } = scoped([{ ...scope, incident }, "reports"], 0);
  const target = (id: string) => ({ path: { ...path, report_id: uuid(id) } });
  const mutation = (row: Report) => ({ ...target(row.id), header: { "X-Report-Revision": row.revision } });
  const result = (row: Report, status: Report["status"], data?: Report) =>
    checked(detail.and(z.object({ id: z.literal(row.id), status: z.literal(status), pdf_ready: z.literal(false) })), data);
  return {
    jobs: jobs(client, scope, incident),
    async enqueue(id: string, locale: "ar" | "en", key: string) {
      const { data } = await client.POST("/api/v1/incidents/{incident_id}/reports/{report_id}/export-pdf", {
        params: { ...target(id), header: { "Idempotency-Key": uuid(key) } }, body: { locale },
      });
      return checked(reportAccepted, data).job_id;
    },
    async pdf(id: string, origin: string, signal: AbortSignal) {
      const start = Date.now();
      const { data } = await client.GET("/api/v1/incidents/{incident_id}/reports/{report_id}/pdf", {
        params: target(id), signal, cache: "no-store",
      });
      const grant = checked(reportDownload.and(z.object({ expires_in: z.int().positive().max(60) })), data);
      const url = destination(origin, grant.download_url);
      const [, bucket, ...parts] = url.pathname.split("/");
      if (!bucket || parts.length !== 5 || parts.slice(0, 4).join("/") !== `incidents/${incident}/reports/${id}` ||
          !parts[4]?.endsWith(".pdf") || !z.uuid().safeParse(parts[4].slice(0, -4)).success ||
          Number(url.searchParams.get("X-Amz-Expires")) > grant.expires_in) throw new ApiError(0);
      const file = await signedFile(url, start, 32, signal, fetch);
      if (file.type !== "application/pdf") throw new ApiError(0);
      return file;
    },
    useChanges: () => useScopeChanges(scope),
    async create(input: Model["ReportCreate"]) {
      const { data } = await client.POST("/api/v1/incidents/{incident_id}/reports", {
        params: { path }, body: checked(reportCreate, input),
      });
      return checked(detail.and(z.object({ status: z.literal("DRAFT"), report_type: z.literal(input.report_type) })), data);
    },
    async recheck(row: Report, signal: AbortSignal) {
      const { data } = await client.GET("/api/v1/incidents/{incident_id}/reports/{report_id}", {
        params: target(row.id), signal, cache: "no-store",
      });
      signal.throwIfAborted();
      const fresh = checked(detail, data);
      if (JSON.stringify(fresh) !== JSON.stringify(row)) throw new ApiError(409, "report_transition_invalid");
    },
    async edit(row: Report, input: Model["ReportEdit"]) {
      const { data } = await client.PATCH("/api/v1/incidents/{incident_id}/reports/{report_id}", {
        params: mutation(row), body: checked(reportEdit, input),
      });
      return result(row, "DRAFT", data);
    },
    async submit(row: Report) {
      const { data } = await client.POST("/api/v1/incidents/{incident_id}/reports/{report_id}/submit", { params: mutation(row) });
      return result(row, "PENDING_APPROVAL", data);
    },
    async sendBack(row: Report, review_note: string) {
      const { data } = await client.POST("/api/v1/incidents/{incident_id}/reports/{report_id}/return", {
        params: mutation(row), body: checked(returnReport, { review_note }),
      });
      return result(row, "DRAFT", data);
    },
    useAgencies: (actor: Profile) => directory(client, actor).useAgencies(),
    async publish(row: Report) {
      const { data } = await client.POST("/api/v1/incidents/{incident_id}/reports/{report_id}/publish", { params: mutation(row) });
      return result(row, "PUBLISHED", data);
    },
    async share(row: Report, ids: string[]) {
      const body = checked(reportShare, { agency_ids: recipients.parse(ids) });
      const { data } = await client.POST("/api/v1/incidents/{incident_id}/reports/{report_id}/shares", {
        params: mutation(row), body,
      });
      return checked(detail.and(z.object({ id: z.literal(row.id), status: z.literal("PUBLISHED"),
        shares: z.array(z.uuid()).refine(list => ids.every(id => list.includes(id))),
      })), data);
    },
    async approve(row: Report, review_note?: string) {
      const { data } = await client.POST("/api/v1/incidents/{incident_id}/reports/{report_id}/approve", {
        params: mutation(row), body: checked(approveReport, { review_note }),
      });
      return result(row, "APPROVED", data);
    },
    useList: () => useRows("list", summary, (query, signal) =>
      client.GET("/api/v1/incidents/{incident_id}/reports", { params: { path, query }, signal })),
    useDetail: (id: string) => useOne("detail", id, detail, (report_id, signal) =>
      client.GET("/api/v1/incidents/{incident_id}/reports/{report_id}", { params: { path: { ...path, report_id } }, signal })),
  };
}
export type Reports = ReturnType<typeof reports>;

// RP-14 uses the recipient agency scope. Never enumerate incidents to discover shares.
export function useSharedReports(client: Gateway, scope: Scope) {
  const { useRows } = scoped([scope, "sharedReports"], 0);
  return useRows("published", reportSummary.and(z.object({ status: z.literal("PUBLISHED") })),
    (query, signal) => client.GET("/api/v1/reports/shared", { params: { query }, signal }));
}
