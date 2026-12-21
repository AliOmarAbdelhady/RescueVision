import { ApiError } from "./problem";

// A bounded transfer queue. It owns order, pausing and retries. The caller owns the bytes and the contract.
export type TransferState = "waiting" | "sending" | "sent" | "failed";
export interface Transferred<T> { id: string; value: T; size: number; sent: number; state: TransferState; error?: unknown }
export interface QueueView<T> {
  items: readonly Transferred<T>[]; counts: Record<TransferState, number>;
  bytes: number; sent: number; paused: boolean; halted?: unknown; running: boolean;
}
type Send<T> = (value: T, signal: AbortSignal, acknowledged: (bytes: number) => void) => Promise<void>;

const refused: readonly number[] = [401, 403, 404];
const transient: readonly number[] = [0, 429, 502, 503, 504];

export function transfers<T>(send: Send<T>, { lanes = 4, retries = 2, pause = 1000 } = {}) {
  const items = new Map<string, Transferred<T>>();
  const active = new Map<string, AbortController>();
  const attempts = new Map<string, number>();
  const listeners = new Set<() => void>();
  let paused = false;
  let closed = false;
  let halted: unknown;
  let until = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let view: QueueView<T> | undefined;

  function changed() {
    view = undefined;
    listeners.forEach(listener => { listener(); });
  }
  function update(id: string, change: Partial<Transferred<T>>) {
    const item = items.get(id);
    if (item) items.set(id, { ...item, ...change });
  }
  function abort() {
    for (const controller of active.values()) controller.abort();
    active.clear();
  }
  function settle(id: string, error: unknown) {
    if (error instanceof ApiError && refused.includes(error.status)) {
      // Access to the incident is gone. Nothing in this queue may be sent any more.
      halted = error;
      update(id, { state: "waiting", sent: 0 });
      abort();
      for (const item of items.values()) if (item.state === "sending") update(item.id, { state: "waiting" });
      return;
    }
    const tried = (attempts.get(id) ?? 0) + 1;
    attempts.set(id, tried);
    if (error instanceof ApiError && transient.includes(error.status) && tried <= retries) {
      until = Math.max(until, Date.now() + (error.retryAfterMs ?? pause * 2 ** (tried - 1)));
      update(id, { state: "waiting" });
      return;
    }
    update(id, { state: "failed", error });
  }
  async function run(item: Transferred<T>) {
    const controller = new AbortController();
    active.set(item.id, controller);
    update(item.id, { state: "sending", error: undefined });
    const current = () => active.get(item.id) === controller;
    try {
      await send(item.value, controller.signal, bytes => {
        if (!current()) return;
        update(item.id, { sent: Math.min(item.size, Math.max(0, bytes)) });
        changed();
      });
      if (current()) update(item.id, { state: "sent", sent: item.size });
    } catch (error) {
      // A paused or removed item already left this lane.
      if (current()) settle(item.id, error);
    }
    if (current()) active.delete(item.id);
    changed();
    pump();
  }
  function pump() {
    clearTimeout(timer);
    if (paused || closed || halted) return;
    const wait = until - Date.now();
    if (wait > 0) { timer = setTimeout(pump, wait); return; }
    let started = false;
    for (const item of items.values()) {
      if (active.size >= lanes) break;
      if (item.state !== "waiting" || active.has(item.id)) continue;
      started = true;
      void run(item);
    }
    if (started) changed();
  }
  function snapshot(): QueueView<T> {
    if (view) return view;
    const counts = { waiting: 0, sending: 0, sent: 0, failed: 0 };
    let bytes = 0, sent = 0;
    for (const item of items.values()) {
      counts[item.state]++;
      bytes += item.size;
      sent += item.sent;
    }
    view = { items: [...items.values()], counts, bytes, sent, paused, halted, running: counts.sending > 0 };
    return view;
  }
  return {
    snapshot,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    add: (entries: readonly { id: string; value: T; size: number; sent?: number }[]) => {
      if (closed) return;
      for (const { id, value, size, sent = 0 } of entries) {
        if (!items.has(id)) items.set(id, { id, value, size, sent, state: "waiting" });
      }
      changed();
      pump();
    },
    pause: () => {
      paused = true;
      abort();
      for (const item of items.values()) if (item.state === "sending") update(item.id, { state: "waiting" });
      changed();
    },
    resume: () => {
      paused = false;
      halted = undefined;
      changed();
      pump();
    },
    retry: () => {
      for (const item of items.values()) {
        if (item.state !== "failed") continue;
        attempts.delete(item.id);
        update(item.id, { state: "waiting", error: undefined });
      }
      changed();
      pump();
    },
    close: () => {
      closed = true;
      clearTimeout(timer);
      abort();
      items.clear();
      changed();
    },
  };
}
export type Transfers<T> = ReturnType<typeof transfers<T>>;
