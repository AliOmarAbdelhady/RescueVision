// One background thread hashes one file at a time, so the console stays responsive during a large batch.
type Reply = MessageEvent<{ id: number; digest?: string }>;
export class HashError extends Error {}

export function hasher(create = () => new Worker(new URL("./hash.worker.ts", import.meta.url), { type: "module" })) {
  let worker: Worker | undefined;
  let last = 0;
  let turn: Promise<unknown> = Promise.resolve();
  function stop() {
    worker?.terminate();
    worker = undefined;
  }
  function run(file: File, signal: AbortSignal) {
    signal.throwIfAborted();
    const current = worker ??= create();
    const id = ++last;
    return new Promise<string>((resolve, reject) => {
      const settle = (done: () => void) => {
        current.removeEventListener("message", reply);
        current.removeEventListener("error", broken);
        signal.removeEventListener("abort", aborted);
        done();
      };
      const reply = ({ data }: Reply) => {
        if (data.id !== id) return;
        const { digest } = data;
        settle(() => { if (digest) resolve(digest); else reject(new HashError("unreadable")); });
      };
      const broken = () => { settle(() => { stop(); reject(new HashError("worker")); }); };
      // Reading a large file cannot be interrupted from outside, so the thread is replaced.
      const aborted = () => { settle(() => { stop(); reject(signal.reason as Error); }); };
      current.addEventListener("message", reply);
      current.addEventListener("error", broken);
      signal.addEventListener("abort", aborted, { once: true });
      current.postMessage({ id, file });
    });
  }
  return {
    hash: (file: File, signal: AbortSignal) => {
      const result = turn.then(() => run(file, signal));
      turn = result.catch(() => undefined);
      return result;
    },
    stop,
  };
}
export type Hasher = ReturnType<typeof hasher>;
