import { z } from "zod";

export const statuses = ["ACTIVE", "CONTAINED", "CLOSED"] as const;
const schema = z.object({
  status: z.enum(statuses).optional().catch(undefined),
  zone: z.uuid().optional().catch(undefined),
  incident: z.uuid().optional().catch(undefined),
});
export type Selection = z.infer<typeof schema>;
export function incidentSearch(input: unknown) {
  return schema.parse(input);
}
