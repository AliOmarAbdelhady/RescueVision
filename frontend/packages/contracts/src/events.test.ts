import { eventExamples } from "./test-events";

import { expect, test } from "vitest";
import example from "../../../../contracts/events/fixtures/envelope.json";
import empty from "../../../../contracts/events/fixtures/catch-up-empty.json";
import resync from "../../../../contracts/events/fixtures/catch-up-resync.json";
import { readFileSync } from "node:fs";
import { envelope, catchUp, knownEvent, resyncRequired } from "./index";

test("merged fixtures match the frame schemas", () => {
  expect(envelope.safeParse(example).success).toBe(true);
  expect(catchUp.safeParse(empty).success).toBe(true);
  expect(catchUp.safeParse(resync).success).toBe(true);
  const stream = readFileSync(new URL("../../../../contracts/events/fixtures/stream-open-heartbeat-resync.txt", import.meta.url), "utf8");
  const frame = stream.split("\n").find(line => line.startsWith("data: "));
  expect(resyncRequired.safeParse(JSON.parse(frame?.slice(6) ?? "null")).success).toBe(true);
});

test("unknown event versions and invalid payloads cannot trigger updates", () => {
  const event = { ...example, type: "sos.raised", payload: { sos_id: example.incident_id } };
  expect(knownEvent(event)).toBe(true);
  expect(knownEvent(example)).toBe(false);
  expect(knownEvent({ ...event, schema_version: 2 })).toBe(false);
  expect(knownEvent({ ...event, payload: {} })).toBe(false);
});

test.each(eventExamples)("validate the merged $type payload without accepting extra fields or unknown versions", event => {
  expect(knownEvent(event)).toBe(true);
  expect(knownEvent({ ...event, schema_version: 2 })).toBe(false);
  expect(knownEvent({ ...event, payload: {} })).toBe(false);
  expect(knownEvent({ ...event, payload: { ...event.payload, unexpected: true } })).toBe(false);
});
