import { parse } from "lossless-json";
import { knownPayload } from "@rescuevision/contracts";
import { z } from "zod";

const max = 9223372036854775807n;
const sequence = z.union([z.int().nonnegative(), z.bigint().min(0n).max(max)]).transform(String);
const frame = z.object({
  id: sequence.refine(value => value !== "0"),
  incident_id: z.uuid(),
  type: z.string(),
  schema_version: z.int().min(1).max(100),
  occurred_at: z.iso.datetime({ offset: true }),
  correlation_id: z.uuid(),
  payload: z.record(z.string(), z.unknown()),
}).refine(value => knownPayload(value.type, value.schema_version, value.payload));

const page = z.object({
  events: z.array(frame).max(25),
  next_since: sequence,
  resync_required: z.boolean(),
});

function decode(text: string) {
  return parse(text, null, value => {
    const number = Number(value);
    return Number.isSafeInteger(number) ? number : BigInt(value);
  });
}

export function catchUpPage(text: string, incident: string, since: string) {
  const result = page.parse(decode(text));
  let last = BigInt(since);
  for (const event of result.events) {
    if (event.incident_id !== incident || BigInt(event.id) <= last) throw new Error("Unexpected event");
    last = BigInt(event.id);
  }
  if (!result.resync_required && BigInt(result.next_since) < last) throw new Error("Cursor moved backwards");
  return result;
}

function parseFrame(block: string, incident: string) {
  const lines = block.split(/\r?\n/);
  const field = (prefix: string) => lines.filter(line => line.startsWith(prefix + ":"))
    .map(line => line.slice(prefix.length + 1).replace(/^ /, ""));
  const id = field("id").at(-1);
  if (!id || !/^\d{1,19}$/.test(id) || BigInt(id) > max) throw new Error("Invalid stream cursor");
  const data = field("data").join("\n");
  const type = field("event").at(-1);
  const hint = field("retry").at(-1);
  const retry = hint && /^\d{1,8}$/.test(hint) ? Number(hint) : undefined;
  if (!data && lines.some(line => /^: ?(open|heartbeat)$/.test(line))) {
    return { id, retry, kind: "heartbeat" as const };
  }
  if (type === "resync.required") {
    const resync = z.object({
      type: z.literal(type), incident_id: z.literal(incident), next_since: sequence,
    }).parse(decode(data));
    if (resync.next_since !== id) throw new Error("Resync mismatch");
    return { id, retry, kind: "resync" as const };
  }
  const event = frame.parse(decode(data));
  if (event.incident_id !== incident || event.id !== id || event.type !== type) throw new Error("Event mismatch");
  return { id, retry, kind: "event" as const, type, track: type === "track.stationary" ? event.payload.track_id : undefined };
}

export async function* frames(stream: ReadableStream<Uint8Array>, incident: string) {
  const reader = stream.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let buffer = "";
  try {
    for (;;) {
      const chunk = await reader.read();
      if (chunk.done) return;
      buffer += decoder.decode(chunk.value, { stream: true });
      const blocks = buffer.split(/\r?\n\r?\n/);
      buffer = blocks.pop() ?? "";
      if (buffer.length > 65536) throw new Error("Oversized stream buffer");
      for (const block of blocks) {
        if (block.length > 65536) throw new Error("Oversized stream frame");
        if (block) yield parseFrame(block, incident);
      }
    }
  } finally {
    await reader.cancel();
    reader.releaseLock();
  }
}
