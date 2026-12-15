import { envelope, payloadSchemas } from "./generated/events.gen";
export { catch_up as catchUp, envelope, resync_required as resyncRequired } from "./generated/events.gen";
export { problems, type ProblemCode } from "./generated/problems.gen";

export function knownEvent(input: unknown) {
  if (!envelope.safeParse(input).success || !input || typeof input !== "object") return false;
  if (!("type" in input && "schema_version" in input && "payload" in input)) return false;
  const key = String(input.type) + "@" + String(input.schema_version);
  if (!Object.hasOwn(payloadSchemas, key)) return false;
  return payloadSchemas[key as keyof typeof payloadSchemas].safeParse(input.payload).success;
}
