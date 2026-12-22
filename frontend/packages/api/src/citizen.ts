import { citizenRequests } from "./citizen-requests";
import { z } from "zod";
import { gateway } from "./client";
import {
  citizenAccess, citizenChallenge, citizenLogout, citizenPreference, citizenProfile, citizenSend, citizenVerify,
} from "./generated/directory.gen";
import type { components } from "./generated/openapi";
import { ApiError } from "./problem";
import { checked } from "./rows";
import type { CredentialStore } from "./staff";

type Model = components["schemas"];
export type CitizenProfile = Model["CitizenProfile"];
type Language = CitizenProfile["preferred_language"];
const access = z.object({ access_token: z.string().min(1), expires_at: z.iso.datetime({ offset: true }) }).strict();
const revoked = citizenLogout.and(z.object({ revoked: z.literal(true) }));

// CIT-01–05. Keep this gateway and its store separate from staff credentials and queues.
export function citizenSession(baseUrl: string, store: CredentialStore & { proof?: () => string | undefined },
  send: (request: Request) => Promise<Response> = request => fetch(request)) {
  const anonymous = gateway({ baseUrl, send, bearer: () => undefined });
  let current: Model["Session"] | undefined;
  let authorized: ReturnType<typeof gateway> | undefined;
  let generation = 0;
  let verified: number | undefined;
  let writes = Promise.resolve();
  function serialize(operation: () => Promise<void>) {
    writes = writes.then(operation, operation);
    return writes;
  }
  function check(version: number) {
    if (version !== generation) throw new ApiError(401, "unauthenticated");
  }
  function clear() {
    current = undefined;
    authorized = undefined;
    generation++;
    return serialize(store.remove);
  }
  function signed(session: Model["Session"]) {
    return gateway({ baseUrl, send, bearer: () => session.access_token });
  }
  async function read(preferred_language?: Language) {
    const version = generation;
    if (!current || Date.parse(current.expires_at) <= Date.now()) {
      await clear();
      throw new ApiError(401, "unauthenticated");
    }
    const client = authorized ??= signed(current);
    try {
      const { data } = preferred_language === undefined
        ? await client.GET("/api/v1/citizen/me")
        : await client.PATCH("/api/v1/citizen/me", { body: checked(citizenPreference, { preferred_language }) });
      check(version);
      const result = checked(citizenProfile, data);
      if (preferred_language && result.preferred_language !== preferred_language) throw new ApiError(0);
      verified = version;
      return result;
    } catch (error) {
      if (version === generation && error instanceof ApiError && (error.status === 401 || error.code === "citizen_blocked")) {
        await clear();
      }
      throw error;
    }
  }
  async function install(data: unknown) {
    const session = checked(citizenAccess.and(access), data as Model["Session"] | undefined);
    if (Date.parse(session.expires_at) <= Date.now()) throw new ApiError(401, "invalid_token");
    const active = ++generation;
    await serialize(() => store.write(JSON.stringify(session)));
    check(active);
    current = session;
    return read();
  }
  return {
    // A session the public demo already opened for this device.
    adopt: install,
    expiresAt: () => current?.expires_at,
    requests() {
      const version = generation;
      const proof = store.proof?.();
      function requireProof() {
        check(version);
        if (store.proof?.() !== proof || !current || verified !== version || Date.parse(current.expires_at) <= Date.now()) {
          throw new ApiError(401, "unauthenticated");
        }
        return current.access_token;
      }
      const client = gateway({ baseUrl, bearer: requireProof, send: async request => {
        const response = await send(request);
        check(version);
        return response;
      } });
      return citizenRequests(client, version, () => {
        requireProof();
        return z.uuid().parse(proof);
      });
    },
    profile: () => read(),
    preference: (language: Language) => read(language),
    async restore() {
      const version = ++generation;
      current = undefined;
      authorized = undefined;
      await writes;
      const value = await store.read();
      check(version);
      if (value === null) return null;
      let saved: unknown;
      try {
        saved = JSON.parse(value);
      } catch {
        await clear();
        return null;
      }
      const parsed = access.safeParse(saved);
      if (!parsed.success || Date.parse(parsed.data.expires_at) <= Date.now()) {
        await clear();
        return null;
      }
      current = parsed.data;
      return read();
    },
    async request(phone: string, preferred_language: Language) {
      if (current) throw new ApiError(409);
      const version = ++generation;
      const body = checked(citizenSend, { phone, preferred_language });
      const { data } = await anonymous.POST("/api/v1/citizen/auth/otp/request", { body });
      check(version);
      const { challenge_id } = checked(citizenChallenge, data);
      return async (code: string) => {
        check(version);
        const proof = checked(citizenVerify, { phone, challenge_id, code });
        const result = await anonymous.POST("/api/v1/citizen/auth/otp/verify", { body: proof });
        check(version);
        return install(result.data);
      };
    },
    async logout() {
      const session = current;
      await clear();
      if (session && Date.parse(session.expires_at) > Date.now()) {
        checked(revoked, (await signed(session).POST("/api/v1/citizen/auth/logout")).data);
      }
    },
  };
}
export type CitizenSession = ReturnType<typeof citizenSession>;
