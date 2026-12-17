import { tmpdir } from "node:os";
import { join } from "node:path";
import { reportBody } from "./case-commands";
import { mkdtempSync, rmSync } from "node:fs";
import { sqlite } from "./test-sqlite";
import { expect, test, vi } from "vitest";
import { gateway } from "./client";
import { limits, outbox, OutboxError } from "./outbox";

const actor = "01939a00-0000-7000-8000-000000000004";
const incident = "01939a00-0000-7000-8000-0000000000f1";
const sosId = "01939a00-0000-7000-8000-0000000000c1";
// Payload saved by queue version 1. It must stay readable by every later app version.
const savedV1 = { location: { lat: 30.0444, lon: 31.2357 }, location_error_m: 12.5, message: "محاصرون في الطابق الثاني" };

function setup(answer: (request: Request, count: number) => Response | Promise<Response>) {
  let clock = Date.parse("2026-12-15T09:00:00Z");
  let n = 0;
  const seen: Request[] = [];
  const client = gateway({ baseUrl: "https://api.example", now: () => clock, send: request => {
    seen.push(request);
    return Promise.resolve(answer(request, seen.length));
  } });
  const { raw, db } = sqlite();
  const box = outbox(db, { now: () => clock, random: () => "01939a00-0000-7000-8000-" + String(++n).padStart(12, "0") });
  return { box, raw, db, client, seen, tick: (ms: number) => { clock += ms; } };
}
const receipt = () => Response.json({ sos_id: sosId, status: "TRIGGERED" }, { status: 201 });
const problem = (code: string, status: number) => Response.json({ status, code, message_key: "errors." + code },
  { status, headers: { "content-type": "application/problem+json" } });

test("an SOS is saved before sending and replayed unchanged with its key until a receipt arrives", async () => {
  const { box, client, seen, tick } = setup((_, count) => count === 1 ? new Response(null, { status: 502 }) : receipt());
  await box.migrate();
  const id = await box.enqueue(actor, "sos.raise", incident, savedV1);
  expect((await box.list(actor))[0]?.state).toBe("queued");
  expect(await box.drain(client, actor, "sos")).toBe("waiting");
  expect((await box.list(actor))[0]).toMatchObject({ id, state: "unconfirmed", last_error: "network" });
  tick(2000);
  expect(await box.drain(client, actor, "sos")).toBe("idle");
  const [first, second] = seen;
  expect(new URL(second?.url ?? "").pathname).toBe(`/api/v1/incidents/${incident}/sos`);
  expect(second?.headers.get("Idempotency-Key")).toBe(first?.headers.get("Idempotency-Key"));
  expect(await second?.text()).toBe(JSON.stringify(savedV1));
  const [done] = await box.list(actor);
  expect(done).toMatchObject({ state: "confirmed", body: "" });
  expect(JSON.parse(done?.receipt ?? "")).toEqual({ sos_id: sosId, status: "TRIGGERED" });
  expect(await box.pending(actor)).toBe(0);
});

test("a send interrupted by a restart is replayed after the queue reopens", async () => {
  const file = `/tmp/rv-outbox-${String(process.pid)}.db`;
  rmSync(file, { force: true });
  const first = sqlite(file);
  const before = outbox(first.db, { now: () => 1_000 });
  await before.migrate();
  await before.enqueue(actor, "sos.raise", incident, savedV1);
  expect(await before.take(actor, "sos")).toMatchObject({ state: "sending", attempts: 1 });
  first.raw.close();
  const second = sqlite(file);
  const after = outbox(second.db, { now: () => 2_000 });
  await after.migrate();
  expect((await after.list(actor))[0]).toMatchObject({ state: "unconfirmed", lease_until: null });
  expect(await after.take(actor, "sos")).toMatchObject({ attempts: 2 });
  await after.purge(actor);
  second.raw.close();
  rmSync(file, { force: true });
});

test("commands expire seven days after they were first queued and are never replayed", async () => {
  const { box, client, seen, tick } = setup(() => new Response(null, { status: 503 }));
  await box.migrate();
  await box.enqueue(actor, "sos.raise", incident, savedV1);
  await box.drain(client, actor, "sos");
  tick(7 * 86_400_000 - 1);
  await box.drain(client, actor, "sos");
  expect(seen).toHaveLength(2);
  tick(1);
  expect(await box.drain(client, actor, "sos")).toBe("idle");
  expect(seen).toHaveLength(2);
  expect((await box.list(actor))[0]?.state).toBe("expired");
});

test("rejections go to review, lost sign-in pauses, and in-progress waits for Retry-After", async () => {
  const { box, client, tick } = setup((_, count) => [problem("permission_denied", 403), new Response(null, { status: 401 }),
    problem("idempotency_request_in_progress", 409)][count - 1] ?? receipt());
  await box.migrate();
  const denied = await box.enqueue(actor, "sos.raise", incident, savedV1);
  await box.drain(client, actor, "sos");
  expect((await box.list(actor))[0]).toMatchObject({ id: denied, state: "review", last_error: "permission_denied" });
  expect(await box.retry(actor, denied)).toBe(0);
  await box.enqueue(actor, "sos.raise", incident, savedV1);
  expect(await box.drain(client, actor, "sos")).toBe("paused");
  expect((await box.list(actor))[1]).toMatchObject({ state: "queued", last_error: "session_expired" });
  expect(await box.drain(client, actor, "sos")).toBe("waiting");
  tick(500);
  expect(await box.drain(client, actor, "sos")).toBe("waiting");
});

test("validation, size and capacity are checked before anything is saved", async () => {
  const { box } = setup(receipt);
  await box.migrate();
  await expect(box.enqueue(actor, "sos.raise", incident, { ...savedV1, location: { lat: 91, lon: 0 } })).rejects.toThrow();
  await expect(box.enqueue(actor, "sos.raise", incident, { ...savedV1, extra: true })).rejects.toThrow();
  await expect(box.enqueue(actor, "sos.raise", "not-a-uuid", savedV1)).rejects.toThrow();
  expect(await box.list(actor)).toHaveLength(0);
  for (let i = 0; i < limits.sos; i++) await box.enqueue(actor, "sos.raise", incident, savedV1);
  await expect(box.enqueue(actor, "sos.raise", incident, savedV1)).rejects.toEqual(new OutboxError("outbox_full"));
  expect(await box.pending(actor)).toBe(limits.sos);
});

test("an unreadable saved version and a clock rollback are held for review", async () => {
  const { box, raw, tick } = setup(receipt);
  await box.migrate();
  const old = await box.enqueue(actor, "sos.raise", incident, savedV1);
  raw.prepare("UPDATE outbox SET version = 99 WHERE id = ?").run(old);
  const later = await box.enqueue(actor, "sos.raise", incident, savedV1);
  expect(await box.take(actor, "sos")).toMatchObject({ id: later });
  expect((await box.list(actor))[0]).toMatchObject({ state: "review", last_error: "unsupported_version" });
  tick(-(limits.skew + 1));
  const ahead = await box.enqueue(actor, "sos.raise", incident, savedV1);
  tick(-(limits.skew + 1));
  expect(await box.take(actor, "sos")).toBeUndefined();
  expect((await box.list(actor)).find(row => row.id === ahead)).toMatchObject({ state: "review", last_error: "clock_rollback" });
});

test("the SOS screen sees pending work ahead of old receipts and purge affects only this actor", async () => {
  const { box, client, raw, tick } = setup(receipt);
  await box.migrate();
  await box.enqueue(actor, "sos.raise", incident, savedV1);
  await box.drain(client, actor, "sos");
  raw.exec(`INSERT INTO outbox SELECT printf('old-%d', value), actor, lane, incident, operation, version,
    path, body, printf('key-%d', value), queued_at, expires_at, attempts, lease_until, next_at, last_error, state, receipt
    FROM outbox CROSS JOIN (WITH RECURSIVE n(value) AS (SELECT 1 UNION ALL SELECT value + 1 FROM n WHERE value < 201)
    SELECT value FROM n)`);
  tick(1000);
  const id = await box.enqueue(actor, "sos.raise", incident, savedV1);
  await box.enqueue(sosId, "sos.raise", incident, savedV1);
  expect((await box.list(actor)).map(row => row.id)).toContain(id);
  await box.purge(actor);
  expect(await box.list(actor)).toEqual([]);
  expect(await box.pending(sosId)).toBe(1);
});

test("a stalled SOS send releases its lease as unconfirmed and keeps the original key", async () => {
  vi.useFakeTimers();
  try {
    const { box, client, seen } = setup(request => new Promise((_resolve, reject) => {
      request.signal.addEventListener("abort", () => { reject(new Error("timeout")); }, { once: true });
    }));
    await box.migrate();
    await box.enqueue(actor, "sos.raise", incident, savedV1);
    const sending = box.drain(client, actor, "sos");
    await vi.advanceTimersByTimeAsync(limits.lease);
    expect(await sending).toBe("waiting");
    expect((await box.list(actor))[0]).toMatchObject({
      state: "unconfirmed", lease_until: null, key: seen[0]?.headers.get("Idempotency-Key"),
    });
  } finally {
    vi.useRealTimers();
  }
});

const fix = { geom: { lat: 30, lon: 31 }, accuracy_m: 15, recorded_at: "2026-12-15T09:00:00Z" };

test("position batches require bounded coordinates, accuracy, timestamp and 1–50 fixes", async () => {
  const { box } = setup(receipt);
  await box.migrate();
  for (const positions of [[], Array.from({ length: 51 }, () => fix), [{ ...fix, accuracy_m: 0 }],
    [{ ...fix, geom: { lat: 91, lon: 31 } }], [{ ...fix, recorded_at: "2026-12-15T09:00:00" }]]) {
    await expect(box.enqueue(actor, "positions.submit", incident, { positions })).rejects.toThrow();
  }
  await box.enqueue(actor, "positions.submit", incident, { positions: Array.from({ length: 50 }, () => fix) });
  expect(await box.pending(actor)).toBe(1);
});

test("positions never ride the SOS lane or another incident and retry the unchanged partial receipt", async () => {
  const { box, client, seen, tick } = setup((request, count) => request.url.endsWith("/sos") ? receipt()
    : Response.json({ accepted: count === 2 ? 0 : 1 }, { status: 201 }));
  await box.migrate();
  const id = await box.enqueue(actor, "positions.submit", incident, { positions: [fix] });
  await box.enqueue(actor, "sos.raise", incident, savedV1);
  await box.drain(client, actor, "sos");
  const signal = new AbortController().signal;
  await box.sharePosition(client, actor, sosId, id, signal);
  await box.sharePosition(client, sosId, incident, id, signal);
  await box.sharePosition(client, actor, incident, id, AbortSignal.abort());
  expect(seen).toHaveLength(1);
  expect(await box.sharePosition(client, actor, incident, id, signal)).toBe("waiting");
  tick(2000);
  expect(await box.sharePosition(client, actor, incident, id, signal)).toBe("idle");
  expect(await seen[1]?.text()).toBe(await seen[2]?.text());
  expect(seen[1]?.headers.get("Idempotency-Key")).toBe(seen[2]?.headers.get("Idempotency-Key"));
  expect(await box.pending(actor)).toBe(0);
});

test("foreground exit interrupts the request and leaves an unconfirmed fix for human review", async () => {
  const { box, client, seen } = setup(request => new Promise((_resolve, reject) => {
    request.signal.addEventListener("abort", () => { reject(new Error("background")); }, { once: true });
  }));
  const controller = new AbortController();
  await box.migrate();
  const id = await box.enqueue(actor, "positions.submit", incident, { positions: [fix] });
  const pending = box.sharePosition(client, actor, incident, id, controller.signal);
  await vi.waitFor(() => { expect(seen).toHaveLength(1); });
  controller.abort();
  expect(await pending).toBe("waiting");
  expect((await box.list(actor))[0]?.state).toBe("unconfirmed");
});

test("a position retry cannot substitute another ID, and review removal checks actor and incident", async () => {
  const { box, client, seen } = setup(() => problem("permission_denied", 403));
  await box.migrate();
  const id = await box.enqueue(actor, "positions.submit", incident, { positions: [fix] });
  const signal = new AbortController().signal;
  expect(await box.sharePosition(client, actor, incident, "other", signal)).toBe("waiting");
  expect(seen).toHaveLength(0);
  expect(await box.removePosition(actor, incident, id)).toBe(0);
  await box.sharePosition(client, actor, incident, id, signal);
  expect(await box.removePosition(actor, sosId, id)).toBe(0);
  expect(await box.removePosition(sosId, incident, id)).toBe(0);
  expect(await box.removePosition(actor, incident, id)).toBe(1);
});

const progress = { status: "IN_PROGRESS", note: "بدأ العمل" };
test("mission progress retries the same path, key and bytes after restart and checks both receipt fields", async () => {
  const { box, db, client, seen, tick } = setup((_request, n) => Response.json({
    mission_id: n === 1 ? incident : sosId, status: n === 2 ? "COMPLETED" : "IN_PROGRESS",
  }));
  await box.migrate();
  const id = await box.enqueue(actor, "mission.status", incident, progress, sosId);
  await expect(box.enqueue(actor, "mission.status", incident, progress, sosId)).rejects.toThrow("mission_pending");
  const signal = new AbortController().signal;
  await box.sendProgress(client, actor, incident, sosId, id, signal);
  expect(await box.progress(actor, incident, sosId)).toMatchObject({ state: "unconfirmed" });
  tick(2000);
  const restarted = outbox(db, { now: () => Date.parse("2026-12-15T09:00:02Z") });
  await restarted.migrate();
  await restarted.sendProgress(client, actor, incident, sosId, id, signal);
  expect(await restarted.progress(actor, incident, sosId)).toMatchObject({ state: "unconfirmed" });
  tick(4000);
  await box.sendProgress(client, actor, incident, sosId, id, signal);
  expect(await box.progress(actor, incident, sosId)).toBeUndefined();
  expect(seen).toHaveLength(3);
  for (const request of seen) {
    expect(request.url).toBe("https://api.example/api/v1/incidents/" + incident + "/missions/" + sosId + "/status");
    expect(request.headers.get("Idempotency-Key")).toBe(seen[0]?.headers.get("Idempotency-Key"));
    expect(await request.text()).toBe(JSON.stringify(progress));
  }
});

test("progress is isolated from positions, other assignments and other responders", async () => {
  const { box, client, seen } = setup(() => problem("mission_transition", 409));
  await box.migrate();
  const position = await box.enqueue(actor, "positions.submit", incident, { positions: [fix] });
  const id = await box.enqueue(actor, "mission.status", incident, progress, sosId);
  const signal = new AbortController().signal;
  await box.sendProgress(client, actor, incident, sosId, position, signal);
  await box.sharePosition(client, actor, incident, id, signal);
  await box.sendProgress(client, actor, sosId, incident, id, signal);
  await box.sendProgress(client, incident, incident, sosId, id, signal);
  await box.sendProgress(client, actor, incident, sosId, id, AbortSignal.abort());
  expect(seen).toHaveLength(0);
  await box.sendProgress(client, actor, incident, sosId, id, signal);
  expect(seen).toHaveLength(1);
  expect(await box.progress(actor, incident, sosId)).toMatchObject({ state: "review", last_error: "mission_transition" });
  expect(await box.removeProgress(incident, incident, sosId, id)).toBe(0);
  expect(await box.removeProgress(actor, incident, actor, id)).toBe(0);
  expect(await box.removeProgress(actor, incident, sosId, id)).toBe(1);
  expect(await box.pending(actor)).toBe(1);
});

test("progress excludes cancellation and refuses to rekey expired decisions", async () => {
  const { box, client, seen, tick } = setup(receipt);
  await box.migrate();
  await expect(box.enqueue(actor, "mission.status", incident, { status: "CANCELLED", note: null }, sosId)).rejects.toThrow();
  const id = await box.enqueue(actor, "mission.status", incident, progress, sosId);
  tick(7 * 86400000);
  await box.sendProgress(client, actor, incident, sosId, id, new AbortController().signal);
  expect(await box.progress(actor, incident, sosId)).toMatchObject({ state: "expired" });
  await expect(box.enqueue(actor, "mission.status", incident, progress, sosId)).rejects.toThrow("mission_pending");
  expect(seen).toHaveLength(0);
});

test("setting a superseded update aside requires the same actor, mission and command", async () => {
  const { box, client, seen } = setup(receipt);
  await box.migrate();
  const id = await box.enqueue(actor, "mission.status", incident, progress, sosId);
  expect(await box.reviewProgress(incident, incident, sosId, id)).toBe(0);
  expect(await box.reviewProgress(actor, incident, actor, id)).toBe(0);
  expect(await box.reviewProgress(actor, incident, sosId, id)).toBe(1);
  await box.sendProgress(client, actor, incident, sosId, id, new AbortController().signal);
  expect(seen).toHaveLength(0);
  expect(await box.removeProgress(actor, incident, sosId, id)).toBe(1);
});

const assignment = "01939a00-0000-7000-8000-0000000000a1";
const decline = { response: "DECLINED", note: "الطريق مغلق" };
test("an unresolved assignment answer blocks mission progress and a changed answer until a matching receipt", async () => {
  const { box, client, seen, tick } = setup((_request, n) => Response.json({ mission_id: sosId,
    assignment_id: n === 1 ? actor : assignment, response: n === 2 ? "ACCEPTED" : "DECLINED", status: "ASSIGNED" }));
  await box.migrate();
  const id = await box.enqueue(actor, "assignments.respond", incident, decline, sosId, assignment);
  const signal = new AbortController().signal;
  await box.sendAnswer(client, actor, incident, sosId, assignment, id, signal);
  expect(await box.answer(actor, incident, sosId, assignment)).toMatchObject({ state: "unconfirmed" });
  await expect(box.enqueue(actor, "mission.status", incident, progress, sosId)).rejects.toThrow("mission_pending");
  await expect(box.enqueue(actor, "assignments.respond", incident, { response: "ACCEPTED", note: null }, sosId, assignment))
    .rejects.toThrow("mission_pending");
  await box.migrate();
  tick(2000);
  await box.sendAnswer(client, actor, incident, sosId, assignment, id, signal);
  expect(await box.pending(actor)).toBe(1);
  tick(4000);
  await box.sendAnswer(client, actor, incident, sosId, assignment, id, signal);
  expect(seen).toHaveLength(3);
  for (const request of seen) {
    expect(request.url).toBe("https://api.example/api/v1/incidents/" + incident + "/missions/" + sosId + "/assignments/" + assignment + "/respond");
    expect(request.headers.get("Idempotency-Key")).toBe(seen[0]?.headers.get("Idempotency-Key"));
    expect(await request.json()).toEqual(decline);
  }
  expect(await box.answer(actor, incident, sosId, assignment)).toBeUndefined();
  expect((await box.list(actor))[0]?.body).toBe("");
  await box.enqueue(actor, "mission.status", incident, progress, sosId);
  await expect(box.enqueue(actor, "assignments.respond", incident, decline, sosId, assignment)).rejects.toThrow("mission_pending");
});

test("answer replay and review cleanup require the same actor, assignment and mission", async () => {
  const { box, client, seen } = setup(() => problem("assignment_not_pending", 409));
  await box.migrate();
  await expect(box.enqueue(actor, "assignments.respond", incident, { ...decline, note: "x".repeat(301) }, sosId, assignment)).rejects.toThrow();
  const id = await box.enqueue(actor, "assignments.respond", incident, decline, sosId, assignment);
  const signal = new AbortController().signal;
  await box.sendAnswer(client, actor, incident, sosId, actor, id, signal);
  await box.sendAnswer(client, actor, incident, actor, assignment, id, signal);
  await box.sendAnswer(client, incident, incident, sosId, assignment, id, signal);
  await box.sendAnswer(client, actor, incident, sosId, assignment, id, AbortSignal.abort());
  expect(seen).toHaveLength(0);
  expect(await box.removeAnswer(actor, incident, sosId, assignment, id)).toBe(0);
  await box.sendAnswer(client, actor, incident, sosId, assignment, id, signal);
  expect(await box.answer(actor, incident, sosId, assignment)).toMatchObject({ state: "review", last_error: "assignment_not_pending" });
  expect(await box.removeAnswer(actor, incident, sosId, actor, id)).toBe(0);
  expect(await box.removeAnswer(actor, incident, sosId, assignment, id)).toBe(1);
});

test("an obsolete decision can be found and reconciled even after the assignment disappears", async () => {
  const { box } = setup(receipt);
  await box.migrate();
  const id = await box.enqueue(actor, "assignments.respond", incident, decline, sosId, assignment);
  expect(await box.savedAnswer(actor, incident, sosId)).toMatchObject({ assignment, decision: decline, command: { id } });
  expect(await box.savedAnswer(incident, incident, sosId)).toBeNull();
  expect(await box.reviewAnswer(actor, incident, actor, assignment, id)).toBe(0);
  expect(await box.reviewAnswer(actor, incident, sosId, assignment, id)).toBe(1);
  expect(await box.removeAnswer(actor, incident, sosId, assignment, id)).toBe(1);
});

test("an SOS photo survives lost-receipt replay and a foreign photo is never silently detached", async () => {
  const { box, client, seen, tick } = setup((_, count) => count === 1 ? new Response(null, { status: 502 })
    : count === 2 ? receipt() : problem("media_missing", 404));
  await box.migrate();
  const body = { ...savedV1, media_id: sosId };
  await box.enqueue(actor, "sos.raise", incident, body);
  await box.drain(client, actor, "sos");
  tick(2000);
  await box.drain(client, actor, "sos");
  const first = await seen[0]?.text();
  expect(JSON.parse(first ?? "")).toEqual(body);
  expect(await seen[1]?.text()).toBe(first);
  expect(seen[1]?.headers.get("Idempotency-Key")).toBe(seen[0]?.headers.get("Idempotency-Key"));
  const id = await box.enqueue(actor, "sos.raise", incident, { ...body, media_id: actor });
  await box.drain(client, actor, "sos");
  expect((await box.list(actor)).find(row => row.id === id)).toMatchObject({ state: "review", last_error: "media_missing" });
  expect(seen).toHaveLength(3);
});

const helpV1 = { request_type: "INJURED", location: savedV1.location, location_accuracy_m: 12.5,
  description: "مساعدة", people_count: 2, media_ids: [sosId] };

test("citizen help is isolated by proof and retries the exact body and key after restart", async () => {
  const { box, client, seen, tick } = setup((_, attempt) => attempt === 1 ? new Response(null, { status: 502 })
    : Response.json({ request_id: sosId }, { status: 201 }));
  await box.migrate();
  const scope = "citizen." + actor;
  await expect(box.enqueue(actor, "citizen.help", "", helpV1)).rejects.toMatchObject({ code: "outbox_unknown_operation" });
  await expect(box.enqueue(scope, "sos.raise", incident, savedV1)).rejects.toMatchObject({ code: "outbox_unknown_operation" });
  const id = await box.enqueue(scope, "citizen.help", "", helpV1);
  await expect(box.enqueue(scope, "citizen.help", "", helpV1)).rejects.toMatchObject({ code: "outbox_full" });
  const { signal } = new AbortController();
  await box.sendHelp(client, incident, id, signal);
  expect(await box.purge("citizen." + incident)).toBe(0);
  expect(await box.pending(actor)).toBe(0);
  expect(seen).toHaveLength(0);
  await box.sendHelp(client, actor, id, signal);
  expect((await box.list(scope))[0]).toMatchObject({ state: "unconfirmed", incident: "" });
  await box.migrate();
  tick(2000);
  await box.sendHelp(client, actor, id, signal);
  expect(seen).toHaveLength(2);
  for (const request of seen) {
    expect(new URL(request.url).pathname).toBe("/api/v1/citizen/requests");
    expect(request.headers.get("Idempotency-Key")).toBe(seen[0]?.headers.get("Idempotency-Key"));
    expect(await request.text()).toBe(JSON.stringify(helpV1));
  }
  expect((await box.list(scope))[0]).toMatchObject({ state: "confirmed", body: "", receipt: JSON.stringify({ request_id: sosId }) });
});

test("invalid coordinates, count and excess media stay local, denial keeps the saved request for review", async () => {
  const { box, seen, client } = setup(() => problem("citizen_blocked", 403));
  const scope = "citizen." + actor;
  await box.migrate();
  for (const edit of [{ location: { lat: 91, lon: 12 } }, { people_count: 501 }, { media_ids: Array.from({ length: 6 }, () => sosId) }]) {
    await expect(box.enqueue(scope, "citizen.help", "", { ...helpV1, ...edit })).rejects.toThrow();
  }
  expect(seen).toHaveLength(0);
  const id = await box.enqueue(scope, "citizen.help", "", helpV1);
  await box.sendHelp(client, actor, id, new AbortController().signal);
  expect((await box.list(scope))[0]).toMatchObject({ state: "review", last_error: "citizen_blocked" });
});

test("case changes replay by insertion order across operations, restart and a lost receipt", async () => {
  const { box, client, db, seen, tick } = setup((request, n) => n === 1 ? new Response(null, { status: 502 })
    : Response.json({ case_id: sosId, event_id: request.url.endsWith("/events") ? 123 : null }));
  await box.migrate();
  const signal = new AbortController().signal;
  const triage = await box.enqueue(actor, "case.triage", incident, { triage: "IMMEDIATE", note: "أولوية" }, sosId);
  const status = await box.enqueue(actor, "case.status", incident, { status: "ON_SCENE" }, sosId);
  const edit = await box.enqueue(actor, "case.edit", incident, { people_count: 4 }, sosId);
  const note = await box.enqueue(actor, "case.event", incident, { event_type: "NOTE", note: "عند الجسر" }, sosId);
  await box.sendCase(client, actor, incident, sosId, status, signal);
  await box.sendCase(client, incident, incident, sosId, triage, signal);
  await box.sendCase(client, actor, sosId, incident, triage, signal);
  await box.sendCase(client, actor, incident, incident, triage, signal);
  expect(seen).toHaveLength(0);
  await box.sendCase(client, actor, incident, sosId, triage, signal);
  expect(await box.caseHead(actor, incident, sosId)).toMatchObject({ id: triage, state: "unconfirmed" });
  await box.sendCase(client, actor, incident, sosId, status, signal);
  expect(seen).toHaveLength(1);
  tick(2000);
  const restored = outbox(db, { now: () => Date.parse("2026-12-15T09:00:02Z") });
  await restored.migrate();
  for (const key of [triage, status, edit, note]) {
    expect((await restored.caseHead(actor, incident, sosId))?.id).toBe(key);
    await restored.sendCase(client, actor, incident, sosId, key, signal);
  }
  expect(await restored.caseHead(actor, incident, sosId)).toBeUndefined();
  expect(seen.map(r => r.method)).toEqual(["POST", "POST", "POST", "PATCH", "POST"]);
  expect(seen.map(r => new URL(r.url).pathname.split("/").at(-1))).toEqual(["triage", "triage", "status", sosId, "events"]);
  expect(await seen[0]?.text()).toBe(await seen[1]?.text());
  expect(seen[0]?.headers.get("Idempotency-Key")).toBe(seen[1]?.headers.get("Idempotency-Key"));
  expect((await restored.list(actor)).every(c => c.state === "confirmed" && c.body === "")).toBe(true);
});

test("case validation, receipt binding and terminal review prevent overtaking", async () => {
  const { box, client, seen, tick } = setup((_, count) => count === 1 ? Response.json({ case_id: actor })
    : problem("case_transition_invalid", 409));
  await box.migrate();
  for (const [name, body] of [
    ["case.triage", { triage: "UNTRIAGED" }], ["case.status", { status: "TRANSPORTED" }],
    ["case.edit", {}], ["case.event", { event_type: "LOCATION", location: { lon: 0, lat: 91 } }],
    ["case.event", { event_type: "NOTE", note: "   " }],
  ] as const) await expect(box.enqueue(actor, name, incident, body, sosId)).rejects.toThrow();
  const signal = new AbortController().signal;
  const id = await box.enqueue(actor, "case.status", incident, { status: "EN_ROUTE" }, sosId);
  const next = await box.enqueue(actor, "case.event", incident, { event_type: "PHOTO", media_id: actor }, sosId);
  await box.sendCase(client, actor, incident, sosId, id, signal);
  expect(await box.caseHead(actor, incident, sosId)).toMatchObject({ state: "unconfirmed" });
  tick(2000);
  await box.sendCase(client, actor, incident, sosId, id, signal);
  expect(await box.caseHead(actor, incident, sosId)).toMatchObject({ state: "review", last_error: "case_transition_invalid" });
  await box.sendCase(client, actor, incident, sosId, next, signal);
  expect(seen).toHaveLength(2);
});

test("same-millisecond case notes keep insertion order despite reverse random identifiers", async () => {
  const { db, client, seen } = setup(() => Response.json({ case_id: sosId, event_id: 1 }));
  let n = 10;
  const box = outbox(db, { now: () => 1, random: () => "row-" + String(--n) });
  await box.migrate();
  const first = await box.enqueue(actor, "case.event", incident, { event_type: "NOTE", note: "first" }, sosId);
  await box.enqueue(actor, "case.event", incident, { event_type: "NOTE", note: "second" }, sosId);
  await box.sendCase(client, actor, incident, sosId, first, new AbortController().signal);
  expect(seen).toHaveLength(1);
  expect(await seen[0]?.json()).toMatchObject({ note: "first" });
});

test("case review and removal affect only the expected oldest change in the actor and incident", async () => {
  const { box } = setup(receipt);
  await box.migrate();
  const first = await box.enqueue(actor, "case.status", incident, { status: "EN_ROUTE" }, sosId);
  const second = await box.enqueue(actor, "case.status", incident, { status: "ON_SCENE" }, sosId);
  expect(await box.reviewCase(actor, incident, sosId, second)).toBe(0);
  expect(await box.reviewCase(actor, incident, actor, first)).toBe(0);
  expect(await box.removeCase(actor, incident, sosId, first)).toBe(0);
  expect(await box.reviewCase(actor, incident, sosId, first)).toBe(1);
  expect(await box.removeCase(incident, incident, sosId, first)).toBe(0);
  expect(await box.removeCase(actor, actor, sosId, first)).toBe(0);
  expect(await box.removeCase(actor, incident, sosId, first)).toBe(1);
  expect(await box.caseHead(actor, incident, sosId)).toMatchObject({ id: second, state: "queued" });
});

test("independent responder reports survive restart and only send the chosen exact payload", async () => {
  const { box, client, seen, db } = setup((_, count) => count === 1 ? new Response(null, { status: 502 }) :
    Response.json({ case_id: sosId }, { status: 201 }));
  await box.migrate();
  const body = { people_count: 3, location: { lat: 30, lon: 31 }, location_error_m: 8, note: "بالقرب من الجسر" };
  const first = await box.enqueue(actor, "case.report", incident, body);
  const second = await box.enqueue(actor, "case.report", incident, { ...body, people_count: 8 });
  const signal = new AbortController().signal;
  await box.sendReport(client, incident, incident, first, signal);
  await box.sendReport(client, actor, actor, first, signal);
  expect(seen).toHaveLength(0);
  await box.sendReport(client, actor, incident, second, signal);
  await box.sendReport(client, actor, incident, first, signal);
  expect(await seen[0]?.clone().json()).toEqual({ ...body, people_count: 8 });
  expect(await seen[1]?.json()).toEqual(body);
  expect(seen[0]?.url).toBe("https://api.example/api/v1/incidents/" + incident + "/cases");
  const restarted = outbox(db, { now: () => Date.parse("2026-12-15T09:00:02Z") });
  await restarted.migrate();
  const [saved] = await restarted.reports(actor, incident);
  if (!saved) throw new Error("Missing queued report");
  expect(reportBody(saved)).toEqual({ ...body, people_count: 8 });
  expect(await restarted.reports(actor, actor)).toEqual([]);
  await restarted.sendReport(client, actor, incident, second, signal);
  expect(await seen[2]?.text()).toEqual(await seen[0]?.text());
  expect(seen[2]?.headers.get("Idempotency-Key")).toBe(seen[0]?.headers.get("Idempotency-Key"));
  expect((await restarted.reports(actor, incident)).every(item => item.body === "" && item.receipt?.includes(sosId))).toBe(true);
});

test("invalid report coordinates and unbound receipts fail closed, review cleanup stays scoped", async () => {
  const { box, client } = setup(() => Response.json({ case_id: actor, event_id: 3 }));
  await box.migrate();
  const body = { people_count: 1, location: { lat: 30, lon: 31 }, location_error_m: 1 };
  await expect(box.enqueue(actor, "case.report", incident, { ...body, location: { lat: 95, lon: 0 } })).rejects.toThrow();
  await expect(box.enqueue(actor, "case.report", incident, { ...body, location_error_m: 0 })).rejects.toThrow();
  const id = await box.enqueue(actor, "case.report", incident, body);
  await box.sendReport(client, actor, incident, id, new AbortController().signal);
  expect((await box.reports(actor, incident))[0]?.state).toBe("unconfirmed");
  expect(await box.removeReport(actor, incident, id)).toBe(0);
  expect(await box.reviewReport(incident, incident, id)).toBe(0);
  expect(await box.reviewReport(actor, incident, id)).toBe(1);
  expect(await box.removeReport(actor, actor, id)).toBe(0);
  expect(await box.removeReport(actor, incident, id)).toBe(1);
});

test("a disk restart before send and after a lost SOS receipt preserves one key and one confirmation", async () => {
  const folder = mkdtempSync(join(tmpdir(), "rv-sos-"));
  const file = join(folder, "queue.db");
  const attempts: { key: string | null; bytes: string }[] = [];
  const client = gateway({ baseUrl: "https://api.example", send: async request => {
    attempts.push({ key: request.headers.get("Idempotency-Key"), bytes: await request.text() });
    return receipt();
  } });
  async function reopen(work: (box: ReturnType<typeof outbox>) => Promise<void>, interrupted = false) {
    const { raw, db } = sqlite(file);
    try {
      const box = outbox({ ...db, run(sql, values) {
        if (interrupted && sql.includes("SET state = 'confirmed'")) throw new Error("receipt write interrupted");
        return db.run(sql, values);
      } });
      await box.migrate();
      await work(box);
    } finally {
      raw.close();
    }
  }
  try {
    await reopen(async box => { await box.enqueue(actor, "sos.raise", incident, savedV1); });
    await reopen(async box => {
      expect(await box.pending(actor)).toBe(1);
      await expect(box.drain(client, actor, "sos")).rejects.toThrow("receipt write interrupted");
    }, true);
    await reopen(async box => {
      expect(await box.list(actor)).toMatchObject([{ state: "unconfirmed", attempts: 1 }]);
      expect(await box.list(sosId)).toEqual([]);
      await box.drain(client, sosId, "sos");
      expect(attempts).toHaveLength(1);
      await box.drain(client, actor, "sos");
    });
    await reopen(async box => {
      expect(await box.pending(actor)).toBe(0);
      expect(await box.list(actor)).toMatchObject([{ state: "confirmed", body: "", attempts: 2 }]);
      await box.drain(client, actor, "sos");
    });
    expect(attempts).toHaveLength(2);
    expect(attempts[0]?.key).toBeTruthy();
    expect(attempts[0]?.bytes).toBe(JSON.stringify(savedV1));
    expect(attempts[1]).toEqual(attempts[0]);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});
