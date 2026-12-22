import { expect, test } from "vitest";
import { demoSession, servedRoot } from "./demo";
import { gateway } from "./client";
import { staffSession } from "./staff";
import { ApiError } from "./problem";

const id = "3f1c1a52-9c1e-4a53-8c0a-0b8f5b7f2c11";
const later = new Date(Date.now() + 3600_000).toISOString();
const me = { id, email: "amb07@ems.demo", full_name: "Youssef Amin", phone: null, role_code: "FIELD_RESPONDER",
  agency: null, permissions: [], mfa_enabled: false };

test("only the demo path is the demo", () => {
  expect(servedRoot("/demo")).toBe("/demo");
  expect(servedRoot("/demo/")).toBe("/demo");
  expect(servedRoot("/")).toBe("");
  expect(servedRoot("/demonstration")).toBe("");
});

test("a gateway under a path keeps every request there", async () => {
  const seen: string[] = [];
  const client = gateway({ baseUrl: "https://site.example/demo", send: request => {
    seen.push(request.url);
    return Promise.resolve(Response.json(me));
  } });
  await client.GET("/api/v1/me");
  expect(seen).toEqual(["https://site.example/demo/api/v1/me"]);
});

test("the field app adopts the session the demo opened", async () => {
  let saved: string | null = null;
  const send = (request: Request) => {
    if (request.url.endsWith("/demo/enter")) return Promise.resolve(Response.json({ session: {
      client_type: "MOBILE", access_token: "a", refresh_token: "r", access_expires_at: later, expires_at: later,
    } }));
    expect(request.headers.get("Authorization")).toBe("Bearer a");
    return Promise.resolve(Response.json(me));
  };
  const staff = staffSession("https://site.example/demo", {
    read: () => Promise.resolve(saved), write: value => { saved = value; return Promise.resolve(); },
    remove: () => { saved = null; return Promise.resolve(); },
  }, send);
  expect((await staff.adopt(await demoSession("https://site.example/demo", "ambulance", "MOBILE", send))).id).toBe(id);
  expect(saved).toContain("\"access_token\":\"a\"");
});

test("a refused or unreachable demo is a normal error", async () => {
  await expect(demoSession("https://site.example/demo", "citizen", "WEB", () => Promise.resolve(new Response(null, { status: 503 }))))
    .rejects.toMatchObject({ status: 503 });
  await expect(demoSession("https://site.example/demo", "citizen", "WEB", () => Promise.reject(new TypeError("offline"))))
    .rejects.toBeInstanceOf(ApiError);
});
