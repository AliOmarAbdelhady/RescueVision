import { randomUUID } from "expo-crypto";
import * as SQLite from "expo-sqlite";
import { outbox, type Database, type Sql, type Value } from "@rescuevision/api";

function adapt(db: SQLite.SQLiteDatabase): Sql {
  return {
    exec: source => db.execAsync(source),
    run: async (source, params: readonly Value[]) => (await db.runAsync(source, [...params])).changes,
    all: (source, params: readonly Value[]) => db.getAllAsync(source, [...params]),
  };
}

// The device queue for field commands. Only this file touches expo-sqlite.
export async function openOutbox(name = "rescuevision-outbox.db") {
  const db = await SQLite.openDatabaseAsync(name);
  const database: Database = {
    ...adapt(db),
    transaction: work => db.withExclusiveTransactionAsync(txn => work(adapt(txn))),
  };
  const box = outbox(database, { random: randomUUID });
  await box.migrate();
  return box;
}

// Migrate only once per process. Reopening while a request is in flight
// would reclaim the live sending lease as if the app had restarted.
let opening: ReturnType<typeof openOutbox> | undefined;
export function deviceQueue() {
  opening ??= openOutbox().catch((error: unknown) => {
    opening = undefined;
    throw error;
  });
  return opening;
}
