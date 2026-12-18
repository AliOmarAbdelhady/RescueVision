import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { ApiError } from "./problem";
import { transfers } from "./queue";

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });
const entry = (id: string, size = 10) => ({ id, value: id, size });
const flush = () => vi.advanceTimersByTimeAsync(0);

function controlled() {
  const open = new Map<string, { signal: AbortSignal; ack: (bytes: number) => void; done: () => void; fail: (error: unknown) => void }>();
  const send = vi.fn((id: string, signal: AbortSignal, ack: (bytes: number) => void) => new Promise<void>((resolve, reject) => {
    signal.addEventListener("abort", () => { reject(new DOMException("stopped", "AbortError")); });
    open.set(id, { signal, ack, done: resolve, fail: reject });
  }));
  return { open, send };
}

test("sends at most four at once and counts acknowledged bytes", async () => {
  const { open, send } = controlled();
  const queue = transfers(send);
  queue.add(["a", "b", "c", "d", "e"].map(id => entry(id)));
  expect(send).toHaveBeenCalledTimes(4);
  open.get("a")?.ack(6);
  expect(queue.snapshot()).toMatchObject({ bytes: 50, sent: 6, counts: { sending: 4, waiting: 1 } });
  open.get("a")?.done();
  await flush();
  expect(send).toHaveBeenCalledTimes(5);
  expect(queue.snapshot()).toMatchObject({ sent: 10, counts: { sent: 1, sending: 4, waiting: 0, failed: 0 } });
});

test("pause stops active transfers without failing them and resume continues", async () => {
  const { open, send } = controlled();
  const queue = transfers(send);
  queue.add([entry("a")]);
  const first = open.get("a");
  queue.pause();
  await flush();
  expect(first?.signal.aborted).toBe(true);
  expect(queue.snapshot()).toMatchObject({ paused: true, counts: { waiting: 1, failed: 0 } });
  first?.ack(9);
  expect(queue.snapshot().sent).toBe(0);
  queue.resume();
  expect(send).toHaveBeenCalledTimes(2);
  open.get("a")?.done();
  await flush();
  expect(queue.snapshot().counts.sent).toBe(1);
});

test("a quick pause and resume leaves one lane for the file", async () => {
  const { open, send } = controlled();
  const queue = transfers(send);
  queue.add([entry("a")]);
  queue.pause();
  queue.resume();
  await flush();
  expect(send).toHaveBeenCalledTimes(2);
  expect(queue.snapshot().counts).toMatchObject({ sending: 1, failed: 0 });
  open.get("a")?.done();
  await flush();
  expect(send).toHaveBeenCalledTimes(2);
  expect(queue.snapshot().counts.sent).toBe(1);
});

test("a busy server is waited for, then a lasting failure needs a person", async () => {
  const send = vi.fn(() => Promise.reject(new ApiError(503)));
  const queue = transfers(send, { pause: 100 });
  queue.add([entry("a")]);
  await flush();
  expect(send).toHaveBeenCalledTimes(1);
  await vi.advanceTimersByTimeAsync(99);
  expect(send).toHaveBeenCalledTimes(1);
  await vi.advanceTimersByTimeAsync(1);
  await vi.advanceTimersByTimeAsync(200);
  expect(send).toHaveBeenCalledTimes(3);
  expect(queue.snapshot().counts.failed).toBe(1);
  await vi.advanceTimersByTimeAsync(10_000);
  expect(send).toHaveBeenCalledTimes(3);
});

test("retry sends only the failed files again", async () => {
  let broken = true;
  const send = vi.fn((id: string) => id === "bad" && broken ? Promise.reject(new ApiError(422)) : Promise.resolve());
  const queue = transfers(send);
  queue.add([entry("good"), entry("bad")]);
  await flush();
  expect(queue.snapshot().counts).toMatchObject({ sent: 1, failed: 1 });
  broken = false;
  queue.retry();
  await flush();
  expect(send.mock.calls.map(([id]) => id)).toEqual(["good", "bad", "bad"]);
  expect(queue.snapshot().counts.sent).toBe(2);
});

test.each([401, 403, 404])("lost access stops every transfer (%s)", async status => {
  const { open, send } = controlled();
  const queue = transfers(send, { lanes: 2 });
  queue.add([entry("a"), entry("b"), entry("c")]);
  const other = open.get("b");
  open.get("a")?.fail(new ApiError(status));
  await flush();
  expect(other?.signal.aborted).toBe(true);
  expect(send).toHaveBeenCalledTimes(2);
  expect(queue.snapshot()).toMatchObject({ halted: { status }, counts: { waiting: 3, sending: 0, failed: 0 } });
});

test("a closed queue forgets its files and accepts no more", async () => {
  const { open, send } = controlled();
  const queue = transfers(send);
  const seen = vi.fn();
  queue.subscribe(seen);
  queue.add([entry("a")]);
  const signal = open.get("a")?.signal;
  queue.close();
  queue.add([entry("b")]);
  await flush();
  expect(signal?.aborted).toBe(true);
  expect(queue.snapshot().items).toEqual([]);
  expect(send).toHaveBeenCalledTimes(1);
  expect(seen).toHaveBeenCalled();
});
