import { expect, test, vi } from "vitest";
import { staffSession } from "./staff";

const base = "https://api.example";
const pair = {
  client_type: "MOBILE", access_token: "first", refresh_token: "rotation",
  access_expires_at: "2099-01-01T00:00:00Z", expires_at: "2099-02-01T00:00:00Z",
};
const fresh = { ...pair, access_token: "second", refresh_token: "replacement" };
const user = {
  id: "01939a00-0000-7000-8000-000000000002", email: "example@example.org",
  full_name: "Test", mfa_enabled: false, permissions: [], role_code: "FIELD_RESPONDER", agency: null, phone: null,
};
function memory() {
  let value: string | null = JSON.stringify(pair);
  return {
    read: () => Promise.resolve(value),
    write: (next: string) => { value = next; return Promise.resolve(); },
    remove: () => { value = null; return Promise.resolve(); },
  };
}

test("simultaneous expired reads share a single atomic rotation", async () => {
  const store = memory();
  let rotations = 0;
  let expired = false;
  const session = staffSession(base, store, async request => {
    expect(request.credentials).toBe("omit");
    if (request.url.endsWith("/refresh")) {
      rotations++;
      expect(request.headers.has("Authorization")).toBe(false);
      expect(await request.json()).toEqual({ refresh_token: pair.refresh_token });
      return Response.json(fresh);
    }
    return expired && request.headers.get("Authorization") !== "Bearer second"
      ? new Response(null, { status: 401 }) : Response.json(user);
  });
  expect(await session.restore()).toEqual(user);
  expired = true;
  const results = await Promise.all([session.refreshProfile(), session.refreshProfile()]);
  expect(results).toEqual([user, user]);
  expect(rotations).toBe(1);
  expect(await store.read()).toBe(JSON.stringify({ ...fresh, queue_actor: user.id }));
});

test("rejected rotation clears storage without looping", async () => {
  const store = memory();
  const send = vi.fn(() => Promise.resolve(new Response(null, { status: 401 })));
  const session = staffSession(base, store, send);
  expect(await session.restore()).toBeNull();
  expect(send).toHaveBeenCalledTimes(2);
  expect(await store.read()).toBeNull();
});

test("logout rejects late profile data even during remote failure", async () => {
  const store = memory();
  let release: (response: Response) => void = () => { throw new Error("missing request"); };
  const pending = new Promise<Response>(resolve => { release = resolve; });
  const send = vi.fn((request: Request) => request.url.endsWith("/logout")
    ? Promise.resolve(new Response(null, { status: 503 })) : pending);
  const session = staffSession(base, store, send);
  const loading = session.restore();
  await vi.waitFor(() => { expect(send).toHaveBeenCalledTimes(1); });
  await expect(session.logout()).rejects.toMatchObject({ status: 503 });
  release(Response.json(user));
  await expect(loading).resolves.toBeNull();
  expect(await store.read()).toBeNull();
});

test("switching accounts removes the old pair and never stores a challenge", async () => {
  const store = memory();
  const session = staffSession(base, store, () => Promise.resolve(Response.json({ challenge_token: "test" })));
  await expect(session.login({ email: user.email, password: "example" })).rejects.toThrow();
  expect(await store.read()).toBeNull();
});

test("offline restore identifies only the last verified actor for queue removal", async () => {
  const store = memory();
  const first = staffSession(base, store, () => Promise.resolve(Response.json(user)));
  expect(await first.restore()).toEqual(user);
  const offline = staffSession(base, store, () => Promise.reject(new Error("offline")));
  await expect(offline.restore()).rejects.toThrow("offline");
  expect(offline.queueActor()).toBe(user.id);
  await expect(offline.logout()).rejects.toThrow("offline");
  expect(offline.queueActor()).toBeUndefined();
  expect(await store.read()).toBeNull();
});

const command = { platform: "ANDROID", token: "native-value", key: "01939a00-0000-7000-8000-000000000003" } as const;
const receipt = { device_id: "01939a00-0000-7000-8000-000000000004" };

test("native token is sent once, only the receipt survives restart, and removal precedes sign-out", async () => {
  const store = memory();
  const writes: string[] = [];
  const send = async (request: Request) => {
    if (request.method === "GET") return Response.json(user);
    writes.push(request.method + " " + new URL(request.url).pathname);
    expect(request.headers.get("Authorization")).toBe("Bearer first");
    if (request.url.endsWith("/devices")) {
      expect(request.headers.get("Idempotency-Key")).toBe(command.key);
      expect(await request.json()).toEqual({ platform: "ANDROID", push_token: command.token });
      return Response.json(receipt, { status: 201 });
    }
    return Response.json(receipt);
  };
  const session = staffSession(base, store, send);
  await session.restore();
  await session.setDevice(user.id, command);
  expect(await store.read()).not.toContain(command.token);
  const restored = staffSession(base, store, send);
  await restored.restore();
  expect(restored.registered()).toBe(true);
  await restored.logout();
  expect(writes).toEqual(["POST /api/v1/me/devices", "DELETE /api/v1/me/devices/" + receipt.device_id, "POST /api/v1/auth/logout"]);
  expect(await store.read()).toBeNull();
});

test("failed device revocation still clears local credentials and attempts server logout", async () => {
  const store = memory();
  let signedOut = false;
  const session = staffSession(base, store, request => {
    if (request.method === "DELETE") return Promise.resolve(new Response(null, { status: 503 }));
    if (request.url.endsWith("/logout")) signedOut = true;
    return Promise.resolve(Response.json(request.method === "GET" ? user : receipt));
  });
  await session.restore();
  await session.setDevice(user.id, command);
  await expect(session.logout()).rejects.toMatchObject({ status: 503 });
  expect(signedOut).toBe(true);
  expect(session.registered()).toBe(false);
  expect(await store.read()).toBeNull();
});

test("registration rejects stale actors and malformed tokens before sending and checks removal receipts", async () => {
  const store = memory();
  const send = vi.fn((request: Request) => Promise.resolve(Response.json(request.method === "GET" ? user :
    request.method === "DELETE" ? { device_id: user.id } : receipt)));
  const session = staffSession(base, store, send);
  await session.restore();
  await expect(session.setDevice(receipt.device_id, command)).rejects.toMatchObject({ status: 401 });
  for (const token of ["", "two words", "a".repeat(513)]) await expect(session.setDevice(user.id, { ...command, token })).rejects.toThrow();
  expect(send).toHaveBeenCalledTimes(1);
  await session.setDevice(user.id, command);
  await expect(session.setDevice(user.id)).rejects.toThrow();
  expect(session.registered()).toBe(true);
});

test("only incident streams use the streaming transport, including a renewed read", async () => {
  const headers: (string | null)[] = [];
  const session = staffSession(base, memory(), request =>
    Promise.resolve(Response.json(request.url.endsWith("/refresh") ? fresh : user)), request => {
    headers.push(request.headers.get("Authorization"));
    return Promise.resolve(headers.length === 1 ? new Response(null, { status: 401 }) :
      new Response(": open\n\n", { headers: { "Content-Type": "text/event-stream" } }));
  });
  await session.restore();
  const { data } = await session.client.GET("/api/v1/incidents/{incident_id}/events", {
    params: { path: { incident_id: user.id } }, headers: { Accept: "text/event-stream" }, parseAs: "stream",
  });
  expect(data).toBeTruthy();
  expect(headers).toEqual(["Bearer first", "Bearer second"]);
});

test("mobile challenge writes no credentials before proof and cannot survive an account change", async () => {
  const store = memory();
  const send = vi.fn((request: Request) => Promise.resolve(request.url.endsWith("/login") ?
    Response.json({ challenge_token: "M-test" }) : request.url.endsWith("/verify") ? Response.json(pair) : Response.json(user)));
  const session = staffSession(base, store, send);
  const login = { email: user.email, password: "example" };
  const first = await session.begin(login);
  expect(await store.read()).toBeNull();
  expect(send).toHaveBeenCalledTimes(1);
  const second = await session.begin(login);
  if (first.kind !== "challenge" || second.kind !== "challenge") throw new Error("missing challenge");
  await expect(first.verify("TOTP", "123456")).rejects.toThrow();
  expect(send).toHaveBeenCalledTimes(2);
  await expect(second.verify("RECOVERY", "0123456789abcdef")).resolves.toEqual(user);
  expect(await store.read()).toBe(JSON.stringify({ ...pair, queue_actor: user.id }));
  expect(await send.mock.calls[2]?.[0].json()).toEqual({ challenge_token: "M-test", code: "0123456789abcdef", kind: "RECOVERY" });
});
