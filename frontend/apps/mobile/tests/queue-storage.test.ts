import { DatabaseSync } from "node:sqlite";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { outbox, type Value } from "@rescuevision/api";
import { sqlite } from "@rescuevision/api/src/test-sqlite";
import { openOutbox } from "../src/services/outbox";

let mockDir: string;
let mockMissingDirectory = false;
let mockSlot: string | null;
let mockCipher: boolean;
let mockInterrupt: boolean;
const mockConnections = new Set<DatabaseSync>();
const legacy = "rescuevision-outbox.db";
const encrypted = "rescuevision-outbox-v2.db";
const actor = "01939a00-0000-7000-8000-000000000004";
const incident = "01939a00-0000-7000-8000-0000000000f1";
const body = { location: { lat: 30, lon: 31 }, location_error_m: 5, message: "مساعدة" };

jest.mock("expo-crypto", () => ({
  getRandomBytesAsync: () => Promise.resolve(new Uint8Array(32).fill(42)),
  randomUUID: () => jest.requireActual<typeof import("node:crypto")>("node:crypto").randomUUID(),
}));
jest.mock("expo-file-system", () => ({
  File: class {
    exists: boolean;
    constructor(name: string) {
      this.exists = jest.requireActual<typeof import("node:fs")>("node:fs").existsSync(name.slice(7));
    }
  },
}));
jest.mock("expo-secure-store", () => ({
  getItemAsync: () => Promise.resolve(mockSlot),
  setItemAsync: (_slot: string, value: string) => { mockSlot = value; return Promise.resolve(); },
  WHEN_UNLOCKED_THIS_DEVICE_ONLY: 1,
}));
jest.mock("expo-sqlite", () => ({
  get defaultDatabaseDirectory() { return mockMissingDirectory ? undefined : mockDir; },
  openDatabaseAsync: (name: string) => Promise.resolve(mockOpen(name)),
  deleteDatabaseAsync: (name: string) => {
    if (mockInterrupt) throw new Error("interrupted retirement");
    jest.requireActual<typeof import("node:fs")>("node:fs").unlinkSync(mockDir + "/" + name);
    return Promise.resolve();
  },
}));

// Node exercises SQLite ordering and crash recovery. Only native builds can verify encryption.
function mockOpen(name: string) {
  const raw = new DatabaseSync(join(mockDir, name));
  mockConnections.add(raw);
  return {
    execAsync(sql: string) { raw.exec(sql); return Promise.resolve(); },
    runAsync(sql: string, values: Value[]) { return Promise.resolve(raw.prepare(sql).run(...values)); },
    getAllAsync(sql: string, values: Value[] = []) { return Promise.resolve(raw.prepare(sql).all(...values)); },
    getFirstAsync(sql: string) {
      if (sql === "PRAGMA cipher_version") return Promise.resolve(mockCipher ? { cipher_version: "test" } : null);
      return Promise.resolve(raw.prepare(sql).get());
    },
    closeAsync() { raw.close(); mockConnections.delete(raw); return Promise.resolve(); },
    async withTransactionAsync(work: () => Promise<void>) {
      raw.exec("BEGIN");
      try {
        await work();
        raw.exec("COMMIT");
      } catch (error) {
        raw.exec("ROLLBACK");
        throw error;
      }
    },
  };
}
beforeEach(() => {
  mockMissingDirectory = false;
  mockDir = mkdtempSync(join(tmpdir(), "rv-device-"));
  mockSlot = null;
  mockCipher = true;
  mockInterrupt = false;
});
afterEach(() => {
  for (const raw of mockConnections) raw.close();
  mockConnections.clear();
  rmSync(mockDir, { force: true, recursive: true });
});
async function seed() {
  const { db, raw } = sqlite(join(mockDir, legacy));
  try {
    const box = outbox(db);
    await box.migrate();
    await box.enqueue(actor, "sos.raise", incident, body);
    await box.take(actor, "sos");
    return (await box.list(actor))[0];
  } finally {
    raw.close();
  }
}

test("retry after verified reopen preserves the original payload, lease recovery and key", async () => {
  const row = await seed();
  mockInterrupt = true;
  await expect(openOutbox()).rejects.toThrow("interrupted retirement");
  expect(existsSync(join(mockDir, legacy))).toBe(true);
  mockInterrupt = false;
  const box = await openOutbox();
  expect(await box.list(actor)).toEqual([{ ...row, state: "unconfirmed", lease_until: null }]);
  expect(existsSync(join(mockDir, legacy))).toBe(false);
});

test("a conflict preserves both databases", async () => {
  await seed();
  mockInterrupt = true;
  await expect(openOutbox()).rejects.toThrow("interrupted retirement");
  mockInterrupt = false;
  const file = sqlite(join(mockDir, legacy));
  file.raw.exec("UPDATE outbox SET attempts = 5");
  file.raw.close();
  await expect(openOutbox()).rejects.toThrow("Conflicting");
  expect(existsSync(join(mockDir, legacy))).toBe(true);
  expect(existsSync(join(mockDir, encrypted))).toBe(true);
});

test("missing cipher or lost key never opens a plaintext fallback", async () => {
  await seed();
  mockCipher = false;
  await expect(openOutbox()).rejects.toThrow("SQLCipher required");
  mockCipher = true;
  mockSlot = null;
  await expect(openOutbox()).rejects.toThrow("storage state");
  expect(mockSlot).toBeNull();
  expect(existsSync(join(mockDir, legacy))).toBe(true);
});

test("fresh installation serializes concurrent saves and recovers the same queue on reopen", async () => {
  const box = await openOutbox();
  const saved = await Promise.all([box.enqueue(actor, "sos.raise", incident, body),
    box.enqueue(actor, "sos.raise", incident, { ...body, message: "Help" })]);
  const rows = await box.list(actor);
  expect(new Set(rows.map(row => row.id))).toEqual(new Set(saved));
  const key = mockSlot;
  const reopened = await openOutbox();
  expect(mockSlot).toBe(key);
  expect(await reopened.list(actor)).toEqual(rows);
});

test("a missing ready file cannot silently start an empty queue", async () => {
  await openOutbox();
  for (const raw of mockConnections) raw.close();
  mockConnections.clear();
  rmSync(join(mockDir, encrypted));
  await expect(openOutbox()).rejects.toThrow("storage state");
  expect(existsSync(join(mockDir, encrypted))).toBe(false);
});

test("missing database directory fails before creating a queue key or database", async () => {
  mockMissingDirectory = true;
  await expect(openOutbox()).rejects.toThrow("Queue directory unavailable");
  expect(mockSlot).toBeNull();
  expect(existsSync(join(mockDir, encrypted))).toBe(false);
});

test.each(["Near the bridge", "بالقرب من الجسر"])("disk restart isolates interrupted field and citizen retries (%s)", async note => {
  const before = await openOutbox();
  const proof = "citizen." + actor;
  await before.enqueue(actor, "case.report", incident, {
    people_count: 3, location: body.location, location_error_m: 8, note,
  });
  await before.enqueue(proof, "citizen.help", "", {
    request_type: "FIRE", location: body.location, location_accuracy_m: 10, description: note,
  });
  const field = await before.take(actor, "field");
  const citizen = await before.take(proof, "citizen");
  if (!field || field === "waiting" || !citizen || citizen === "waiting") throw new Error("Missing sending lease");
  for (const raw of mockConnections) raw.close();
  mockConnections.clear();

  const after = await openOutbox();
  expect(await after.list(actor)).toEqual([{ ...field, state: "unconfirmed", lease_until: null }]);
  expect(await after.list(proof)).toEqual([{ ...citizen, state: "unconfirmed", lease_until: null }]);
  expect(await after.take(actor, "citizen")).toBeUndefined();
  expect(await after.take(proof, "field")).toBeUndefined();
  expect(await after.take("citizen." + incident, "citizen")).toBeUndefined();
  expect(await after.take(actor, "field", actor)).toBeUndefined();
  expect(await after.take(actor, "field", incident)).toEqual({ ...field, attempts: 2 });
  expect(await after.take(proof, "citizen")).toEqual({ ...citizen, attempts: 2 });
});
