import { afterEach, expect, test, vi } from "vitest";
import { gateway } from "./client";
import { intakePhoto, staffMedia, citizenMedia } from "./media";

const id = "01939a00-0000-7000-8000-0000000000f1";
const actor = "01939a00-0000-7000-8000-0000000000a1";
const incident = "01939a00-0000-7000-8000-0000000000b1";
const origin = "https://objects.example";
const blob = new Blob(["photo"], { type: "image/jpeg" });
const signed = origin + "/bucket/quarantine/" + actor + "?X-Amz-Signature=test";
const url = origin + "/bucket/incidents/" + incident + "/media/" + id + "?X-Amz-Signature=test";
const grant = { intent_id: id, put_urls: [signed], expires_at: "2099-01-01T00:00:00Z", part_size: null };
const accepted = { intent_id: id, expires_at: grant.expires_at, status: "ACCEPTED", result_id: id, reject_code: null };
const pending = { ...accepted, status: "PENDING", result_id: null };
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

function setup(responses: Response[]) {
  const requests: Request[] = [];
  const client = gateway({ baseUrl: "https://api.example", bearer: () => "staff", send: request => {
    requests.push(request);
    return Promise.resolve(responses.shift() ?? new Response(null, { status: 404 }));
  } });
  const api = staffMedia(client, { channel: "mobile", actor }, incident, origin);
  const draft = api.draft("SOS_PHOTO", blob, actor, incident);
  return { requests, api, draft, signal: new AbortController().signal };
}

test("pending retry checks ownership, replays exact creation and binds only accepted same-purpose media", async () => {
  const put = vi.fn().mockRejectedValueOnce(new Error("offline")).mockResolvedValue(new Response(null));
  vi.stubGlobal("fetch", put);
  const { draft, signal, api, requests } = setup([grant, pending, grant, { intent_id: id, status_url: "/status" },
    accepted].map(value => Response.json(value)));
  await expect(draft.transfer(signal)).rejects.toThrow();
  expect(draft.id()).toBe(id);
  expect(await draft.transfer(signal)).toBe(id);
  const row = await api.status(id, signal);
  expect(requests.map(r => r.headers.get("Idempotency-Key"))).toEqual([actor, null, actor, incident, null]);
  const body = { purpose: "SOS_PHOTO", declared_mime: "image/jpeg", incident_id: incident, multipart: false, size_bytes: 5 };
  expect(await requests[0]?.json()).toEqual(body);
  expect(await requests[2]?.json()).toEqual(body);
  expect(await requests[3]?.json()).toEqual({});
  expect(put).toHaveBeenCalledWith(new URL(signed), { method: "PUT", body: blob, signal, credentials: "omit",
    redirect: "error", referrerPolicy: "no-referrer", headers: { "Content-Type": "image/jpeg" } });
  expect(draft.accepted(row, actor, incident, "SOS_PHOTO")).toBe(id);
  expect(draft.accepted(row, id, incident, "SOS_PHOTO")).toBeUndefined();
  expect(draft.accepted(row, actor, id, "SOS_PHOTO")).toBeUndefined();
  expect(draft.accepted(row, actor, incident, "CASE_PHOTO")).toBeUndefined();
  expect(draft.accepted({ ...row, status: "VERIFYING" }, actor, incident, "SOS_PHOTO")).toBeUndefined();
});

test("expiry, foreign status, wrong formats and mismatched receipts cannot promote a photo", async () => {
  const put = vi.fn();
  vi.stubGlobal("fetch", put);
  const { draft, api, signal } = setup([Response.json({ ...grant, expires_at: "2000-01-01T00:00:00Z" }),
    Response.json({ ...accepted, intent_id: actor })]);
  await expect(draft.transfer(signal)).rejects.toMatchObject({ code: "upload_closed" });
  await expect(api.status(id, signal)).rejects.toThrow();
  await expect(api.status(id, signal)).rejects.toMatchObject({ status: 404 });
  expect(() => api.draft("SOS_PHOTO", new Blob(["x"]), actor, incident)).toThrow();
  expect(() => api.draft("SOS_PHOTO", new Blob([], { type: "image/png" }), actor, incident)).toThrow();
  expect(put).not.toHaveBeenCalled();
});

test("each read obtains a new authorized grant, and signed URLs never enter returned data", async () => {
  const get = vi.fn(() => Promise.resolve(new Response(blob, { headers: { "Content-Length": "5" } })));
  vi.stubGlobal("fetch", get);
  const { api, signal } = setup([Response.json({ url, expires_in: 60 }), new Response(null, { status: 403 })]);
  expect(await (await api.download(id, signal)).text()).toBe("photo");
  await expect(api.download(id, signal)).rejects.toMatchObject({ status: 403 });
  expect(get).toHaveBeenCalledTimes(1);
  expect(get).toHaveBeenCalledWith(new URL(url), { signal, credentials: "omit", redirect: "error", cache: "no-store",
    referrerPolicy: "no-referrer" });
});

test("cross-incident, cross-origin, wrong object and expired grants send no object request", async () => {
  const get = vi.fn();
  vi.stubGlobal("fetch", get);
  for (const address of [url.replace(incident, actor), url.replace("objects", "external"), url.replace(id, actor)]) {
    const { api, signal } = setup([Response.json({ url: address, expires_in: 60 })]);
    await expect(api.download(id, signal)).rejects.toThrow();
  }
  vi.useFakeTimers();
  const { api, signal } = setup([Response.json({ url, expires_in: 60 })]);
  const work = api.download(id, signal);
  vi.setSystemTime(Date.now() + 61000);
  await expect(work).rejects.toThrow();
  expect(get).not.toHaveBeenCalled();
});

test("citizen media uses only CIT-06/07/24, no incident or staff purpose, and the same proof for acceptance", async () => {
  const requests: Request[] = [];
  const responses = [grant, { intent_id: id, status_url: "/status" }, accepted];
  const client = gateway({ baseUrl: "https://api.example", bearer: () => "citizen", send: request => {
    requests.push(request);
    return Promise.resolve(Response.json(responses.shift()));
  } });
  let proof = actor;
  const send = vi.fn().mockResolvedValue(new Response(null));
  const api = citizenMedia(client, () => proof, origin, send);
  const draft = api.draft(blob, actor, incident);
  const signal = new AbortController().signal;
  await draft.transfer(signal);
  const row = await api.status(id, signal);
  expect(requests.map(request => new URL(request.url).pathname)).toEqual(["", "/" + id + "/complete", "/" + id]
    .map(suffix => "/api/v1/citizen/media/upload-intents" + suffix));
  expect(requests.map(request => request.headers.get("Idempotency-Key"))).toEqual([actor, incident, null]);
  expect(await requests[0]?.json()).toEqual({ declared_mime: "image/jpeg", multipart: false, size_bytes: 5 });
  expect(send).toHaveBeenCalledWith(new URL(signed), expect.objectContaining({ credentials: "omit", headers: { "Content-Type": "image/jpeg" } }));
  expect(draft.accepted({ ...row, status: "VERIFYING" })).toBeUndefined();
  expect(draft.accepted(row)).toBe(id);
  proof = incident;
  expect(draft.accepted(row)).toBeUndefined();
});

test("intake accepts only selected citizen media and keeps staff paths separate", async () => {
  const citizen = url.replace("incidents/" + incident, "citizens/" + actor);
  const get = vi.fn().mockResolvedValue(new Response(blob, { headers: { "content-length": "5" } }));
  const signal = new AbortController().signal;
  const api = (address: string) => gateway({ baseUrl: "https://api.example",
    send: () => Promise.resolve(Response.json({ url: address, expires_in: 60 })) });
  for (const invalid of [url, citizen.replace(actor, "unknown"), citizen.replace(id, incident), citizen.replace(origin, "https://other.example")]) {
    await expect(intakePhoto(api(invalid), origin, [id], id, signal, get)).rejects.toThrow();
  }
  await expect(intakePhoto(api(citizen), origin, [actor], id, signal, get)).rejects.toThrow();
  await expect(staffMedia(api(citizen), { actor, channel: "web" }, incident, origin, get).download(id, signal)).rejects.toThrow();
  expect(get).not.toHaveBeenCalled();
  expect(await (await intakePhoto(api(citizen), origin, [id], id, signal, get)).text()).toBe("photo");
  expect(get).toHaveBeenCalledWith(new URL(citizen), { signal, credentials: "omit", redirect: "error",
    cache: "no-store", referrerPolicy: "no-referrer" });
});
