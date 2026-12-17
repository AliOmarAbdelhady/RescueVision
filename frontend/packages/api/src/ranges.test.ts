import { expect, test, vi } from "vitest";
import { signedRanges } from "./objects";

const start = Date.now();
const stamp = new Date(start).toISOString().replace(/[-:]/g, "").slice(0, 15) + "Z";
const url = new URL("https://example.org/object?X-Amz-Date=" + stamp + "&X-Amz-Expires=60");
const chunk = (from: number, to: number, tag = '"v1"') => new Response(new Uint8Array(to - from + 1), {
  status: 206, headers: { "Content-Range": "bytes " + String(from) + "-" + String(to) + "/100",
    "Content-Length": String(to - from + 1), ETag: tag },
});

test("selected ranges are bounded, credentialless and pinned to one object", async () => {
  const send = vi.fn().mockResolvedValueOnce(chunk(0, 0)).mockResolvedValueOnce(chunk(90, 99)).mockResolvedValueOnce(chunk(0, 0, '"v2"'));
  const controller = new AbortController();
  const source = await signedRanges(url, start, controller.signal, send);
  expect(source.size).toBe(100);
  expect((await source.read(90, 10)).byteLength).toBe(10);
  expect(send).toHaveBeenLastCalledWith(url, expect.objectContaining({ headers: { Range: "bytes=90-99" },
    credentials: "omit", cache: "no-store", redirect: "error", referrerPolicy: "no-referrer" }));
  await expect(source.read(99, 2)).rejects.toThrow();
  await expect(source.read(0, 1)).rejects.toThrow();
  controller.abort();
  await expect(source.read(0, 1)).rejects.toThrow();
  expect(send).toHaveBeenCalledTimes(3);
});

test.each([new Response("whole"), new Response(null, { status: 403 }), chunk(1, 1), chunk(0, 0, "")])(
  "reject unsupported, denied, displaced or unversioned ranges %#", async response => {
    await expect(signedRanges(url, start, new AbortController().signal, () => Promise.resolve(response))).rejects.toThrow();
  });

test("an expired grant cannot start storage reads", async () => {
  const send = vi.fn();
  await expect(signedRanges(url, start - 61000, new AbortController().signal, send)).rejects.toThrow();
  expect(send).not.toHaveBeenCalled();
});
