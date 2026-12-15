import { useQuery } from "@tanstack/react-query";
import { gateway, type Gateway } from "./client";
import type { components } from "./generated/openapi";
import { ApiError } from "./problem";

type Schemas = components["schemas"];
export type Profile = Schemas["MeOut"];
export const profileKey = ["web", "profile"] as const;

export function browserGateway() {
  return gateway({ baseUrl: window.location.origin, send: request => window.fetch(request) });
}

export async function profile(client: Gateway, signal?: AbortSignal) {
  try {
    const { data } = await client.GET("/api/v1/me", { signal });
    if (!data?.id || !data.email || !Array.isArray(data.permissions)) throw new ApiError(0);
    return data;
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) return null;
    throw error;
  }
}

export function useProfile(client: Gateway, enabled = true) {
  return useQuery({
    enabled,
    queryKey: profileKey,
    queryFn: ({ signal }) => profile(client, signal),
    retry: false,
    refetchOnWindowFocus: "always",
    refetchInterval: 60000,
  });
}

export function account(client: Gateway) {
  return {
    async login(body: Pick<Schemas["LoginIn"], "email" | "password">) {
      const { data } = await client.POST("/api/v1/auth/login", { body: { ...body, client_type: "WEB" } });
      if (!data || "challenge_token" in data || data.client_type !== "WEB" || data.access_token || data.refresh_token) {
        throw new ApiError(0);
      }
      const user = await profile(client);
      if (!user) throw new ApiError(401, "unauthenticated");
      return user;
    },
    async update(body: Schemas["MeUpdateIn"]) {
      const { data } = await client.PATCH("/api/v1/me", { body });
      if (!data?.me.id || typeof data.signed_out !== "boolean") throw new ApiError(0);
      return data.signed_out ? null : data.me;
    },
    async logout() {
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
