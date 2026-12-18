import { caseCommands, casePath, createCase } from "./case-commands";
import { problems, type ProblemCode } from "@rescuevision/contracts";
import { z } from "zod";
import type { Gateway } from "./client";
import { citizenHelp, citizenHelpReceipt, positionBatch, positionReceipt, raiseAlert, receipt, sosReceipt } from "./generated/directory.gen";
import type { components } from "./generated/openapi";
import { ApiError } from "./problem";
import { checked, uuid } from "./rows";

// Saved field commands (M2–M5, B5). The store is any SQLite connection; the mobile
// service adapts expo-sqlite and tests use node:sqlite, so the same SQL runs in both.
export type Value = string | number | null;
export interface Sql {
  exec(source: string): Promise<void>;
  run(source: string, params: readonly Value[]): Promise<number>;
  all<T>(source: string, params: readonly Value[]): Promise<T[]>;
}
export interface Database extends Sql {
  transaction(work: (sql: Sql) => Promise<void>): Promise<void>;
}

export type Lane = "sos" | "field" | "citizen";
export type State = "queued" | "sending" | "unconfirmed" | "confirmed" | "review" | "expired";
export interface Command {
  id: string; actor: string; lane: Lane; incident: string; operation: string; version: number;
  path: string; body: string; key: string; queued_at: number; expires_at: number;
  attempts: number; lease_until: number | null; next_at: number; last_error: string | null;
  state: State; receipt: string | null;
}
export type Drain = "idle" | "waiting" | "paused";

const day = 86_400_000;
export const limits = { citizen: 1, field: 180, sos: 20, bytes: 16_384, attempts: 8, lease: 30_000, skew: 300_000 } as const;
const schema = 1;
const replayable = "('queued','unconfirmed')";
const open = "('queued','sending','unconfirmed','review')";
const retryable: readonly (string | null)[] = ["retry_limit", "clock_rollback"];

// Bounds the generated schema cannot express (its Point uses ge and le).
const point = z.object({ lat: z.number().min(-90).max(90), lon: z.number().min(-180).max(180) });
const sos = (body: unknown) => {
  const value = raiseAlert.parse(body) as { location: unknown };
  point.parse(value.location);
  return value;
};

function positions(body: unknown) {
  const batch = positionBatch.parse(body) as components["schemas"]["Batch"];
  for (const fix of batch.positions) {
    point.parse(fix.geom);
    z.iso.datetime({ offset: true }).parse(fix.recorded_at);
  }
  return batch;
}

const progress = z.strictObject({ status: z.enum(["IN_PROGRESS", "COMPLETED"]), note: z.string().trim().min(3).max(500).nullable() });
function missionPath(incident: string, mission?: string) {
  return `/api/v1/incidents/${uuid(incident)}/missions/${z.uuid().parse(mission)}`;
}

function statusPath(incident: string, mission?: string) {
  return missionPath(incident, mission) + "/status";
}

const answer = z.strictObject({
  response: z.enum(["ACCEPTED", "DECLINED"]), note: z.string().trim().min(1).max(300).nullable(),
}).refine(value => value.response === "DECLINED" || value.note === null);

function answerPath(incident: string, mission?: string, assignment?: string) {
  return `${missionPath(incident, mission)}/assignments/${z.uuid().parse(assignment)}/respond`;
}

function missionId(path: string) {
  return z.uuid().parse(path.split("/")[6]);
}

function assignmentId(path: string) {
  return z.uuid().parse(path.split("/")[8]);
}

// Replay allowlist. Each operation keeps a reader for every payload version it ever saved.
const help = citizenHelp.and(z.object({ location: point }));
function sendCitizenHelp(client: Gateway, body: string, key: string, signal: AbortSignal) {
  return client.POST("/api/v1/citizen/requests", {
    signal, params: { header: { "Idempotency-Key": uuid(key) } },
    body: JSON.parse(body) as components["schemas"]["Help"], bodySerializer: () => body,
  }).then(({ data }) => checked(citizenHelpReceipt, data));
}

export function submitOnline(client: Gateway, body: components["schemas"]["Help"], key: string, signal: AbortSignal) {
  return sendCitizenHelp(client, JSON.stringify(checked(help, body)), key, signal);
}

const operations = {
  ...caseCommands,
  "case.report": createCase,
  "citizen.help": {
    lane: "citizen", version: 1, readers: { 1: (body: unknown) => checked(help, body) } as Record<number, (body: unknown) => unknown>,
    path: () => "/api/v1/citizen/requests",
    async send(client: Gateway, command: Command, signal: AbortSignal) {
      return sendCitizenHelp(client, command.body, command.key, signal);
    },
  },
  "assignments.respond": {
    lane: "field", version: 1, readers: { 1: (body: unknown) => answer.parse(body) } as Record<number, (body: unknown) => unknown>,
    path: answerPath,
    async send(client: Gateway, command: Command, signal: AbortSignal) {
      const mission_id = missionId(command.path);
      const assignment_id = assignmentId(command.path);
      const body = answer.parse(JSON.parse(command.body));
      const { data } = await client.POST("/api/v1/incidents/{incident_id}/missions/{mission_id}/assignments/{assignment_id}/respond", {
        signal, params: { path: { incident_id: command.incident, mission_id, assignment_id }, header: { "Idempotency-Key": command.key } },
        body, bodySerializer: () => command.body,
      });
      return checked(receipt.and(z.object({ mission_id: z.literal(mission_id), assignment_id: z.literal(assignment_id),
        response: z.literal(body.response) })), data);
    },
  },
  "mission.status": {
    lane: "field", version: 1, readers: { 1: (body: unknown) => progress.parse(body) } as Record<number, (body: unknown) => unknown>,
    path: statusPath,
    async send(client: Gateway, command: Command, signal: AbortSignal) {
      const mission_id = missionId(command.path);
      const body = progress.parse(JSON.parse(command.body));
      const { data } = await client.POST("/api/v1/incidents/{incident_id}/missions/{mission_id}/status", {
        signal, params: { path: { incident_id: command.incident, mission_id }, header: { "Idempotency-Key": command.key } },
        body, bodySerializer: () => command.body,
      });
      return checked(receipt.and(z.object({ mission_id: z.literal(mission_id), status: z.literal(body.status) })), data);
    },
  },
  "positions.submit": {
    lane: "field", version: 1, readers: { 1: positions } as Record<number, (body: unknown) => unknown>,
    path: (incident: string) => `/api/v1/incidents/${incident}/positions`,
    async send(client: Gateway, command: Command, signal: AbortSignal) {
      const batch = positions(JSON.parse(command.body));
      const { data } = await client.POST("/api/v1/incidents/{incident_id}/positions", {
        signal, params: { path: { incident_id: command.incident }, header: { "Idempotency-Key": command.key } },
        body: batch, bodySerializer: () => command.body,
      });
      const receipt = checked(positionReceipt, data);
      if (receipt.accepted !== batch.positions.length) throw new ApiError(0);
      return receipt;
    },
  },
  "sos.raise": {
    lane: "sos", version: 1, readers: { 1: sos } as Record<number, (body: unknown) => unknown>,
    path: (incident: string) => `/api/v1/incidents/${incident}/sos`,
    async send(client: Gateway, command: Command, signal: AbortSignal) {
      const { data } = await client.POST("/api/v1/incidents/{incident_id}/sos", {
        signal, params: { path: { incident_id: command.incident }, header: { "Idempotency-Key": command.key } },
        body: JSON.parse(command.body) as components["schemas"]["RaiseAlert"], bodySerializer: () => command.body,
      });
      return checked(sosReceipt, data);
    },
  },
} as const;
export type Operation = keyof typeof operations;

function readable(command: Command) {
  const spec = (operations as Record<string, (typeof operations)[Operation] | undefined>)[command.operation];
  const reader = spec?.readers[command.version];
  if (!reader || spec.lane !== command.lane) return false;
  try {
    const assignment = command.operation === "assignments.respond" ? assignmentId(command.path) : undefined;
    const resource = assignment || command.operation === "mission.status" || Object.hasOwn(caseCommands, command.operation)
      ? z.uuid().parse(command.path.split("/")[6]) : undefined;
    if (spec.path(command.incident, resource, assignment) !== command.path) return false;
    reader(JSON.parse(command.body));
    return true;
  } catch {
    return false;
  }
}

export class OutboxError extends Error {
  constructor(readonly code: "outbox_full" | "outbox_too_large" | "outbox_unknown_operation" | "mission_pending") {
    super(code);
  }
}

interface Clock { now?: () => number; random?: () => string }

export function outbox(db: Database, { now = Date.now, random = () => crypto.randomUUID() }: Clock = {}) {
  async function migrate() {
    await db.exec(`CREATE TABLE IF NOT EXISTS outbox_schema (version INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS outbox (
        id TEXT PRIMARY KEY, actor TEXT NOT NULL, lane TEXT NOT NULL, incident TEXT NOT NULL,
        operation TEXT NOT NULL, version INTEGER NOT NULL, path TEXT NOT NULL, body TEXT NOT NULL,
        key TEXT NOT NULL UNIQUE, queued_at INTEGER NOT NULL, expires_at INTEGER NOT NULL,
        attempts INTEGER NOT NULL DEFAULT 0, lease_until INTEGER, next_at INTEGER NOT NULL,
        last_error TEXT, state TEXT NOT NULL, receipt TEXT);
      CREATE INDEX IF NOT EXISTS outbox_order ON outbox (actor, lane, queued_at);`);
    const [row] = await db.all<{ version: number }>("SELECT version FROM outbox_schema", []);
    if (!row) await db.run("INSERT INTO outbox_schema (version) VALUES (?)", [schema]);
    else if (row.version > schema) throw new Error("outbox schema " + String(row.version) + " is newer than this app");
    // A send interrupted by a crash or kill may have reached the server: replay it with its key.
    await db.run("UPDATE outbox SET state = 'unconfirmed', lease_until = NULL WHERE state = 'sending'", []);
  }

  async function enqueue(actor: string, operation: Operation, incident: string, input: unknown, mission?: string, assignment?: string) {
    const spec = operations[operation];
    const body = JSON.stringify(spec.readers[spec.version]?.(input));
    if (new TextEncoder().encode(body).length > limits.bytes) throw new OutboxError("outbox_too_large");
    const at = now();
    const id = random();
    if ((operation === "citizen.help") !== actor.startsWith("citizen.")) throw new OutboxError("outbox_unknown_operation");
    if (operation === "citizen.help") uuid(actor.slice("citizen.".length));
    const target = operation === "citizen.help" ? "" : uuid(incident);
    const path = spec.path(target, mission, assignment);
    await db.transaction(async sql => {
      if (operation === "mission.status" || operation === "assignments.respond") {
        const prefix = missionPath(target, mission) + "/";
        const [pending] = await sql.all<Command>(`SELECT id FROM outbox WHERE actor = ? AND path GLOB ?
          AND state != 'confirmed' LIMIT 1`, [actor, prefix + "*"]);
        if (pending) throw new OutboxError("mission_pending");
      }
      const [count] = await sql.all<{ n: number }>(
        `SELECT COUNT(*) AS n FROM outbox WHERE actor = ? AND lane = ? AND state IN ${open}`, [actor, spec.lane]);
      if ((count?.n ?? 0) >= limits[spec.lane]) throw new OutboxError("outbox_full");
      await sql.run(`INSERT INTO outbox (id, actor, lane, incident, operation, version, path, body, key,
        queued_at, expires_at, next_at, state) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'queued')`,
      [id, actor, spec.lane, target, operation, spec.version, path, body, random(),
        at, at + 7 * day, at]);
    });
    return id;
  }

  // Claim the oldest due command of one lane. A lane is FIFO: a later command never overtakes.
  async function take(actor: string, lane: Lane, incident?: string, target?: string, path?: string) {
    let claimed: Command | "waiting" | undefined;
    // Case commands share the insertion order of caseHead even when phone timestamps tie.
    // Each CS-09 submission creates a separate record with no dependency on a different report.
    const independent = incident && path === createCase.path(incident) ? target ?? null : null;
    const order = path?.includes("/cases/") ? "rowid" : "queued_at, id";
    await db.transaction(async sql => {
      const at = now();
      await sql.run(`UPDATE outbox SET state = 'expired', lease_until = NULL
        WHERE actor = ? AND state IN ${replayable} AND expires_at <= ?`, [actor, at]);
      await sql.run(`UPDATE outbox SET state = 'review', last_error = 'clock_rollback'
        WHERE actor = ? AND state IN ${replayable} AND queued_at > ?`, [actor, at + limits.skew]);
      for (;;) {
        const [next] = await sql.all<Command>(`SELECT * FROM outbox WHERE actor = ? AND lane = ?
          AND (? IS NULL OR incident = ?) AND (? IS NULL OR path = ?)
          AND (? IS NULL OR id = ?) AND state IN ${replayable} ORDER BY ${order} LIMIT 1`,
        [actor, lane, incident ?? null, incident ?? null, path ?? null, path ?? null, independent, independent]);
        if (!next) return;
        if ((target !== undefined && next.id !== target) || next.next_at > at) {
          claimed = "waiting";
          return;
        }
        if (readable(next)) {
          await sql.run("UPDATE outbox SET state = 'sending', attempts = attempts + 1, lease_until = ? WHERE id = ?",
            [at + limits.lease, next.id]);
          claimed = { ...next, state: "sending", attempts: next.attempts + 1 };
          return;
        }
        await sql.run("UPDATE outbox SET state = 'review', last_error = 'unsupported_version' WHERE id = ?", [next.id]);
      }
    });
    return claimed;
  }

  async function settle(command: Command, result: { receipt: unknown } | { error: unknown }): Promise<Drain | undefined> {
    const at = now();
    if ("receipt" in result) {
      // Confirmation and removal of the payload happen in one statement.
      await db.run(`UPDATE outbox SET state = 'confirmed', receipt = ?, body = '', lease_until = NULL,
        last_error = NULL WHERE id = ?`, [JSON.stringify(result.receipt), command.id]);
      return;
    }
    const error = result.error instanceof ApiError ? result.error : new ApiError(0);
    const later = (state: State, delay: number, code: string | null) => db.run(`UPDATE outbox
      SET state = ?, next_at = ?, last_error = ?, lease_until = NULL WHERE id = ?`, [state, at + delay, code, command.id]);
    if (error.status === 401) {
      await later("queued", 0, "session_expired");
      return "paused";
    }
    if (error.code === "idempotency_key_expired") {
      await db.run("UPDATE outbox SET state = 'expired', last_error = ?, lease_until = NULL WHERE id = ?",
        [error.code, command.id]);
    } else if (error.code === "idempotency_request_in_progress" || error.status === 429) {
      await later("queued", Math.max(error.retryAfterMs ?? 0, 1000), error.code ?? null);
      return "waiting";
    } else if (error.status === 0 || error.status >= 500) {
      if (command.attempts >= limits.attempts) await later("review", 0, "retry_limit");
      else await later("unconfirmed", Math.max(error.retryAfterMs ?? 0, Math.min(2 ** command.attempts * 1000, 300_000)), error.code ?? "network");
      return "waiting";
    } else {
      await later("review", 0, error.code ?? "rejected_" + String(error.status));
    }
    return;
  }

  async function transmit(client: Gateway, command: Command, signal?: AbortSignal) {
    const controller = new AbortController();
    const abort = () => { controller.abort(); };
    const timeout = setTimeout(abort, limits.lease);
    signal?.addEventListener("abort", abort, { once: true });
    try {
      if (signal?.aborted) return await settle(command, { error: new ApiError(0) });
      const spec = operations[command.operation as Operation];
      const result = await spec.send(client, command, controller.signal).then(receipt => ({ receipt }), (error: unknown) => ({ error }));
      return await settle(command, result);
    } finally {
      clearTimeout(timeout);
      signal?.removeEventListener("abort", abort);
    }
  }

  async function caseHead(actor: string, incident: string, id: string) {
    const path = casePath(incident, id);
    const [row] = await db.all<Command>(`SELECT * FROM outbox WHERE actor = ? AND incident = ? AND lane = 'field'
      AND (path = ? OR path GLOB ?) AND state != 'confirmed' ORDER BY rowid LIMIT 1`, [actor, incident, path, path + "/*"]);
    return row;
  }

  return {
    reports: (actor: string, incident: string) => db.all<Command>(`SELECT * FROM outbox
      WHERE actor = ? AND incident = ? AND operation = 'case.report' AND path = ?
      ORDER BY state IN ${open} DESC, rowid DESC LIMIT 200`, [actor, incident, createCase.path(incident)]),
    reviewReport: (actor: string, incident: string, id: string) => db.run(
      `UPDATE outbox SET state = 'review' WHERE actor = ? AND incident = ? AND id = ? AND operation = 'case.report'
        AND state IN ('queued','unconfirmed')`, [actor, incident, id]),
    removeReport: (actor: string, incident: string, id: string) => db.run(
      `DELETE FROM outbox WHERE actor = ? AND incident = ? AND id = ? AND operation = 'case.report'
        AND state IN ('review','expired','confirmed')`, [actor, incident, id]),
    async sendReport(client: Gateway, actor: string, incident: string, id: string, signal: AbortSignal): Promise<Drain> {
      if (signal.aborted) return "paused";
      const command = await take(actor, "field", incident, id, createCase.path(incident));
      if (!command || command === "waiting") return command ?? "idle";
      return await transmit(client, command, signal) ?? "idle";
    },
    caseHead,
    async reviewCase(actor: string, incident: string, id: string, expected: string) {
      const head = await caseHead(actor, incident, id);
      if (head?.id !== expected) return 0;
      return db.run(`UPDATE outbox SET state = 'review' WHERE actor = ? AND incident = ? AND id = ?
        AND path = ? AND state IN ('queued','unconfirmed')`, [actor, incident, expected, head.path]);
    },
    async removeCase(actor: string, incident: string, id: string, expected: string) {
      const head = await caseHead(actor, incident, id);
      if (head?.id !== expected) return 0;
      return db.run(`DELETE FROM outbox WHERE actor = ? AND incident = ? AND id = ?
        AND path = ? AND state IN ('review','expired')`, [actor, incident, expected, head.path]);
    },
    async sendCase(client: Gateway, actor: string, incident: string, id: string, expected: string, signal: AbortSignal): Promise<Drain> {
      if (signal.aborted) return "paused";
      const row = await caseHead(actor, incident, id);
      if (row?.id !== expected || !Object.hasOwn(caseCommands, row.operation) ||
        (row.state !== "queued" && row.state !== "unconfirmed")) return "waiting";
      const command = await take(actor, "field", incident, expected, row.path);
      if (!command || command === "waiting") return command ?? "idle";
      return await transmit(client, command, signal) ?? "idle";
    },
    migrate,
    enqueue,
    take,
    settle,
    list: (actor: string) => db.all<Command>(`SELECT * FROM outbox WHERE actor = ?
      ORDER BY state IN ${open} DESC, CASE WHEN state IN ${open} THEN queued_at ELSE -queued_at END, id LIMIT 200`, [actor]),
    pending: async (actor: string) =>
      (await db.all<{ n: number }>(`SELECT COUNT(*) AS n FROM outbox WHERE actor = ? AND state IN ${open}`, [actor]))[0]?.n ?? 0,
    // A person retries a command held for review; its key, path and body never change.
    retry: (actor: string, id: string) => db.run(`UPDATE outbox SET state = 'queued', attempts = 0, next_at = ?,
      last_error = NULL WHERE actor = ? AND id = ? AND state = 'review' AND last_error IN ('${retryable.join("','")}')`,
    [now(), actor, id]),
    discard: (actor: string, id: string) => db.run(
      "DELETE FROM outbox WHERE actor = ? AND id = ? AND state IN ('confirmed','review','expired')", [actor, id]),
    removePosition: (actor: string, incident: string, id: string) => db.run(
      `DELETE FROM outbox WHERE actor = ? AND incident = ? AND id = ? AND operation = 'positions.submit'
        AND state IN ('review','expired')`, [actor, incident, id]),
    purge: (actor: string) => db.run("DELETE FROM outbox WHERE actor = ?", [actor]),
    async savedAnswer(actor: string, incident: string, mission: string) {
      const [row] = await db.all<Command>(`SELECT * FROM outbox WHERE actor = ? AND incident = ? AND operation = 'assignments.respond'
        AND path GLOB ? AND state != 'confirmed' LIMIT 1`, [actor, incident, missionPath(incident, mission) + "/assignments/*/respond"]);
      return row ? { command: row, assignment: assignmentId(row.path), decision: answer.parse(JSON.parse(row.body)) } : null;
    },
    async answer(actor: string, incident: string, mission: string, assignment: string) {
      const [row] = await db.all<Command>(`SELECT * FROM outbox WHERE actor = ? AND incident = ? AND operation = 'assignments.respond'
        AND path = ? AND state != 'confirmed' LIMIT 1`, [actor, incident, answerPath(incident, mission, assignment)]);
      return row;
    },
    reviewAnswer: (actor: string, incident: string, mission: string, assignment: string, id: string) => db.run(
      `UPDATE outbox SET state = 'review' WHERE actor = ? AND incident = ? AND id = ? AND operation = 'assignments.respond'
        AND path = ? AND state IN ('queued','unconfirmed')`, [actor, incident, id, answerPath(incident, mission, assignment)]),
    removeAnswer: (actor: string, incident: string, mission: string, assignment: string, id: string) => db.run(
      `DELETE FROM outbox WHERE actor = ? AND incident = ? AND id = ? AND operation = 'assignments.respond'
        AND path = ? AND state IN ('review','expired')`, [actor, incident, id, answerPath(incident, mission, assignment)]),
    async sendAnswer(client: Gateway, actor: string, incident: string, mission: string, assignment: string, id: string,
      signal: AbortSignal): Promise<Drain> {
      if (signal.aborted) return "paused";
      const command = await take(actor, "field", incident, id, answerPath(incident, mission, assignment));
      if (!command || command === "waiting") return command ?? "idle";
      return await transmit(client, command, signal) ?? "idle";
    },
    async progress(actor: string, incident: string, mission: string) {
      const [row] = await db.all<Command>(`SELECT * FROM outbox WHERE actor = ? AND incident = ? AND operation = 'mission.status'
        AND path = ? AND state != 'confirmed' LIMIT 1`, [actor, incident, statusPath(incident, mission)]);
      return row;
    },
    reviewProgress: (actor: string, incident: string, mission: string, id: string) => db.run(
      `UPDATE outbox SET state = 'review' WHERE actor = ? AND incident = ? AND id = ? AND operation = 'mission.status'
        AND path = ? AND state IN ('queued','unconfirmed')`, [actor, incident, id, statusPath(incident, mission)]),
    removeProgress: (actor: string, incident: string, mission: string, id: string) => db.run(
      `DELETE FROM outbox WHERE actor = ? AND incident = ? AND id = ? AND operation = 'mission.status'
        AND path = ? AND state IN ('review','expired')`, [actor, incident, id, statusPath(incident, mission)]),
    async sendProgress(client: Gateway, actor: string, incident: string, mission: string, id: string, signal: AbortSignal): Promise<Drain> {
      if (signal.aborted) return "paused";
      const command = await take(actor, "field", incident, id, statusPath(incident, mission));
      if (!command || command === "waiting") return command ?? "idle";
      return await transmit(client, command, signal) ?? "idle";
    },
    // Only explicit foreground action may replay a saved position in this incident.
    async sharePosition(client: Gateway, actor: string, incident: string, id: string, signal: AbortSignal): Promise<Drain> {
      if (signal.aborted) return "paused";
      const command = await take(actor, "field", uuid(incident), id, operations["positions.submit"].path(incident));
      if (!command || command === "waiting") return command ?? "idle";
      return await transmit(client, command, signal) ?? "idle";
    },
    async sendHelp(client: Gateway, proof: string, id: string, signal: AbortSignal): Promise<Drain> {
      if (signal.aborted) return "paused";
      const command = await take("citizen." + uuid(proof), "citizen", "", id, operations["citizen.help"].path());
      if (!command || command === "waiting") return command ?? "idle";
      return await transmit(client, command, signal) ?? "idle";
    },
    // Send due commands of one lane in order. SOS has its own lane so nothing else delays it.
    async drain(client: Gateway, actor: string, lane: "sos", budget = 10): Promise<Drain> {
      for (let sent = 0; sent < budget; sent++) {
        const command = await take(actor, lane);
        if (command === undefined || command === "waiting") return command ?? "idle";
        const stop = await transmit(client, command);
        if (stop) return stop;
      }
      return "waiting";
    },
  };
}
export type Outbox = ReturnType<typeof outbox>;

export function savedProblem(code: string | null) {
  return code && Object.hasOwn(problems, code) ? problems[code as ProblemCode].key : undefined;
}
