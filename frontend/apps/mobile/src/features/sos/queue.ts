import { useCallback, useEffect, useRef, useState } from "react";
import { AppState } from "react-native";
import { OutboxError, type Command, type Gateway, type Outbox } from "@rescuevision/api";
import { deviceQueue } from "../services";

type Failure = "sosStorage" | "sosFull" | "sosSession";
type Work = (box: Outbox) => Promise<unknown>;

export function useQueue(client: Gateway, actor: string, enabled: boolean) {
  const [rows, show] = useState<Command[]>();
  const [error, report] = useState<Failure>();
  const [busy, lock] = useState(false);
  const [warning, warn] = useState(false);
  const active = useRef(true);
  const running = useRef(false);
  const leaving = useRef(false);

  const run = useCallback(async (work?: Work) => {
    if (running.current || leaving.current || warning || !enabled) return false;
    running.current = true;
    lock(true);
    report(undefined);
    let saved = false;
    try {
      const box = await deviceQueue();
      const unavailable = () => !active.current || leaving.current;
      if (unavailable()) return false;
      if (work) {
        await work(box);
        saved = true;
      }
      show(await box.list(actor));
      if (unavailable() || AppState.currentState === "background") return saved;
      const result = await box.drain(client, actor, "sos", 1);
      if (result === "paused") report("sosSession");
      show(await box.list(actor));
      return saved;
    } catch (error) {
      report(error instanceof OutboxError && error.code === "outbox_full" ? "sosFull" : "sosStorage");
      return saved;
    } finally {
      running.current = false;
      lock(false);
    }
  }, [actor, client, enabled, warning]);

  useEffect(() => {
    active.current = true;
    const refresh = () => { run().catch(() => { report("sosStorage"); }); };
    refresh();
    const subscription = AppState.addEventListener("change", state => {
      if (state === "active") refresh();
    });
    return () => { active.current = false; subscription.remove(); };
  }, [run]);

  useEffect(() => {
    if (busy || warning || error) return;
    const due = rows?.find(row => row.lane === "sos" && (row.state === "queued" || row.state === "unconfirmed"));
    if (!due) return;
    const timer = setTimeout(() => {
      run().catch(() => { report("sosStorage"); });
    }, Math.min(300_000, Math.max(1000, due.next_at - Date.now())));
    return () => { clearTimeout(timer); };
  }, [rows, busy, warning, error, run]);

  async function logout(finish: () => void) {
    if (running.current || leaving.current) return;
    leaving.current = true;
    lock(true);
    try {
      const box = await deviceQueue();
      if (!warning && await box.pending(actor)) {
        warn(true);
        return;
      }
      await box.purge(actor);
      finish();
    } catch {
      report("sosStorage");
    } finally {
      leaving.current = false;
      lock(false);
    }
  }
  return { rows, error, busy, warning, warn, run, logout };
}

export type Queue = ReturnType<typeof useQueue>;
