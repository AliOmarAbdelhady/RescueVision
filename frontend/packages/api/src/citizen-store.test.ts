import { expect, test } from "vitest";
import { citizenStore } from "./citizen-store";
import { outbox } from "./outbox";
import { sqlite } from "./test-sqlite";

const first = "01939a00-0000-7000-8000-000000000001";
const second = "01939a00-0000-7000-8000-000000000002";
const session = JSON.stringify({ access_token: "fixture", expires_at: "2099-01-01T00:00:00Z" });
const help = { request_type: "FIRE", location: { lat: 31, lon: 30 }, location_accuracy_m: 10 };
async function setup(saved: string | null = null) {
  const box = outbox(sqlite().db);
  await box.migrate();
  const store = {
    read: () => Promise.resolve(saved),
    write: (value: string) => { saved = value; return Promise.resolve(); },
    remove: () => { saved = null; return Promise.resolve(); },
  };
  return { box, store, create: (id: string) => citizenStore(store, () => Promise.resolve(box), () => id) };
}

test("a restart reopens only this proof and expiry leaves an isolated warning without credentials", async () => {
  const { box, store, create } = await setup();
  const local = create(first);
  await local.write(session);
  await box.enqueue("citizen." + first, "citizen.help", "", help);
  await box.enqueue("citizen." + second, "citizen.help", "", help);
  const restart = create(second);
  expect(await restart.read()).toBe(session);
  expect(restart.proof()).toBe(first);
  expect(await restart.pending()).toBe(true);
  await restart.remove();
  expect(JSON.parse(await store.read() ?? "{}")).toEqual({ proof: first, session: null });
  const expired = create(second);
  expect(await expired.read()).toBeNull();
  await expect(expired.write(session)).rejects.toThrow();
  await expect(expired.discard(second)).rejects.toThrow();
  await expired.discard(first);
  expect(await box.list("citizen." + first)).toHaveLength(0);
  expect(await box.list("citizen." + second)).toHaveLength(1);
  await expired.write(session);
  expect(expired.proof()).toBe(second);
});

test("upgrade assigns a namespace once, and a clean logout drops it", async () => {
  const { create, store } = await setup(session);
  const legacy = create(first);
  expect(await legacy.read()).toBe(session);
  expect(legacy.proof()).toBe(first);
  const again = create(second);
  await again.read();
  expect(again.proof()).toBe(first);
  await again.remove();
  expect(await store.read()).toBeNull();
});

test("failed secure storage read cannot silently erase a pending namespace", async () => {
  const { box, store } = await setup(session);
  const local = citizenStore({ ...store, read: () => Promise.reject(new Error("locked")) }, () => Promise.resolve(box), () => first);
  await expect(local.read()).rejects.toThrow("locked");
  await expect(local.remove()).rejects.toThrow();
  expect(await store.read()).toBe(session);
});

test("only a verified current proof can submit, recover or retry a request", async () => {
  const { citizenSession } = await import("./citizen");
  const { box, create } = await setup(session);
  const local = create(first);
  const seen: Request[] = [];
  const api = citizenSession("https://api.example", local, request => {
    if (request.url.endsWith("/me")) return Promise.resolve(Response.json({ preferred_language: "ar", phone_verified_at: null }));
    seen.push(request);
    return Promise.resolve(request.url.endsWith("/logout") ? Response.json({ revoked: true }) : new Response(null, { status: 502 }));
  });
  const signal = new AbortController().signal;
  const body = { ...help, request_type: "FIRE" } as const;
  await expect(api.requests().submit(box, body, signal)).rejects.toMatchObject({ status: 401 });
  await api.restore();
  const requests = api.requests();
  await requests.submit(box, body, signal);
  const pending = await requests.saved(box);
  expect(pending?.state).toBe("unconfirmed");
  expect(seen[0]?.headers.get("Authorization")).toBe("Bearer fixture");
  await api.logout();
  await expect(requests.saved(box)).rejects.toMatchObject({ status: 401 });
  await expect(requests.resend(box, pending?.id ?? "", signal)).rejects.toMatchObject({ status: 401 });
  expect(seen).toHaveLength(2);
});

test("biometric fallback without queued work allows a fresh phone proof", async () => {
  const { create } = await setup(JSON.stringify({ proof: first, session: null }));
  const local = create(second);
  expect(await local.read()).toBeNull();
  expect(local.proof()).toBeUndefined();
  await local.write(session);
  expect(local.proof()).toBe(second);
});
