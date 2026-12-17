import type { Database, Sql, Value } from "@rescuevision/api";
import type { SQLiteDatabase } from "expo-sqlite";

// Expo's exclusive helper opens another (unkeyed) connection. Keep every
// operation on one private handle and serialize reads as well as transactions.
export function serialized(db: SQLiteDatabase): Database {
  const direct: Sql = {
    exec: source => db.execAsync(source),
    run: async (source, params) => (await db.runAsync(source, [...params])).changes,
    all: <T>(source: string, params: readonly Value[]) => db.getAllAsync<T>(source, [...params]),
  };
  let tail = Promise.resolve();
  function schedule<T>(work: () => Promise<T>) {
    const result = tail.then(work);
    // Failure stays on the caller's promise. The next operation can still run.
    tail = result.then(() => undefined, () => undefined);
    return result;
  }
  return {
    exec: source => schedule(() => direct.exec(source)),
    run: (source, params) => schedule(() => direct.run(source, params)),
    all: <T>(source: string, params: readonly Value[]) => schedule(() => direct.all<T>(source, params)),
    transaction: work => schedule(() => db.withTransactionAsync(() => work(direct))),
  };
}

// Attach only the fixed, app-private previous database. Never place a key
// in a path or copy records through JS, which could expose queued payloads.
export async function compareLegacy(db: SQLiteDatabase, path: string, copy: boolean) {
  await db.runAsync("ATTACH DATABASE ? AS legacy KEY ''", [path]);
  try {
    await db.withTransactionAsync(async () => {
      const versions = await db.getAllAsync<{ version: number }>("SELECT version FROM legacy.outbox_schema");
      if (versions.length !== 1 || versions[0]?.version !== 1) throw new Error("Unknown legacy queue");
      const existing = await db.getFirstAsync("SELECT 1 FROM main.outbox LIMIT 1");
      if (copy && !existing) {
        await db.execAsync("INSERT INTO main.outbox SELECT * FROM legacy.outbox ORDER BY rowid");
      }
      // Compare every column and insertion order. Legacy deletions can leave rowid gaps.
      const mismatch = await db.getFirstAsync(`WITH
        old AS (SELECT row_number() OVER (ORDER BY rowid) AS seq, * FROM legacy.outbox),
        saved AS (SELECT row_number() OVER (ORDER BY rowid) AS seq, * FROM main.outbox)
        SELECT 1 WHERE EXISTS (SELECT * FROM old EXCEPT SELECT * FROM saved)
          OR EXISTS (SELECT * FROM saved EXCEPT SELECT * FROM old)`);
      if (mismatch) throw new Error("Conflicting queue contents");
    });
  } finally {
    await db.execAsync("DETACH DATABASE legacy");
  }
}
