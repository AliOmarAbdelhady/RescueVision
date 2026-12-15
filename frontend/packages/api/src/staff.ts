import { z } from "zod";
import { ApiError } from "./problem";
import { gateway } from "./client";
import { profile } from "./account";
import type { components } from "./generated/openapi";

export interface CredentialStore {
  read: () => Promise<string | null>;
  write: (value: string) => Promise<void>;
  remove: () => Promise<void>;
}

const credentials = z.object({
  client_type: z.literal("MOBILE"),
  access_token: z.string().min(1),
  refresh_token: z.string().min(1),
  access_expires_at: z.iso.datetime({ offset: true }),
  expires_at: z.iso.datetime({ offset: true }),
});

type Pair = z.infer<typeof credentials>;
type Login = Pick<components["schemas"]["LoginIn"], "email" | "password">;
type Send = (request: Request) => Promise<Response>;

export function staffSession(baseUrl: string, store: CredentialStore, send: Send = request => fetch(request)) {
  const anonymous = gateway({ baseUrl, send, bearer: () => undefined });
  let current: Pair | undefined;
  let generation = 0;
  let refreshing: Promise<void> | undefined;
  let writes = Promise.resolve();

  function check(version: number) {
    if (version !== generation) throw new ApiError(401, "unauthenticated");
  }

  function serialize(operation: () => Promise<void>) {
    writes = writes.then(operation, operation);
    return writes;
  }

  async function clear() {
    generation++;
    current = undefined;
    refreshing = undefined;
    await serialize(store.remove);
  }

  async function install(input: unknown, version: number) {
    check(version);
    const parsed = credentials.safeParse(input);
    if (!parsed.success || Date.parse(parsed.data.expires_at) <= Date.now()) {
      throw new ApiError(401, "unauthenticated");
    }
    const next = parsed.data;
    await serialize(() => store.write(JSON.stringify(next)));
    check(version);
    current = next;
  }

  async function rotate(pair: Pair, version: number) {
    try {
      const { data } = await anonymous.POST("/api/v1/auth/refresh", {
        body: { refresh_token: pair.refresh_token },
      });
      await install(data, version);
    } catch (error) {
      if (generation === version) await clear();
      throw error;
    } finally {
      if (generation === version) refreshing = undefined;
    }
  }

  async function authorized(request: Request) {
    const version = generation;
    const pair = current;
    if (!pair) throw new ApiError(401, "unauthenticated");
    const response = await send(request);
    check(version);
    if (response.status !== 401) return response;
    if (request.method !== "GET") {
      await clear();
      return response;
    }
    if (current === pair) {
      refreshing ??= rotate(pair, version);
      await refreshing;
    }
    check(version);
    if (!current) throw new ApiError(401, "unauthenticated");
    request.headers.set("Authorization", "Bearer " + current.access_token);
    const retry = await send(request);
    check(version);
    if (retry.status === 401) await clear();
    return retry;
  }

  const client = gateway({ baseUrl, send: authorized, bearer: () => current?.access_token });

  async function restore() {
    const version = generation;
    const saved = await store.read();
    check(version);
    if (!saved) return null;
    try {
      const parsed: unknown = JSON.parse(saved);
      await install(parsed, version);
    } catch (error) {
      if (generation === version) await clear();
      if (error instanceof SyntaxError || error instanceof ApiError) return null;
      throw error;
    }
    return profile(client);
  }

  async function login(body: Login) {
    await clear();
    const version = generation;
    const { data } = await anonymous.POST("/api/v1/auth/login", {
      body: { ...body, client_type: "MOBILE" },
    });
    await install(data, version);
    const user = await profile(client);
    check(version);
    if (!user) throw new ApiError(401, "unauthenticated");
    return user;
  }

  async function logout() {
    const token = current?.access_token;
    const revoke = gateway({ baseUrl, send, bearer: () => token });
    await clear();
    if (token) await revoke.POST("/api/v1/auth/logout", { body: { all_sessions: false } });
  }

  return { login, logout, restore, refreshProfile: () => profile(client), client };
}
export type StaffSession = ReturnType<typeof staffSession>;
