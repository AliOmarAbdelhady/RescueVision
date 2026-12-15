import { DatabaseSync } from "node:sqlite";
import type { Database, Sql, Value } from "./outbox";

// node:sqlite runs the same SQL the device runs through expo-sqlite.
export function sqlite(file = ":memory:") {
  const raw = new DatabaseSync(file);
  const sql: Sql = {
    exec: source => {
      raw.exec(source);
      return Promise.resolve();
    },
    run: (source, params: readonly Value[]) => Promise.resolve(Number(raw.prepare(source).run(...params).changes)),
    all: <T>(source: string, params: readonly Value[]) => Promise.resolve(raw.prepare(source).all(...params) as T[]),
  };
  const db: Database = {
    ...sql,
    async transaction(work) {
      raw.exec("BEGIN IMMEDIATE");
      try {
        await work(sql);
        raw.exec("COMMIT");
      } catch (error) {
        raw.exec("ROLLBACK");
        throw error;
      }
    },
  };
  return { raw, db };
}
