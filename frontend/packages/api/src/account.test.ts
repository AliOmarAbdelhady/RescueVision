import { enrollment, needsEnrollment } from "./mfa";
import { expect, test, vi } from "vitest";
import { account, profile } from "./account";
import { gateway } from "./client";

const baseUrl = "https://console.example";
const login = { email: "user@example.org", password: "example password" };
const me = {
  id: "01939a00-0000-7000-8000-000000000002", email: login.email,
  full_name: "Test", phone: null, mfa_enabled: false, permissions: [], role_code: "ANALYST", agency: null,
};

test("web login leaves origin and cookies to the browser, then verifies the profile", async () => {
  const send = vi.fn(async (request: Request) => {
    expect(request.credentials).toBe("same-origin");
    expect(request.redirect).toBe("error");
    expect(new URL(request.url).origin).toBe(baseUrl);
    for (const name of ["authorization", "cookie", "origin", "sec-fetch-site"]) {
      expect(request.headers.has(name)).toBe(false);
    }
    if (request.method === "GET") return Response.json(me);
    expect(await request.json()).toEqual({ ...login, client_type: "WEB" });
    return Response.json({ client_type: "WEB" });
  });
  expect(await account(gateway({ baseUrl, send })).login(login)).toEqual(me);
  expect(send).toHaveBeenCalledTimes(2);
});

test("an unverified challenge never opens a profile", async () => {
  const send = vi.fn(() => Promise.resolve(Response.json({ challenge_token: "test" })));
  await expect(account(gateway({ baseUrl, send })).login(login)).rejects.toThrow();
  expect(send).toHaveBeenCalledTimes(1);
});

test("only expired sessions return to sign-in and denied profiles stay denied", async () => {
  const client = (status: number) => gateway({ baseUrl, send: () => Promise.resolve(new Response(null, { status })) });
  expect(await profile(client(401))).toBeNull();
  await expect(profile(client(403))).rejects.toMatchObject({ status: 403 });
  await expect(account(client(403)).logout()).rejects.toMatchObject({ status: 403 });
});

test("invitation, reset and password change await server outcomes", async () => {
  const seen: string[] = [];
  const api = account(gateway({ baseUrl, send: request => {
    seen.push(new URL(request.url).pathname);
    if (request.method === "PATCH") return Promise.resolve(Response.json({ me, signed_out: true }));
    return Promise.resolve(new Response(null, { status: request.url.endsWith("request") ? 202 : 204 }));
  } }));
  await api.accept({ token: "test", password: login.password });
  await api.request({ email: login.email });
  await api.confirm({ token: "test", new_password: login.password });
  expect(await api.update({ current_password: "test", new_password: login.password })).toBeNull();
  expect(seen).toEqual(["/api/v1/auth/invitations/accept", "/api/v1/auth/password-reset/request",
    "/api/v1/auth/password-reset/confirm", "/api/v1/me"]);
});

test("web challenge is single-use and cannot open a profile before verification", async () => {
  const send = vi.fn((request: Request) => Promise.resolve(request.url.endsWith("/login") ?
    Response.json({ challenge_token: "W-test" }) : new Response(null, { status: 401 })));
  const result = await account(gateway({ baseUrl, send })).begin(login);
  if (result.kind !== "challenge") throw new Error("missing challenge");
  expect(send).toHaveBeenCalledTimes(1);
  expect(JSON.stringify(result)).not.toContain("W-test");
  await expect(result.verify("TOTP", "123456")).rejects.toMatchObject({ status: 401 });
  await expect(result.verify("TOTP", "123456")).rejects.toThrow();
  expect(send).toHaveBeenCalledTimes(2);
});

test("invalid and cancelled proofs never leave the client, a verified proof reads the profile", async () => {
  const send = vi.fn((request: Request) => Promise.resolve(Response.json(request.url.endsWith("/login")
    ? { challenge_token: "W-test" } : request.method === "GET" ? { ...me, mfa_enabled: true } : { client_type: "WEB" })));
  const api = account(gateway({ baseUrl, send }));
  const first = await api.begin(login);
  if (first.kind !== "challenge") throw new Error("missing challenge");
  await expect(first.verify("TOTP", "123")).rejects.toMatchObject({ status: 422 });
  first.cancel();
  await expect(first.verify("TOTP", "123456")).rejects.toThrow();
  expect(send).toHaveBeenCalledTimes(1);
  const next = await api.begin(login);
  if (next.kind !== "challenge") throw new Error("missing challenge");
  await expect(next.verify("TOTP", "123456")).resolves.toEqual({ ...me, mfa_enabled: true });
  expect(send.mock.calls.map(([request]) => new URL(request.url).pathname)).toEqual([
    "/api/v1/auth/login", "/api/v1/auth/login", "/api/v1/auth/mfa/verify", "/api/v1/me",
  ]);
});

test.each([[403, "mfa_enrollment_required"], [422, "invalid_input"], [429, "rate_limited"]] as const)(
  "setup surfaces the catalogued %s problem", async (status, code) => {
    const client = gateway({ baseUrl, send: () => Promise.resolve(Response.json({
      status, code, message_key: "errors." + code,
    }, { status, headers: { "content-type": "application/problem+json" } })) });
    await expect(enrollment(client).start()).rejects.toMatchObject({ status, code });
  });

test("enrollment validates the manual key and the one-time recovery set", async () => {
  for (const role_code of ["COMMANDER", "AGENCY_ADMIN", "PLATFORM_ADMIN"]) {
    expect(needsEnrollment({ ...me, role_code })).toBe(true);
    expect(needsEnrollment({ ...me, role_code, mfa_enabled: true })).toBe(false);
  }
  expect(needsEnrollment(me)).toBe(false);
  const secret = "A".repeat(32);
  const codes = Array.from({ length: 10 }, (_, index) => String(index).padStart(16, "0"));
  const send = vi.fn((request: Request) => Promise.resolve(Response.json(request.url.endsWith("/enroll")
    ? { provisioning_uri: "otpauth://totp/test?secret=" + secret } : { recovery_codes: codes })));
  const setup = enrollment(gateway({ baseUrl, send }));
  await expect(setup.start()).resolves.toBe(secret);
  await expect(setup.confirm("12")).rejects.toMatchObject({ status: 422 });
  await expect(setup.confirm("123456")).resolves.toEqual(codes);
  expect(send).toHaveBeenCalledTimes(2);
  codes.fill("0".repeat(16));
  await expect(setup.confirm("123456")).rejects.toThrow();
});
