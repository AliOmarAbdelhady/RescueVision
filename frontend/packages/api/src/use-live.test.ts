import { QueryClient, QueryObserver } from "@tanstack/react-query";
import { afterEach, expect, test, vi } from "vitest";
import { gateway } from "./client";
import { watchIncident } from "./use-live";
import { ApiError } from "./problem";
import type { LiveState } from "./live";
import fixture from "../../../../contracts/events/fixtures/envelope.json";

const incident = fixture.incident_id;
const scope = { actor: "test", agency: "agency", channel: "web" } as const;
const key = { ...scope, incident };
const detail = [key, "incident"];
const child = [key, "missions"];
const sos = [key, "sos"];
const list = [scope, "incidents", {}];
const event = { ...fixture, type: "sos.raised", payload: { sos_id: fixture.correlation_id } };
afterEach(() => { vi.useRealTimers(); });

test.each([403, 404])("child %s is isolated and subsequent confirmed incident loss clears only this scope", async status => {
  vi.useFakeTimers();
  const cache = new QueryClient();
  const controller = new AbortController();
  const states: LiveState[] = [];
  let revoked = false;
  let count = 0;
  const observers = [detail, child, sos, list].map(queryKey => new QueryObserver(cache, {
    queryKey, initialData: "initial", staleTime: Infinity, retry: false,
    queryFn: () => {
      if (queryKey === child || (revoked && queryKey === detail)) return Promise.reject(new ApiError(status));
      return Promise.resolve(queryKey === sos ? String(++count) : "fresh");
    },
  }).subscribe(() => undefined));
  const other = [{ ...key, actor: "other" }, "incident"];
  cache.setQueryData(other, "unrelated");
  const stream = new TransformStream<Uint8Array>();
  const writer = stream.writable.getWriter();
  const send = vi.fn(() => Promise.resolve(new Response(stream.readable, { headers: { "Content-Type": "text/event-stream" } })));
  watchIncident(cache, gateway({ baseUrl: "https://example.org", send }), scope, incident, controller.signal,
    state => states.push(state));
  await writer.write(new TextEncoder().encode(": open\nid: 1840\n\n"));
  await vi.advanceTimersByTimeAsync(10);
  expect(states).toEqual(["stale"]);
  expect(cache.getQueryState(child)?.error).toMatchObject({ status });
  expect(cache.getQueryData(detail)).toBe("fresh");
  expect(cache.getQueryData(list)).toBe("fresh");
  await writer.write(new TextEncoder().encode("event: sos.raised\nid: 1843\ndata: " + JSON.stringify(event) + "\n\n"));
  await vi.advanceTimersByTimeAsync(10);
  expect(cache.getQueryData(sos)).toBe("2");
  revoked = true;
  await writer.write(new TextEncoder().encode(": heartbeat\nid: 1844\n\n"));
  await vi.advanceTimersByTimeAsync(60000);
  expect(states.at(-1)).toBe("denied");
  expect(send).toHaveBeenCalledTimes(1);
  for (const queryKey of [list, detail, child, sos]) expect(cache.getQueryData(queryKey)).toBeUndefined();
  expect(cache.getQueryData(other)).toBe("unrelated");
  controller.abort();
  for (const stop of observers) stop();
  cache.clear();
});

test("mobile reconciliation refreshes the current responder assignment list only", async () => {
  const mobile = { ...scope, channel: "mobile" } as const;
  const cache = new QueryClient();
  const controller = new AbortController();
  const keys = [mobile, { ...mobile, actor: "other" }, scope].map(owner => [owner, "assignedCases", "mine"]);
  const stops = keys.map(queryKey => new QueryObserver(cache, {
    queryKey, initialData: "prior", staleTime: Infinity, retry: false, queryFn: () => Promise.resolve("refreshed"),
  }).subscribe(() => undefined));
  const stream = new TransformStream<Uint8Array>();
  const writer = stream.writable.getWriter();
  const send = () => Promise.resolve(new Response(stream.readable, { headers: { "Content-Type": "text/event-stream" } }));
  const states: LiveState[] = [];
  try {
    watchIncident(cache, gateway({ baseUrl: "https://example.org", send }), mobile, incident, controller.signal,
      state => states.push(state));
    await writer.write(new TextEncoder().encode(": open\nid: 1840\n\n"));
    await vi.waitFor(() => { expect(states).toContain("live"); });
    expect(keys.map(key => cache.getQueryData(key))).toEqual(["refreshed", "prior", "prior"]);
  } finally {
    controller.abort();
    for (const stop of stops) stop();
    cache.clear();
  }
});
