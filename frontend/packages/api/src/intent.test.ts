import { expect, test } from "vitest";
import { intent } from "./intent";
import { ApiError } from "./problem";

function keys() {
  let n = 0;
  return () => `key-${String(++n)}`;
}

test("a retry of the same body reuses its key and a changed body gets a new one", async () => {
  const attempt = intent(keys());
  const seen: string[] = [];
  const fail = (key: string) => { seen.push(key); return Promise.reject(new ApiError(0)); };
  await expect(attempt.send({ a: 1 }, fail)).rejects.toThrow();
  await expect(attempt.send({ a: 1 }, fail)).rejects.toThrow();
  await expect(attempt.send({ a: 2 }, fail)).rejects.toThrow();
  expect(seen).toEqual(["key-1", "key-1", "key-2"]);
});

test("success or a reused or expired key ends the intent", async () => {
  const attempt = intent(keys());
  const seen: string[] = [];
  await attempt.send({ a: 1 }, key => { seen.push(key); return Promise.resolve(true); });
  await expect(attempt.send({ a: 1 }, key => { seen.push(key); return Promise.reject(new ApiError(409, "idempotency_key_reused")); })).rejects.toThrow();
  await expect(attempt.send({ a: 1 }, key => { seen.push(key); return Promise.reject(new ApiError(409, "idempotency_key_expired")); })).rejects.toThrow();
  await attempt.send({ a: 1 }, key => { seen.push(key); return Promise.resolve(true); });
  expect(seen).toEqual(["key-1", "key-2", "key-3", "key-4"]);
});
