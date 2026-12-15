import { afterEach, expect, test, vi } from "vitest";
import { gateway } from "./client";
import { imports, storageOrigin } from "./imports";

const id = "01939a00-0000-7000-8000-0000000000f1";
const complete = "01939a00-0000-7000-8000-0000000000a1";
const origin = "https://objects.example";
const signed = origin + "/bucket/quarantine/" + id + "?X-Amz-Signature=test";
const upload = { intent_id: id, expires_at: "2099-01-01T00:00:00Z", part_size: null, put_urls: [signed] };
const blob = new Blob(["{}"]);
afterEach(() => { vi.unstubAllGlobals(); });

function setup(grant = upload, receipt = id) {
  const requests: Request[] = [];
  const client = gateway({ baseUrl: "https://api.example", bearer: () => "staff", send: request => {
    requests.push(request);
    return Promise.resolve(request.url.endsWith("/complete") ?
      Response.json({ intent_id: receipt, status_url: "/status" }, { status: 202 }) : Response.json(grant, { status: 201 }));
  } });
  const api = imports(client, { actor: id, channel: "web" }, id);
  const controller = new AbortController();
  const issued = vi.fn();
  const transfer = (file = blob) => api.transfer(origin, file, id, complete, controller.signal, issued);
  return { requests, transfer, controller, issued };
}

test("signed PUT has no session credentials, redirect or referrer and completion has a distinct key", async () => {
  const put = vi.fn(() => Promise.resolve(new Response(null)));
  vi.stubGlobal("fetch", put);
  const { transfer, requests, issued, controller } = setup();
  expect(await transfer()).toBe(id);
  expect(issued).toHaveBeenCalledWith(id);
  expect(put).toHaveBeenCalledWith(new URL(signed), { method: "PUT", headers: { "Content-Type": "application/geo+json" },
    signal: controller.signal, body: blob, credentials: "omit", redirect: "error", referrerPolicy: "no-referrer" });
  expect(requests.map(request => request.headers.get("Idempotency-Key"))).toEqual([id, complete]);
  expect(await requests[0]?.json()).toEqual({ purpose: "BASE_MAP_IMPORT", declared_mime: "application/geo+json", multipart: false, size_bytes: 2 });
  expect(await requests[1]?.json()).toEqual({});
});

test("untrusted or expired destinations never receive bytes", async () => {
  const put = vi.fn();
  vi.stubGlobal("fetch", put);
  for (const value of [undefined, "http://objects.example", origin + "/path", "https://user@objects.example"]) {
    expect(storageOrigin(value)).toBeUndefined();
  }
  for (const address of [signed.replace("objects", "other"), signed.replace("quarantine", "public"),
    signed.split("?")[0] ?? "", signed.replace("https://", "https://user@")]) {
    await expect(setup({ ...upload, put_urls: [address] }).transfer()).rejects.toThrow();
  }
  await expect(setup({ ...upload, expires_at: "2000-01-01T00:00:00Z" }).transfer()).rejects.toMatchObject({ code: "upload_closed" });
  expect(put).not.toHaveBeenCalled();
});

test("interrupted transfer never completes, retry replays creation and checks the completion receipt", async () => {
  const put = vi.fn().mockRejectedValueOnce(new Error("unavailable")).mockResolvedValue(new Response(null));
  vi.stubGlobal("fetch", put);
  const { transfer, requests } = setup(upload, complete);
  await expect(transfer()).rejects.toThrow();
  expect(requests).toHaveLength(1);
  await expect(transfer()).rejects.toThrow();
  expect(requests.map(request => request.headers.get("Idempotency-Key"))).toEqual([id, id, complete]);
});

test("abort during object transfer prevents completion and invalid sizes never create an intent", async () => {
  const { transfer, controller, requests } = setup();
  vi.stubGlobal("fetch", () => { controller.abort(); return Promise.resolve(new Response(null)); });
  await expect(transfer(new Blob([]))).rejects.toThrow();
  await expect(transfer({ size: 33554433 } as Blob)).rejects.toThrow();
  expect(requests).toHaveLength(0);
  await expect(transfer()).rejects.toThrow();
  expect(requests).toHaveLength(1);
});

test("replayed creation cannot redirect the selected upload to another intent", async () => {
  const put = vi.fn();
  vi.stubGlobal("fetch", put);
  const client = gateway({ baseUrl: "https://api.example", send: () => Promise.resolve(Response.json(upload)) });
  const api = imports(client, { actor: id, channel: "web" }, id);
  await expect(api.transfer(origin, blob, id, complete, new AbortController().signal, vi.fn(), complete)).rejects.toThrow();
  expect(put).not.toHaveBeenCalled();
});
