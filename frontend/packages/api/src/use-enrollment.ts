import { useEffect, useRef, useState } from "react";
import { type Gateway } from "./client";
import { enrollment } from "./mfa";
import { ApiError } from "./problem";
import type { Profile } from "./account";

type Stage = { step: "start" } | { step: "confirm"; secret: string } |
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
  useEffect(() => {
    if (step !== "confirm") return;
    const timer = setTimeout(() => {
      show({ step: "start" });
      fail(new ApiError(409, "mfa_setup_unavailable"));
    }, 300000);
    return () => { clearTimeout(timer); };
  }, [step]);

  async function advance(code = "") {
    if (busy) return;
    lock(true);
    fail(undefined);
    try {
      if (step === "start") {
        const secret = await enrollment(client).start();
        if (active.current) show({ step: "confirm", secret });
      } else if (step === "confirm") {
        const codes = await enrollment(client).confirm(code);
        if (active.current) show({ step: "save", codes });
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
      else {
        if (problem.code === "mfa_setup_unavailable") show({ step: "start" });
        fail(problem);
      }
    } finally {
      if (active.current) lock(false);
    }
  }
  return { stage, error, busy, advance, fail };
}
