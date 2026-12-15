import { expect, test } from "vitest";
import { citizenSession } from "./citizen";

const challenge_id = "01939a00-0000-7000-8000-000000000001";
const phone = "+201000000001";
const session = { access_token: "citizen-fixture", expires_at: "2099-01-01T00:00:00Z" };
const profile = { preferred_language: "ar", phone_verified_at: null };
const problem = (status: number, code: string) => Response.json({ status, code, message_key: "errors." + code },
  { status, headers: { "content-type": "application/problem+json" } });

function setup(answer?: (path: string, request: Request) => Response | Promise<Response> | undefined, saved: string | null = null) {
  const calls: Request[] = [];
  const store = {
    read: () => Promise.resolve(saved),
    write: (value: string) => { saved = value; return Promise.resolve(); },
    remove: () => { saved = null; return Promise.resolve(); },
  };
  const api = citizenSession("https://example.org", store, async request => {
    calls.push(request.clone());
    const path = new URL(request.url).pathname.split("/").at(-1) ?? "";
    return answer?.(path, request) ?? Response.json(path === "request" ? { challenge_id } :
      path === "verify" ? session : path === "logout" ? { revoked: true } :
        request.method === "PATCH" ? { ...profile, preferred_language: "en" } : profile);
  });
  return { calls, store, api };
}

test("only the citizen bearer and expiry persist and proof never travels on a profile request", async () => {
  const { api, calls, store } = setup();
  const verify = await api.request(phone, "ar");
  expect(await verify("000123")).toEqual(profile);
  expect(await calls[0]?.json()).toEqual({ phone, preferred_language: "ar" });
  expect(await calls[1]?.json()).toEqual({ phone, challenge_id, code: "000123" });
  expect(await store.read()).toBe(JSON.stringify(session));
  await expect(verify("000123")).rejects.toMatchObject({ status: 401 });
  expect(await api.preference("en")).toEqual({ ...profile, preferred_language: "en" });
  expect(await calls[3]?.json()).toEqual({ preferred_language: "en" });
  await api.logout();
  expect(await store.read()).toBeNull();
  expect(calls.map(call => call.headers.get("Authorization"))).toEqual([null, null, ...Array.from({ length: 3 }, () => "Bearer citizen-fixture")]);
  expect(calls.every(call => call.credentials === "omit" && !call.url.includes(phone))).toBe(true);
});

test.each([[403, "citizen_registration_owner_required"], [403, "citizen_blocked"], [401, "invalid_token"],
  [503, "otp_unavailable"]] as const)("preserve the server refusal %s %s", async (status, code) => {
  const { api, store } = setup(path => path === (status === 503 ? "request" : "verify") ? problem(status, code) : undefined);
  await expect(api.request(phone, "en").then(verify => verify("123456"))).rejects.toMatchObject({ code, status });
  expect(await store.read()).toBeNull();
});

test("reject malformed proof locally and ignore a late verification after logout", async () => {
  let finish: (value: Response) => void = () => { throw new Error("No verification"); };
  const { api, calls, store } = setup(path => path === "verify" ? new Promise<Response>(resolve => { finish = resolve; }) : undefined);
  await expect(api.request("123", "en")).rejects.toThrow();
  const verify = await api.request(phone, "en");
  await expect(verify("1234")).rejects.toThrow();
  expect(calls).toHaveLength(1);
  const pending = verify("000000");
  await Promise.resolve();
  await api.logout();
  finish(Response.json(session));
  await expect(pending).rejects.toMatchObject({ status: 401 });
  expect(await store.read()).toBeNull();
});

test("restore checks expiry, clears malformed data and requires fresh profile authorization", async () => {
  for (const saved of ["{", JSON.stringify({ ...session, expires_at: "2000-01-01T00:00:00Z" })]) {
    const { api, calls, store } = setup(undefined, saved);
    expect(await api.restore()).toBeNull();
    expect(calls).toHaveLength(0);
    expect(await store.read()).toBeNull();
  }
  const { api, store } = setup(() => problem(401, "unauthenticated"), JSON.stringify(session));
  await expect(api.restore()).rejects.toMatchObject({ status: 401 });
  expect(await store.read()).toBeNull();
});

test("a failed remote logout still removes local access", async () => {
  const { api, store } = setup(path => path === "logout" ? problem(503, "otp_unavailable") : undefined, JSON.stringify(session));
  expect(await api.restore()).toEqual(profile);
  await expect(api.logout()).rejects.toMatchObject({ status: 503 });
  expect(await store.read()).toBeNull();
  await expect(api.profile()).rejects.toMatchObject({ status: 401 });
});
