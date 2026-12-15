import { problems, type ProblemCode } from "@rescuevision/contracts";
import { z } from "zod";

const validation = z.object({
  loc: z.array(z.string().max(128)).max(16),
  type: z.string().max(128),
});
const problem = z.object({
  status: z.number().int(),
  code: z.string().max(128),
  message_key: z.string().max(150),
  correlation_id: z.uuid().nullish(),
  errors: z.array(validation).max(50).optional(),
});

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code?: ProblemCode,
    readonly reference?: string,
    readonly fields: z.infer<typeof validation>[] = [],
    readonly retryAfterMs?: number,
  ) {
    super(code ?? "unknown");
  }

  get key() {
    return this.code ? problems[this.code].key : "errors.unknown";
  }

  validationFor(names: readonly string[]) {
    const fields = new Map<string, string>();
    const summary = [];
    for (const { loc, type } of this.fields) {
      const name = loc[0] === "body" ? loc.slice(1).join(".") : loc.join(".");
      if (names.includes(name)) fields.set(name, type);
      else summary.push(type);
    }
    return { fields, summary };
  }
}

export function retryDelay(response: Response, random = Math.random) {
  const value = response.headers.get("retry-after");
  const seconds = value && /^\d+$/.test(value) ? Number(value) : undefined;
  if (seconds === undefined && response.status !== 429 && response.status !== 503) return;
  return (seconds ?? 5) * 1000 + Math.floor(random() * 1000);
}

export async function readProblem(response: Response) {
  const { status } = response;
  const delay = retryDelay(response);
  const fallback = new ApiError(status, undefined, undefined, [], delay);
  if (response.headers.get("content-type")?.split(";")[0]?.trim() !== "application/problem+json") return fallback;
  const parsed = problem.safeParse(await response.json().catch(() => null));
  if (!parsed.success || parsed.data.status !== status) return fallback;
  const body = parsed.data;
  if (!Object.hasOwn(problems, body.code)) return fallback;
  const code = body.code as ProblemCode;
  const statuses: readonly number[] = problems[code].statuses;
  if (body.message_key !== problems[code].key || !statuses.includes(status)) return fallback;
  return new ApiError(status, code, body.correlation_id ?? undefined, body.errors, delay);
}
