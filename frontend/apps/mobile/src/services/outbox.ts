import { getRandomBytesAsync, randomUUID } from "expo-crypto";
import { File } from "expo-file-system";
import * as SecureStore from "expo-secure-store";
import * as SQLite from "expo-sqlite";
import { outbox } from "@rescuevision/api";
import { compareLegacy, serialized } from "./queue-storage";

const legacy = "rescuevision-outbox.db";
const filename = "rescuevision-outbox-v2.db";
const slot = "rescuevision.outbox.v2";
function path(name: string) {
  const directory: unknown = SQLite.defaultDatabaseDirectory;
  if (typeof directory !== "string" || !directory.trim()) throw new Error("Queue directory unavailable");
  return directory + "/" + name;
}
const exists = (name: string) => new File("file://" + path(name)).exists;

async function remember(stage: "new" | "copy" | "verified" | "ready", key: string) {
  const value = stage + "." + key;
  await SecureStore.setItemAsync(slot, value, { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY });
  if (await SecureStore.getItemAsync(slot) !== value) throw new Error("Queue key unavailable");
}

async function identity(previous: boolean, current: boolean) {
  const stored = await SecureStore.getItemAsync(slot);
  if (stored === null && !current) {
    const key = Array.from(await getRandomBytesAsync(32), byte => byte.toString(16).padStart(2, "0")).join("");
    const stage = previous ? "copy" : "new";
    await remember(stage, key);
    return { stage, key };
  }
  const match = /^(new|copy|verified|ready)\.([a-f0-9]{64})$/.exec(stored ?? "");
  const stage = match?.[1], key = match?.[2];
  if (!key || !stage || (!current && (stage === "verified" || stage === "ready")) ||
    (stage === "copy" && !previous) || (previous && (stage === "ready" || stage === "new"))) {
    throw new Error("Queue key or storage state unavailable");
  }
  return { stage, key };
}

async function keyed(key: string) {
  const db = await SQLite.openDatabaseAsync(filename, { useNewConnection: true });
  try {
    await db.execAsync(`PRAGMA key = "x'${key}'"`);
    const cipher = await db.getFirstAsync<{ cipher_version: string }>("PRAGMA cipher_version");
    if (!cipher?.cipher_version) throw new Error("SQLCipher required");
    await db.execAsync("PRAGMA temp_store = MEMORY");
    await db.getFirstAsync("SELECT count(*) FROM sqlite_master");
    return db;
  } catch (error) {
    await db.closeAsync();
    throw error;
  }
}

export async function openOutbox() {
  const previous = exists(legacy);
  const { stage, key } = await identity(previous, exists(filename));
  if (stage === "new" || stage === "copy") {
    const initial = await keyed(key);
    try {
      // Do not reclaim sending leases before the verified byte-for-byte comparison.
      if (!await initial.getFirstAsync("SELECT 1 FROM sqlite_master WHERE name = 'outbox_schema'")) {
        await initial.withTransactionAsync(() => outbox(serialized(initial), { random: randomUUID }).migrate());
      }
      if (previous) await compareLegacy(initial, path(legacy), true);
    } finally {
      await initial.closeAsync();
    }
  }
  const db = await keyed(key);
  try {
    const version = await db.getFirstAsync<{ version: number }>("SELECT version FROM outbox_schema");
    if (version?.version !== 1) throw new Error("Invalid encrypted queue");
    if (stage !== "ready") {
      const check = await db.getFirstAsync<{ integrity_check: string }>("PRAGMA integrity_check");
      if (check?.integrity_check !== "ok") throw new Error("Queue verification failed");
      if (previous) {
        await compareLegacy(db, path(legacy), false);
        await remember("verified", key);
        await SQLite.deleteDatabaseAsync(legacy);
      }
      await remember("ready", key);
    }
    const box = outbox(serialized(db), { random: randomUUID });
    await box.migrate();
    return box;
  } catch (error) {
    await db.closeAsync();
    throw error;
  }
}

// A second migration in one process would reclaim an in-flight sending lease.
let opening: ReturnType<typeof openOutbox> | undefined;
export function deviceQueue() {
  opening ??= openOutbox().catch((error: unknown) => {
    opening = undefined;
    throw error;
  });
  return opening;
}
