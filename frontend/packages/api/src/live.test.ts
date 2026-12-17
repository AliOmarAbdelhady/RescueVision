import { ApiError } from "./problem";
import { eventExamples } from "@rescuevision/contracts/src/test-events";

import { readFileSync } from "node:fs";
import { afterEach, expect, test, vi } from "vitest";
import { gateway } from "./client";
import { catchUpPage, frames } from "./frames";
import { subscribe, type LiveState } from "./live";
import fixture from "../../../../contracts/events/fixtures/envelope.json";

const incident = fixture.incident_id;
const baseUrl = "https://example.org";
const existing = { ...fixture, type: "sos.raised", payload: { sos_id: fixture.correlation_id } };
const sample = readFileSync(new URL("../../../../contracts/events/fixtures/stream-open-heartbeat-resync.txt", import.meta.url), "utf8");

function bytes(text: string) {
  return new ReadableStream<Uint8Array>({
    start(controller) {
      for (const byte of new TextEncoder().encode(text)) controller.enqueue(Uint8Array.of(byte));
      controller.close();
    },
  });
}
async function collect(text: string) {
  const result = [];
  for await (const value of frames(bytes(text), incident)) result.push(value);
  return result;
}
afterEach(() => { vi.useRealTimers(); });

test("open, heartbeat and resync survive byte boundaries", async () => {
  expect((await collect(sample.replaceAll("\n", "\r\n"))).map(item => item.id)).toEqual(["1840", "1841", "1842"]);
});

test("multiline data, invalid scope and unknown versions", async () => {
  const data = JSON.stringify(existing).replace(",", ",\ndata: ");
  const text = "event: sos.raised\nid: 1843\ndata: " + data + "\n\n";
  expect(await collect(text)).toMatchObject([{ kind: "event", id: "1843" }]);
  await expect(collect(text.replace(incident, fixture.correlation_id))).rejects.toThrow();
  await expect(collect(text.replace('"schema_version":1', '"schema_version":2'))).rejects.toThrow();
});

test("catch-up preserves signed bigint precision across hidden events and permits explicit reset", () => {
  const text = '{"events":[],"next_since":9223372036854775807,"resync_required":false}';
  expect(catchUpPage(text, incident, "1843").next_since).toBe("9223372036854775807");
  expect(() => catchUpPage(text.replace("5807", "5808"), incident, "1843")).toThrow();
  expect(catchUpPage(text.replace("9223372036854775807", "1").replace("false", "true"), incident, "1843").next_since).toBe("1");
});

test("interruption catches up before resume and denial stops reconnects", async () => {
  vi.useFakeTimers();
  const requests: Request[] = [];
  const send = vi.fn((request: Request) => {
    requests.push(request);
    switch (requests.length) {
      case 1: return Promise.resolve(new Response(bytes(sample), { headers: { "Content-Type": "text/event-stream" } }));
      case 2: return Promise.resolve(Response.json({ events: [], next_since: 1900, resync_required: false }));
      default: return Promise.resolve(new Response(null, { status: 403 }));
    }
  });
  const states: LiveState[] = [];
  const refresh = vi.fn(() => Promise.resolve());
  subscribe({ client: gateway({ baseUrl, send }), signal: new AbortController().signal,
    incident, update: state => states.push(state), refresh });
  await vi.advanceTimersByTimeAsync(60000);
  expect(states).toEqual(["live", "stale", "denied"]);
  expect(requests).toHaveLength(3);
  expect(refresh).toHaveBeenCalledWith(true);
  expect(requests[1]?.url).toContain("since=1842&limit=25");
  expect(requests[2]?.headers.get("last-event-id")).toBe("1900");
});

test.each(eventExamples)("live and catch-up accept the same $type event and reject unknown versions", async event => {
  const stream = (body: typeof event) => "event: " + body.type + "\nid: " + String(body.id) + "\ndata: " + JSON.stringify(body) + "\n\n";
  const page = (body: typeof event) => JSON.stringify({ events: [body], next_since: body.id, resync_required: false });
  expect(await collect(stream(event))).toMatchObject([{ kind: "event", type: event.type, id: String(event.id) }]);
  expect(catchUpPage(page(event), incident, "1842").events).toMatchObject([{ type: event.type, payload: event.payload }]);
  const future = { ...event, schema_version: 2 };
  await expect(collect(stream(future))).rejects.toThrow();
  expect(() => catchUpPage(page(future), incident, "1842")).toThrow();
});

test.each([403, 404])("a child %s keeps the authorized transport open for later SOS", async status => {
  vi.useFakeTimers();
  const controller = new AbortController();
  const sos = "event: sos.raised\nid: 1843\ndata: " + JSON.stringify(existing) + "\n\n";
  const send = vi.fn(() => Promise.resolve(new Response(bytes(sample.slice(0, sample.indexOf(": heartbeat")) + sos),
    { headers: { "Content-Type": "text/event-stream" } })));
  const states: LiveState[] = [];
  const refresh = vi.fn(() => Promise.resolve()).mockRejectedValueOnce(new ApiError(status));
  subscribe({ client: gateway({ baseUrl, send }), signal: controller.signal,
    incident, update: state => states.push(state), refresh });
  await vi.advanceTimersByTimeAsync(100);
  expect(refresh).toHaveBeenCalledTimes(2);
  expect(states).toEqual(["stale", "live", "stale"]);
  controller.abort();
  await vi.advanceTimersByTimeAsync(60000);
  expect(send).toHaveBeenCalledTimes(1);
});

test("stationary events carry only a validated review target across stream and catch-up", async () => {
  vi.useFakeTimers();
  const track = fixture.correlation_id;
  const first = { ...existing, type: "track.stationary", payload: { track_id: track } };
  const second = { ...first, id: 1844, payload: { track_id: incident } };
  const body = "event: track.stationary\nid: 1843\ndata: " + JSON.stringify(first) + "\n\n";
  const send = vi.fn().mockResolvedValueOnce(new Response(bytes(body), { headers: { "Content-Type": "text/event-stream" } }))
    .mockResolvedValueOnce(Response.json({ events: [second], next_since: 1844, resync_required: false }))
    .mockResolvedValueOnce(new Response(null, { status: 403 }));
  const review = vi.fn();
  subscribe({ client: gateway({ baseUrl, send }), incident, signal: new AbortController().signal,
    update: vi.fn(), refresh: () => Promise.resolve(), review });
  await vi.advanceTimersByTimeAsync(60000);
  expect(review.mock.calls).toEqual([[track], [incident]]);
});
