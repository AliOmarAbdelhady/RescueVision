import { z } from "zod";

export const statuses = ["ACTIVE", "CONTAINED", "CLOSED"] as const;
const schema = z.object({
  status: z.enum(statuses).optional().catch(undefined),
  intakeId: z.uuid().optional().catch(undefined),
  caseId: z.uuid().optional().catch(undefined),
  mission: z.uuid().optional().catch(undefined),
  segment: z.int().positive().optional().catch(undefined),
  closed: z.boolean().optional().catch(undefined),
  zone: z.uuid().optional().catch(undefined),
  incident: z.uuid().optional().catch(undefined),
});
export type Selection = z.infer<typeof schema>;
export interface Navigation { selection: Selection; select: (next: Selection) => void }
export function incidentSearch(input: unknown): Selection {
  const result = schema.parse(input);
  if (result.incident) return result;
  return result.status ? { status: result.status } : {};
}
