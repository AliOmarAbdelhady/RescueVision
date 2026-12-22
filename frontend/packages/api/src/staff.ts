import { beginSignIn, sessionOnly } from "./mfa";
import { register, unregister, type Registration } from "./devices";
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

export function staffSession(baseUrl: string, store: CredentialStore, send: Send = request => fetch(request), stream: Send = send) {
  const anonymous = gateway({ baseUrl, send, bearer: () => undefined });
  let current: Pair | undefined;
  let actor: string | undefined;
  let device: string | undefined;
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
    actor = undefined;
    device = undefined;
    refreshing = undefined;
    await serialize(store.remove);
  }

  function persist(pair: Pair, owner: string | undefined) {
    return serialize(() => store.write(JSON.stringify({ ...pair, queue_actor: owner, device_id: actor === owner ? device : undefined })));
  }

  async function identify(version: number) {
    const user = await profile(client);
    if (!user || !current) return null;
    check(version);
    const owner = z.uuid().parse(user.id);
    if (actor !== owner) {
      await persist(current, owner);
      check(version);
      device = undefined;
      actor = owner;
    }
    return user;
  }

  async function install(input: unknown, version: number, owner?: string) {
    check(version);
    const parsed = credentials.safeParse(input);
    if (!parsed.success || Date.parse(parsed.data.expires_at) <= Date.now()) {
      throw new ApiError(401, "unauthenticated");
    }
    const next = parsed.data;
    await persist(next, owner);
    check(version);
    actor = owner;
    current = next;
  }

  async function rotate(pair: Pair, version: number) {
    try {
      const { data } = await anonymous.POST("/api/v1/auth/refresh", {
        body: { refresh_token: pair.refresh_token },
      });
      await install(data, version, actor);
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
    const transport = request.method === "GET" && request.headers.get("Accept") === "text/event-stream" ? stream : send;
    const response = await transport(request);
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
    const retry = await transport(request);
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
      const savedActor = z.object({ queue_actor: z.uuid().optional(), device_id: z.uuid().optional() }).parse(parsed);
      if (!current && savedActor.queue_actor) {
        actor = savedActor.queue_actor;
        device = savedActor.device_id;
      }
      await install(parsed, version, savedActor.queue_actor);
    } catch (error) {
      if (generation === version) await clear();
      if (error instanceof SyntaxError || error instanceof z.ZodError || error instanceof ApiError) return null;
      throw error;
    }
    return identify(version);
  }

  async function begin(body: Login) {
    const version = generation + 1;
    await clear();
    check(version);
    return beginSignIn(anonymous, body, "MOBILE", async data => {
      await install(data, version);
      const user = await identify(version);
      check(version);
      if (!user) throw new ApiError(401, "unauthenticated");
      return user;
    }, () => { check(version); });
  }
  const login = (body: Login) => sessionOnly(begin(body));
  // A session the public demo already opened for this device.
  async function adopt(data: unknown) {
    const version = generation + 1;
    await clear();
    await install(data, version);
    const user = await identify(version);
    if (!user) throw new ApiError(401, "unauthenticated");
    return user;
  }

  async function setDevice(owner: string, input?: Registration) {
    const version = generation;
    if (actor !== owner || !current) throw new ApiError(401, "unauthenticated");
    if (input && device) throw new ApiError(409, "device_unavailable");
    if (!input && device) await unregister(client, device);
    const next = input ? await register(client, input) : undefined;
    check(version);
    if (actor !== owner) throw new ApiError(401, "unauthenticated");
    device = next;
    await persist(current, owner);
    check(version);
  }

  async function logout() {
    const registered = device;
    const token = current?.access_token;
    const revoke = gateway({ baseUrl, send, bearer: () => token });
    await clear();
    try {
      if (token && registered) await unregister(revoke, registered);
    } finally {
      if (token) await revoke.POST("/api/v1/auth/logout", { body: { all_sessions: false } });
    }
  }

  return { begin, login, adopt, logout, restore, setDevice, registered: () => Boolean(device), queueActor: () => actor, refreshProfile: () => profile(client), client };
}
export type StaffSession = ReturnType<typeof staffSession>;
