import { beginSignIn, needsEnrollment, sessionOnly } from "./mfa";
import { useQuery } from "@tanstack/react-query";
import { gateway, type Gateway } from "./client";
import { servedRoot } from "./demo";
import type { components } from "./generated/openapi";
import { ApiError } from "./problem";

type Schemas = components["schemas"];
export type Profile = Schemas["MeOut"];
export const profileKey = ["web", "profile"] as const;

export function browserGateway() {
  return gateway({ baseUrl: window.location.origin + servedRoot(), send: request => window.fetch(request) });
}

export async function profile(client: Gateway, signal?: AbortSignal) {
  try {
    const { data } = await client.GET("/api/v1/me", { signal });
    if (!data?.id || !data.email || typeof data.mfa_enabled !== "boolean" || !data.role_code || !Array.isArray(data.permissions)) throw new ApiError(0);
    return data;
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) return null;
    throw error;
  }
}

export function useProfile(client: Gateway, enabled = true) {
  return useQuery<Profile | null>({
    enabled: query => enabled && !(query.state.data && needsEnrollment(query.state.data)),
    queryKey: profileKey,
    queryFn: ({ signal }) => profile(client, signal),
    retry: false,
    refetchOnWindowFocus: "always",
    refetchInterval: 60000,
  });
}

export function account(client: Gateway) {
  let generation = 0;
  function begin(body: Pick<Schemas["LoginIn"], "email" | "password">) {
    const version = ++generation;
    const check = () => { if (version !== generation) throw new ApiError(401, "invalid_token"); };
    return beginSignIn(client, body, "WEB", async data => {
      if (data.client_type !== "WEB" || data.access_token || data.refresh_token) throw new ApiError(0);
      const user = await profile(client);
      check();
      if (!user) throw new ApiError(401, "unauthenticated");
      return user;
    }, check);
  }
  return {
    begin,
    login: (body: Pick<Schemas["LoginIn"], "email" | "password">) => sessionOnly(begin(body)),
    async update(body: Schemas["MeUpdateIn"]) {
      const { data } = await client.PATCH("/api/v1/me", { body });
      if (!data?.me.id || typeof data.signed_out !== "boolean") throw new ApiError(0);
      return data.signed_out ? null : data.me;
    },
    async logout() {
      generation++;
      await client.POST("/api/v1/auth/logout", { body: { all_sessions: false } });
    },
    async accept(body: Schemas["AcceptInvitationIn"]) {
      await client.POST("/api/v1/auth/invitations/accept", { body });
    },
    async request(body: Schemas["ResetRequestIn"]) {
      await client.POST("/api/v1/auth/password-reset/request", { body });
    },
    async confirm(body: Schemas["ResetConfirmIn"]) {
      await client.POST("/api/v1/auth/password-reset/confirm", { body });
    },
  };
}
