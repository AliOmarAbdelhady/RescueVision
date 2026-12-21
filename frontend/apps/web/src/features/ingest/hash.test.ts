import { expect, test, vi } from "vitest";
import { hasher, HashError } from "./hash";

class Fake extends EventTarget {
  posted: { id: number; file: File }[] = [];
  terminate = vi.fn();
  postMessage(message: { id: number; file: File }) { this.posted.push(message); }
  reply(digest?: string) {
    this.dispatchEvent(new MessageEvent("message", { data: { id: this.posted.at(-1)?.id, digest } }));
  }
}
function setup() {
  const workers: Fake[] = [];
  const api = hasher(() => { const next = new Fake(); workers.push(next); return next as unknown as Worker; });
  return { workers, api };
}
const file = new File(["a"], "a.jpg");
const live = () => new AbortController().signal;
const posted = (worker: Fake | undefined, count: number) => vi.waitFor(() => { expect(worker?.posted).toHaveLength(count); });

test("files are hashed one after another on one thread", async () => {
  const { workers, api } = setup();
  const first = api.hash(file, live());
  const second = api.hash(file, live());
  await vi.waitFor(() => { expect(workers).toHaveLength(1); });
  await posted(workers[0], 1);
  workers[0]?.reply("one");
  expect(await first).toBe("one");
  await posted(workers[0], 2);
  workers[0]?.reply("two");
  expect(await second).toBe("two");
  expect(workers).toHaveLength(1);
});

test("an unreadable file fails alone", async () => {
  const { workers, api } = setup();
  const first = api.hash(file, live());
  const refused = expect(first).rejects.toBeInstanceOf(HashError);
  const second = api.hash(file, live());
  await vi.waitFor(() => { expect(workers[0]?.posted).toHaveLength(1); });
  workers[0]?.reply();
  await refused;
  await posted(workers[0], 2);
  workers[0]?.reply("ok");
  expect(await second).toBe("ok");
});

test("cancelling replaces the thread and the next file still works", async () => {
  const { workers, api } = setup();
  const controller = new AbortController();
  const first = api.hash(file, controller.signal);
  const stopped = expect(first).rejects.toThrow();
  await vi.waitFor(() => { expect(workers[0]?.posted).toHaveLength(1); });
  controller.abort();
  await stopped;
  expect(workers[0]?.terminate).toHaveBeenCalledOnce();
  const next = api.hash(file, live());
  await vi.waitFor(() => { expect(workers[1]?.posted).toHaveLength(1); });
  workers[1]?.reply("next");
  expect(await next).toBe("next");
});
