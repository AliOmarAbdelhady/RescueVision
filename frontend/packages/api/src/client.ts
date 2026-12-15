import createClient from "openapi-fetch";
import type { paths } from "./generated/openapi";
import { ApiError, readProblem } from "./problem";

interface Adapter {
  baseUrl: string;
  send: (request: Request) => Promise<Response>;
  bearer?: () => string | undefined;
  now?: () => number;
}

// One gateway per principal. A throttled read must never delay SOS.
export function gateway({ baseUrl, send, bearer, now = Date.now }: Adapter) {
  const paused = new Map<string, number>();
  const pending = new Map<string, Promise<Response>>();
  const origin = new URL(baseUrl).origin;
  async function request(input: Request) {
    const url = new URL(input.url);
    if (url.origin !== origin) throw new ApiError(0);
    const lane = url.pathname.endsWith("/sos") && input.method === "POST"
      ? "sos" : input.method === "GET" ? "read" : url.pathname;
    const remaining = (paused.get(lane) ?? 0) - now();
    if (remaining > 0) throw new ApiError(429, "rate_limited", undefined, [], remaining);
    const token = bearer?.();
    if (token) input.headers.set("Authorization", "Bearer " + token);
    const response = await send(input);
    if (response.ok) return response;
    const error = await readProblem(response);
    if (error.retryAfterMs !== undefined) {
      paused.set(lane, Math.max(paused.get(lane) ?? 0, now() + error.retryAfterMs));
    }
    throw error;
  }

  return createClient<paths>({
    baseUrl: origin,
    credentials: bearer ? "omit" : "same-origin",
    redirect: "error",
    async fetch(input) {
      const key = input.headers.get("Idempotency-Key");
      if (!key) return request(input);
      if (pending.has(key)) throw new ApiError(409, "idempotency_request_in_progress");
      const work = request(input);
      pending.set(key, work);
      try {
        return await work;
      } finally {
        pending.delete(key);
      }
    },
  });
}
export type Gateway = ReturnType<typeof gateway>;
