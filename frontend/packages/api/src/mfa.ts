import { z } from "zod";
import type { Gateway } from "./client";
import type { Profile } from "./account";
import type { components } from "./generated/openapi";
import { ApiError } from "./problem";

type Model = components["schemas"];
type Method = Model["VerifyIn"]["kind"];
type Login = Pick<Model["LoginIn"], "email" | "password">;
export interface Challenge {
  kind: "challenge";
  cancel: () => void;
  verify: (kind: Method, code: string) => Promise<Profile>;
}
export type SignIn = Challenge | { kind: "session"; user: Profile };

export function needsEnrollment(user: Profile) {
  return !user.mfa_enabled && ["PLATFORM_ADMIN", "AGENCY_ADMIN", "COMMANDER"].includes(user.role_code);
}
export function validProof(kind: Method, code: string) {
  return kind === "TOTP" ? /^[0-9]{6}$/.test(code) : /^[a-f0-9]{16}$/.test(code);
}

// A refusal of the code itself, against everything else that can stop a check. The server gives a wrong and an
// expired code the same answer. Without an ApiError nothing came back: the request never reached the server or its answer was lost.
type CodeKey = ApiError["key"] | "codeUnreachable";
export function codeProblem(reason: unknown): { wrong: boolean; key: CodeKey; wait: number } {
  if (!(reason instanceof ApiError)) return { wrong: false, key: "codeUnreachable", wait: 0 };
  return { wrong: reason.code === "invalid_token" || reason.code === "mfa_code_invalid", key: reason.key, wait: reason.retryAfterMs ?? 0 };
}

// CIT-02: the server closes a text-message code after this many wrong answers.
export const codeTries = 5;

// One check of a six-digit code, told in the words of the screen. `after` is where the person goes when this
// code or this screen cannot be used again; without it they can try again here.
export async function codeAnswer(check: () => Promise<() => void>, { t, wrong, after }: {
  t: (key: CodeKey) => string; wrong: () => string;
  after?: (reason: unknown, wrong: boolean) => (() => void) | undefined;
}) {
  try {
    return { kind: "correct" as const, next: await check() };
  } catch (reason) {
    const problem = codeProblem(reason);
    const text = problem.wrong ? wrong() : t(problem.key);
    return { kind: problem.wrong ? "wrong" as const : "stopped" as const, text, next: after?.(reason, problem.wrong), wait: problem.wait };
  }
}

// Keep the challenge inside a one-use closure. No token enters query state or the returned object's fields.
function challenge(client: Gateway, token: string, finish: (data: Model["SessionOut"]) => Promise<Profile>,
  check: () => void): Challenge {
  const controller = new AbortController();
  return {
    kind: "challenge",
    cancel() { token = ""; controller.abort(); },
    async verify(kind, code) {
      check();
      if (!token) throw new ApiError(401, "invalid_token");
      if (!validProof(kind, code)) throw new ApiError(422, "invalid_input");
      const body = { challenge_token: token, kind, code };
      token = "";
      const { data } = await client.POST("/api/v1/auth/mfa/verify", { body, signal: controller.signal });
      check();
      if (!data || controller.signal.aborted) throw new ApiError(0);
      return finish(data);
    },
  };
}

export async function beginSignIn(client: Gateway, login: Login, client_type: "WEB" | "MOBILE",
  finish: (data: Model["SessionOut"]) => Promise<Profile>, check: () => void): Promise<SignIn> {
  const { data } = await client.POST("/api/v1/auth/login", { body: { ...login, client_type } });
  check();
  if (!data) throw new ApiError(0);
  if ("challenge_token" in data) {
    const parsed = z.strictObject({ challenge_token: z.string().min(1).max(128) }).safeParse(data);
    if (!parsed.success) throw new ApiError(0);
    return challenge(client, parsed.data.challenge_token, finish, check);
  }
  return { kind: "session", user: await finish(data) };
}

export async function sessionOnly(result: Promise<SignIn>) {
  const value = await result;
  if (value.kind === "session") return value.user;
  value.cancel();
  throw new ApiError(0);
}

export function enrollment(client: Gateway) {
  return {
    async start() {
      const { data } = await client.POST("/api/v1/me/mfa/enroll");
      const uri = data?.provisioning_uri;
      if (typeof uri !== "string" || uri.length > 2048 || !uri.startsWith("otpauth://totp/")) throw new ApiError(0);
      const secret = new URL(uri).searchParams.get("secret");
      if (!secret || !/^[A-Z2-7]{16,128}$/.test(secret)) throw new ApiError(0);
      return secret;
    },
    async confirm(code: string) {
      if (!validProof("TOTP", code)) throw new ApiError(422, "invalid_input");
      const { data } = await client.POST("/api/v1/me/mfa/confirm", { body: { code } });
      const codes = z.array(z.string().regex(/^[a-f0-9]{16}$/)).length(10).safeParse(data?.recovery_codes);
      if (!codes.success || new Set(codes.data).size !== 10) throw new ApiError(0);
      return codes.data;
    },
  };
}
