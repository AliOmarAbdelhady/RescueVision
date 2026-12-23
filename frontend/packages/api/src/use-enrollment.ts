import { useEffect, useRef, useState } from "react";
import { type Gateway } from "./client";
import { enrollment } from "./mfa";
import { ApiError } from "./problem";
import type { Profile } from "./account";

type Stage = { step: "start" } | { step: "confirm"; secret: string; until: number } |
  { step: "save"; codes: string[] } | { step: "refresh" };

// Mount for one actor only. No setup material enters Query or the gateway cache.
export function useEnrollment(client: Gateway, actor: string, refresh: () => Promise<Profile | null>,
  finish: (profile: Profile | null) => void) {
  const [stage, show] = useState<Stage>({ step: "start" });
  const [busy, lock] = useState(false);
  const [error, fail] = useState<ApiError>();
  const active = useRef(false);
  useEffect(() => {
    active.current = true;
    return () => { active.current = false; };
  }, []);
  const step = stage.step;
  const until = stage.step === "confirm" ? stage.until : undefined;
  // The key expires on the server too. A check that is already running decides for itself.
  useEffect(() => {
    if (until === undefined || busy) return;
    const timer = setTimeout(() => {
      show({ step: "start" });
      fail(new ApiError(409, "mfa_setup_unavailable"));
    }, Math.max(0, until - Date.now()));
    return () => { clearTimeout(timer); };
  }, [until, busy]);

  // The setup code can be tried again. The answer waits until the screen is ready to show it: the recovery
  // codes come only once, so the setup stays locked from the first try until they are on the screen.
  async function prove(code: string) {
    lock(true);
    fail(undefined);
    try {
      const codes = await enrollment(client).confirm(code);
      return () => {
        if (!active.current) return;
        lock(false);
        show({ step: "save", codes });
      };
    } catch (reason) {
      if (active.current) lock(false);
      throw reason;
    }
  }
  // A lost session or an expired key cannot take another code. Everything else can be tried again here.
  function restart(reason: unknown) {
    if (!(reason instanceof ApiError) || reason.code === "mfa_code_invalid") return;
    if (reason.status === 401) return () => { finish(null); };
    if (reason.code !== "mfa_setup_unavailable") return;
    return () => { show({ step: "start" }); fail(reason); };
  }

  async function advance() {
    if (busy || step === "confirm") return;
    lock(true);
    fail(undefined);
    try {
      if (step === "start") {
        const secret = await enrollment(client).start();
        if (active.current) show({ step: "confirm", secret, until: Date.now() + 300000 });
      } else {
        show({ step: "refresh" });
        const profile = await refresh();
        if (!active.current) return;
        if (profile && (profile.id !== actor || !profile.mfa_enabled)) throw new ApiError(403, "mfa_enrollment_required");
        finish(profile);
      }
    } catch (reason) {
      if (!active.current) return;
      const problem = reason instanceof ApiError ? reason : new ApiError(0);
      if (problem.status === 401) finish(null);
      else fail(problem);
    } finally {
      if (active.current) lock(false);
    }
  }
  return { stage, error, busy, advance, prove, restart, fail };
}
