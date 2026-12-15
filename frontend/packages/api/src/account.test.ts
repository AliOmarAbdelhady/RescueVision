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
