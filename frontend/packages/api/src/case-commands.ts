import { z } from "zod";
import type { Gateway } from "./client";
import { caseLocation, caseNote, casePatch, casePhoto, caseProgress, caseReceipt, caseTriage, fieldReport } from "./generated/directory.gen";
import type { components } from "./generated/openapi";
import type { Command } from "./outbox";
import { checked, uuid } from "./rows";

type Model = components["schemas"];
const point = z.object({ lat: z.number().min(-90).max(90), lon: z.number().min(-180).max(180) });
const progress = caseProgress.and(z.object({ status: z.string(), transported_to_facility_id: z.uuid().nullish() })
  .refine(row => (row.status === "TRANSPORTED") === Boolean(row.transported_to_facility_id)));
const patch = casePatch.and(z.object({ location: point.nullish() })).refine(row =>
  Object.values(row).some((value: unknown) => value !== null && value !== undefined));
const event = z.union([caseNote, casePhoto, caseLocation.and(z.object({ location: point }))]);

export function casePath(incident: string, id?: string) {
  return `/api/v1/incidents/${uuid(incident)}/cases/${z.uuid().parse(id)}`;
}

function operation(schema: z.ZodType, suffix: string, send: (client: Gateway, command: Command, signal: AbortSignal) => Promise<unknown>) {
  return {
    lane: "field" as const, version: 1,
    readers: { 1: (body: unknown) => checked(schema, body) } as Record<number, (body: unknown) => unknown>,
    path: (incident: string, id?: string) => casePath(incident, id) + suffix,
    send,
  };
}

function target(command: Command, signal: AbortSignal) {
  const case_id = z.uuid().parse(command.path.split("/")[6]);
  const path = { incident_id: command.incident, case_id };
  return { signal, params: { path, header: { "Idempotency-Key": command.key } }, bodySerializer: () => command.body };
}

function receipt(command: Command, data: Model["CaseReceipt"] | undefined, logged = false) {
  return checked(caseReceipt.and(z.object({ case_id: z.literal(command.path.split("/")[6]),
    event_id: logged ? z.int().positive() : z.null().optional() })), data);
}

export const caseCommands = {
  "case.triage": operation(caseTriage, "/triage", async (client, command, signal) => {
    const { data } = await client.POST("/api/v1/incidents/{incident_id}/cases/{case_id}/triage", {
      ...target(command, signal), body: JSON.parse(command.body) as Model["SetTriage"],
    });
    return receipt(command, data);
  }),
  "case.status": operation(progress, "/status", async (client, command, signal) => {
    const { data } = await client.POST("/api/v1/incidents/{incident_id}/cases/{case_id}/status", {
      ...target(command, signal), body: JSON.parse(command.body) as Model["Progress"],
    });
    return receipt(command, data);
  }),
  "case.edit": operation(patch, "", async (client, command, signal) => {
    const { data } = await client.PATCH("/api/v1/incidents/{incident_id}/cases/{case_id}", {
      ...target(command, signal), body: JSON.parse(command.body) as Model["Patch"],
    });
    return receipt(command, data);
  }),
  "case.event": operation(event, "/events", async (client, command, signal) => {
    const { data } = await client.POST("/api/v1/incidents/{incident_id}/cases/{case_id}/events", {
      ...target(command, signal), body: JSON.parse(command.body) as Model["NoteEvent"] | Model["LocationEvent"] | Model["PhotoEvent"],
    });
    return receipt(command, data, true);
  }),
};

const report = fieldReport.and(z.object({ location: point, location_error_m: z.number().positive().max(10000),
  people_count: z.int().min(1).max(500) }));

export const createCase = {
  lane: "field" as const, version: 1,
  readers: { 1: (body: unknown) => checked(report, body) } as Record<number, (body: unknown) => unknown>,
  path: (incident: string) => `/api/v1/incidents/${uuid(incident)}/cases`,
  async send(client: Gateway, command: Command, signal: AbortSignal) {
    const { data } = await client.POST("/api/v1/incidents/{incident_id}/cases", {
      signal, params: { path: { incident_id: command.incident }, header: { "Idempotency-Key": command.key } },
      body: JSON.parse(command.body) as Model["CaseReport"], bodySerializer: () => command.body,
    });
    return checked(caseReceipt.and(z.object({ case_id: z.uuid(), event_id: z.null().optional() })), data);
  },
};

export function reportBody(command: Command) {
  if (command.operation !== "case.report" || command.version !== 1 || command.path !== createCase.path(command.incident)) return;
  try {
    return checked(report, JSON.parse(command.body) as Model["CaseReport"]);
  } catch {
    return undefined;
  }
}
