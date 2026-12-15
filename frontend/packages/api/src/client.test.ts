import { expect, test, vi } from "vitest";
import { language } from "@rescuevision/i18n";
import { problems } from "@rescuevision/contracts";
import { gateway } from "./client";
import { incidentKey, incidents } from "./pages";
import { readProblem, retryDelay } from "./problem";

const baseUrl = "https://console.example";
const reference = "01939a00-0000-7000-8000-000000000002";
function problem(code: string, status: number, overrides = {}) {
  return Response.json({
    status, code, message_key: "errors." + code, correlation_id: reference, ...overrides,
  }, { status, headers: { "content-type": "application/problem+json", "retry-after": "12" } });
}

test("every published code resolves in both languages and matches its statuses", async () => {
  for (const [code, entry] of Object.entries(problems)) {
    for (const status of entry.statuses) {
      const error = await readProblem(problem(code, status));
      expect(error.key).toBe(entry.key);
      expect(error.reference).toBe(reference);
      expect(language("ar").t(error.key)).not.toBe(language("en").t(error.key));
    }
  }
});

test("invalid, mismatched and gateway problems fall back without leaking raw text", async () => {
  for (const response of [
    problem("forbidden", 404), problem("constructor", 403),
    problem("forbidden", 403, { message_key: "errors.not_found" }),
    new Response("private", { status: 502 }),
    new Response("{", { status: 500, headers: { "content-type": "application/problem+json" } }),
  ]) {
    expect((await readProblem(response)).key).toBe("errors.unknown");
  }
});

test("422 maps known fields and retains an unknown field summary", async () => {
  const response = problem("invalid_input", 422, { errors: [
    { loc: ["body", "email"], type: "required" }, { loc: ["body", "missing"], type: "invalid" },
  ] });
  const failure = await readProblem(response);
  const { fields, summary } = failure.validationFor(["email"]);
  expect(fields.get("email")).toBe("required");
  expect(summary).toEqual(["invalid"]);
});

test("bounded signed cursor is sent unchanged and actor changes reset keys", async () => {
  const send = vi.fn((request: Request) => {
    expect(request.credentials).toBe("same-origin");
    expect(request.headers.has("Authorization")).toBe(false);
    expect(new URL(request.url).searchParams.get("cursor")).toBe("a_b.c-d");
    expect(new URL(request.url).searchParams.get("limit")).toBe("25");
    return Promise.resolve(Response.json({ items: [], next_cursor: null }));
  });
  const client = gateway({ baseUrl, send });
  await expect(incidents(client, {}, "a_b.c-d")).resolves.toEqual({ items: [], next_cursor: null });
  for (const limit of [0, 101, 1.5]) await expect(incidents(client, { limit })).rejects.toThrow();
  await expect(incidents(client, {}, "a.".padEnd(2049, "b"))).rejects.toThrow();
  expect(send).toHaveBeenCalledTimes(1);
  expect(incidentKey({ actor: "a", channel: "web" }, {})).not.toEqual(incidentKey({ actor: "b", channel: "web" }, {}));
});

test("malformed and denied pages never appear empty", async () => {
  for (const response of [
    Response.json({ items: [{}], next_cursor: null }),
    Response.json({ items: [] }), new Response("{"), problem("permission_denied", 403),
  ]) {
    await expect(incidents(gateway({ baseUrl, send: () => Promise.resolve(response) }), {})).rejects.toThrow();
  }
});

test("429 pauses reads through the server minimum without blocking SOS or retrying writes", async () => {
  let now = 0;
  const send = vi.fn((input: Request) => Promise.resolve(input.method === "GET"
    ? problem("rate_limited", 429) : Response.json({}, { status: 201 })));
  const client = gateway({ baseUrl, send, now: () => now });
  await expect(incidents(client, {})).rejects.toMatchObject({ status: 429 });
  now = 11999;
  await expect(incidents(client, {})).rejects.toMatchObject({ status: 429 });
  expect(send).toHaveBeenCalledTimes(1);
  const submit = () => client.POST("/api/v1/incidents/{incident_id}/sos", {
    params: { path: { incident_id: reference }, header: { "Idempotency-Key": reference } },
    body: { location: { lat: 0, lon: 0 }, location_error_m: 20 },
  });
  const first = submit();
  await expect(submit()).rejects.toMatchObject({ code: "idempotency_request_in_progress" });
  await first;
  expect(send).toHaveBeenCalledTimes(2);
  now = 13000;
  await expect(incidents(client, {})).rejects.toMatchObject({ status: 429 });
  expect(send).toHaveBeenCalledTimes(3);
  expect(retryDelay(new Response(null, { status: 429 }), () => 0)).toBe(5000);
});

test("a 204 command does not require a JSON reader", async () => {
  const client = gateway({ baseUrl, send: () => Promise.resolve(new Response(null, { status: 204 })) });
  const { response } = await client.POST("/api/v1/auth/logout", { body: { all_sessions: false } });
  expect(response.status).toBe(204);
});
