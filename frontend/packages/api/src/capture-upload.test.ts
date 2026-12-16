import { afterEach, expect, test, vi } from "vitest";
import { gateway } from "./client";
import { captureUpload } from "./capture-upload";

const id = "01939a00-0000-7000-8000-0000000000f1";
const complete = "01939a00-0000-7000-8000-0000000000a1";
const origin = "https://objects.example";
const signed = origin + "/bucket/quarantine/" + id + "?X-Amz-Signature=test";
const urls = [1, 2].map(n => signed + "&uploadId=one&partNumber=" + String(n));
const size = 8 * 1024 * 1024;
const file = new Blob([new Uint8Array(size), "abc"], { type: "image/jpeg" });
const spec = { multipart: true, media_kind: "PHOTO", spectral_band: "RGB" } as const;
const tag = (n: number) => '"' + String(n).repeat(32) + '"';
afterEach(() => { vi.unstubAllGlobals(); });
function setup(targets = urls, multi = true) {
  const requests: Request[] = [];
  let fail = false;
  let now = Date.now();
  const client = gateway({ now: () => now, baseUrl: "https://api.example", send: request => {
    requests.push(request);
    if (request.url.endsWith("/complete")) return Promise.resolve(fail ? new Response(null, { status: 503 }) :
      Response.json({ intent_id: id, status_url: "/status" }, { status: 202 }));
    return Promise.resolve(Response.json({ intent_id: id, expires_at: "2099-01-01T00:00:00Z",
      part_size: multi ? size : null, put_urls: targets }, { status: 201 }));
  } });
  const api = captureUpload(client, { actor: id, channel: "web" }, id, complete);
  let n = 0;
  const draft = api.prepare(origin, file, { ...spec, multipart: multi }, () => ++n === 1 ? id : complete);
  const progress = vi.fn();
  return { api, requests, progress, advance: () => { now += 60000; }, lose: (v: boolean) => { fail = v; },
    send: () => draft.send(new AbortController().signal, vi.fn(), progress) };
}
test("resume the same upload after a lost second part with ordered ETags and distinct command keys", async () => {
  const { send, requests, progress } = setup();
  const put = vi.fn<(url: URL, init: RequestInit) => Promise<Response>>()
    .mockResolvedValueOnce(new Response(null, { headers: { ETag: tag(1) } }))
    .mockRejectedValueOnce(new Error("offline"))
    .mockResolvedValueOnce(new Response(null, { headers: { ETag: tag(2) } }));
  vi.stubGlobal("fetch", put);
  await expect(send()).rejects.toThrow();
  expect(await send()).toBe(id);
  expect(put.mock.calls.map(([url]) => url.searchParams.get("partNumber"))).toEqual(["1", "2", "2"]);
  expect(put.mock.calls.map(([, init]) => init.body instanceof Blob && init.body.size)).toEqual([size, 3, 3]);
  expect(put.mock.calls[0]?.[1]).toMatchObject({ credentials: "omit", redirect: "error", referrerPolicy: "no-referrer" });
  expect(progress.mock.calls).toEqual([[1, 2], [2, 2]]);
  expect(requests.map(r => r.headers.get("Idempotency-Key"))).toEqual([id, id, complete]);
  expect(await requests[2]?.json()).toEqual({ multipart_etags: [1, 2].map(n => ({ part_number: n, etag: tag(n) })) });
});
test("lost completion repeats only the identical command", async () => {
  const { lose, send, requests, advance } = setup([signed], false);
  const put = vi.fn().mockResolvedValue(new Response(null));
  vi.stubGlobal("fetch", put);
  lose(true);
  await expect(send()).rejects.toThrow();
  lose(false);
  await expect(send()).rejects.toMatchObject({ code: "rate_limited" });
  advance();
  expect(await send()).toBe(id);
  expect(put).toHaveBeenCalledTimes(1);
  expect(requests.map(r => r.headers.get("Idempotency-Key"))).toEqual([id, complete, complete]);
  expect(await requests[1]?.json()).toEqual({});
  expect(await requests[2]?.json()).toEqual({});
});
test("refuse invalid media or frame declarations, reordered grants, and absent ETags", async () => {
  const put = vi.fn().mockResolvedValue(new Response(null));
  vi.stubGlobal("fetch", put);
  const { api, requests, send } = setup([...urls].reverse());
  expect(() => api.prepare(origin, file, { ...spec, media_kind: "VIDEO_FRAME" })).toThrow();
  expect(() => api.prepare(origin, new Blob(["x"]), spec)).toThrow();
  expect(requests).toEqual([]);
  await expect(send()).rejects.toThrow();
  expect(put).not.toHaveBeenCalled();
  const next = setup();
  await expect(next.send()).rejects.toThrow();
  expect(next.requests).toHaveLength(1);
});
